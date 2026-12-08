/**
 * Admin CMS Featured Assets Upload API
 *
 * POST   /api/admin/cms/featured-assets - Upload PDF, audio or cover image to
 *                                          the featured-book-assets bucket.
 * DELETE /api/admin/cms/featured-assets - Delete a file from the bucket.
 *
 * Files are stored at: {channelName}/{slug}/{filename}
 * Public URL: {SUPABASE_URL}/storage/v1/object/public/featured-book-assets/{path}
 *
 * For cover images (MIME type `image/*`), if `channelBookId` is provided in
 * the FormData the route persists the resulting public URL into
 * `cms_channel_books.public_cover_url` in the same request. On DB failure the
 * uploaded file is removed to keep state consistent. All `cover.*` files in
 * the target folder are cleaned up before the new upload to prevent orphans
 * when the extension changes (jpg → webp).
 *
 * @since Featured Book Preview
 * @updated Story ch01 channel-cover-foundation: atomic cover upload + orphan cleanup
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';

const BUCKET = 'featured-book-assets';
const CONTEXT = 'api/admin/cms/featured-assets';

const ALLOWED_TYPES = [
  'application/pdf',
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/x-m4a',
  'image/jpeg', 'image/png', 'image/webp',
];
const MAX_SIZE_BYTES = 52428800; // 50 MB

/**
 * Defense-in-depth: the storage path is accepted from the client, so we
 * must anchor it to our expected pattern to prevent path traversal into
 * sibling channel folders via `..`, absolute prefixes, or unexpected
 * filenames. Both channelName and slug follow the same slug syntax used
 * by `updateChannelBookSchema.slug` (lowercase, digits, hyphens).
 */
const STORAGE_PATH_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*\/(book\.pdf|audio\.mp3|cover\.(jpg|png|webp))$/;

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const adminError = await requireAdmin({ allowModerator: false });
  if (adminError) return adminError;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const storagePath = formData.get('path') as string | null;
    const channelBookId = (formData.get('channelBookId') as string | null) || null;

    if (!file || !storagePath) {
      return errors.validation('Missing file or path');
    }

    if (!STORAGE_PATH_PATTERN.test(storagePath)) {
      return errors.validation('Invalid storage path');
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return errors.validation(`Invalid file type: ${file.type}`);
    }

    if (file.size > MAX_SIZE_BYTES) {
      return errors.validation('File too large (max 50MB)');
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const adminClient = getAdminClient();
    const isImage = file.type.startsWith('image/');

    if (isImage) {
      // Cover: remove ALL cover.* files in the folder to avoid orphans when
      // the extension changes (e.g. cover.jpg stays around after a webp upload).
      const folder = storagePath.split('/').slice(0, -1).join('/');
      const { data: existing } = await adminClient.storage
        .from(BUCKET)
        .list(folder);
      if (existing) {
        const coverFiles = existing
          .filter((f) => f.name.startsWith('cover.'))
          .map((f) => `${folder}/${f.name}`);
        if (coverFiles.length > 0) {
          await adminClient.storage.from(BUCKET).remove(coverFiles);
        }
      }
    } else {
      // PDF/Audio: remove exact path only (single-file upsert semantics).
      await adminClient.storage.from(BUCKET).remove([storagePath]);
    }

    const { error: uploadError } = await adminClient.storage
      .from(BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      logger.error('Failed to upload featured asset', {
        context: CONTEXT,
        error: uploadError.message,
        metadata: { path: storagePath },
      });
      return errors.internal('Failed to upload file');
    }

    const { data: urlData } = adminClient.storage
      .from(BUCKET)
      .getPublicUrl(storagePath);

    // Atomic DB update for cover images: persist URL on cms_channel_books.
    // On failure we remove the uploaded file so DB and storage stay in sync.
    if (isImage && channelBookId) {
      const { error: dbError } = await adminClient
        .from('cms_channel_books')
        .update({
          public_cover_url: urlData.publicUrl,
          updated_at: new Date().toISOString(),
        })
        .eq('id', channelBookId);

      if (dbError) {
        await adminClient.storage.from(BUCKET).remove([storagePath]);
        logger.error('Rolled back cover upload after DB error', {
          context: CONTEXT,
          error: dbError.message,
          metadata: { path: storagePath, channelBookId },
        });
        return errors.internal('Failed to persist cover URL');
      }
    }

    logger.info('Featured asset uploaded', {
      context: CONTEXT,
      metadata: {
        path: storagePath,
        size: file.size,
        type: file.type,
        channelBookId: channelBookId ?? undefined,
        persistedCover: Boolean(isImage && channelBookId),
      },
    });

    return successResponse({ publicUrl: urlData.publicUrl });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-featured-assets-upload',
      apiPath: `${CONTEXT}.POST`,
    });
  }
}

export async function DELETE(request: NextRequest) {
  const adminError = await requireAdmin({ allowModerator: false });
  if (adminError) return adminError;

  try {
    const body = await request.json();
    const storagePath = body?.path;
    const channelBookId = typeof body?.channelBookId === 'string' ? body.channelBookId : null;
    const deleteAllCovers = body?.deleteAllCovers === true;

    if (!storagePath || typeof storagePath !== 'string') {
      return errors.validation('Missing path');
    }

    if (!STORAGE_PATH_PATTERN.test(storagePath)) {
      return errors.validation('Invalid storage path');
    }

    const adminClient = getAdminClient();

    let pathsToRemove: string[] = [storagePath];

    // For cover deletes we also remove any sibling cover.* files so a leftover
    // jpg doesn't outlive a webp upload (symmetric to the upload path).
    if (deleteAllCovers) {
      const folder = storagePath.split('/').slice(0, -1).join('/');
      const { data: existing } = await adminClient.storage.from(BUCKET).list(folder);
      if (existing) {
        const coverFiles = existing
          .filter((f) => f.name.startsWith('cover.'))
          .map((f) => `${folder}/${f.name}`);
        if (coverFiles.length > 0) {
          pathsToRemove = coverFiles;
        }
      }
    }

    const { error } = await adminClient.storage
      .from(BUCKET)
      .remove(pathsToRemove);

    if (error) {
      logger.error('Failed to delete featured asset', {
        context: CONTEXT,
        error: error.message,
        metadata: { path: storagePath, deleteAllCovers },
      });
      return errors.internal('Failed to delete file');
    }

    // When called from the cover-delete flow, also null the DB column.
    if (channelBookId && deleteAllCovers) {
      const { error: dbError } = await adminClient
        .from('cms_channel_books')
        .update({
          public_cover_url: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', channelBookId);

      if (dbError) {
        logger.error('Failed to clear public_cover_url', {
          context: CONTEXT,
          error: dbError.message,
          metadata: { channelBookId },
        });
        return errors.internal('Failed to clear cover URL');
      }
    }

    logger.info('Featured asset deleted', {
      context: CONTEXT,
      metadata: { removed: pathsToRemove, channelBookId: channelBookId ?? undefined },
    });

    return successResponse({ deleted: true, removed: pathsToRemove });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-featured-assets-delete',
      apiPath: `${CONTEXT}.DELETE`,
    });
  }
}
