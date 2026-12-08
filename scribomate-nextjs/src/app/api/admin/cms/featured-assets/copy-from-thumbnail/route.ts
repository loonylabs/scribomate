/**
 * Admin CMS — Copy an existing 16:9 thumbnail into the public Channel-Cover slot.
 *
 * POST /api/admin/cms/featured-assets/copy-from-thumbnail
 *
 * Flow (all server-side, single request):
 *   1. Admin auth.
 *   2. Load source `cnt_books` row (for owner + thumbnails array).
 *   3. Resolve the thumbnail by its stable picker-ID, enforce 16:9.
 *   4. Download the bytes via {@link downloadFromStorageRef} — for GDrive this
 *      uses the book owner's stored OAuth token (an admin-only secondary use: the
 *      file lives in the owner's Drive, the admin only ever receives the bytes).
 *   5. Validate size + MIME.
 *   6. Remove all existing `cover.*` siblings, upload new file, persist
 *      `public_cover_url`, rollback file on DB error — identical semantics
 *      to the ch01 atomic upload path.
 *
 * @since Story ch02 channel-cover-picker
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import {
  successResponse,
  errors,
  handleAPIError,
  errorResponse,
} from '@/lib/api/responses';
import { ErrorCodes } from '@/lib/api/responses';
import { validateBody } from '@/lib/api/validation';
import { buildFeaturedAssetPath } from '@/lib/cms/featured-assets.utils';
import {
  findThumbnailById,
  type ThumbnailEntry,
} from '@/lib/cms/thumbnail-picker.utils';
import { sniffImageMime } from '@/lib/cms/image-mime-sniff';
import { downloadFromStorageRef } from '@/lib/storage/downloadFromStorageRef';
import { StorageAdapterError } from '@/lib/storage/errors';

export const runtime = 'nodejs';

const BUCKET = 'featured-book-assets';
const CONTEXT = 'api/admin/cms/featured-assets/copy-from-thumbnail';
const MAX_SIZE_BYTES = 52428800; // 50 MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const slugRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const requestSchema = z.object({
  channelBookId: z.string().uuid(),
  bookId: z.string().uuid(),
  thumbnailId: z.string().min(1),
  channelName: z.string().min(1).max(64),
  slug: z.string().min(1).max(255).regex(slugRegex),
});

export async function POST(request: NextRequest) {
  const adminError = await requireAdmin({ allowModerator: false });
  if (adminError) return adminError;

  try {
    const body = await request.json();
    const validation = validateBody(body, requestSchema);
    if (!validation.success) return validation.response;
    const input = validation.data;

    const adminClient = getAdminClient();

    // 1. Load source book (for owner + thumbnails).
    const { data: book, error: bookError } = await adminClient
      .from('cnt_books')
      .select('id, user_id, book_data')
      .eq('id', input.bookId)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    const bookData = book.book_data as Record<string, unknown> | null;
    const bookSub = (bookData?.book ?? {}) as Record<string, unknown>;
    const thumbnails = (bookSub.thumbnails as ThumbnailEntry[] | undefined) ?? [];

    const match = findThumbnailById(thumbnails, input.thumbnailId);
    if (!match) {
      return errors.notFound('Thumbnail');
    }
    if (match.entry.aspectRatio !== '16:9') {
      return errors.validation('Only 16:9 thumbnails are supported');
    }
    if (!match.entry.storageRef) {
      return errorResponse(
        ErrorCodes.FORBIDDEN,
        'Source thumbnail has no storage reference',
        403,
      );
    }

    // 2. Download source bytes (GDrive via owner-token OR legacy Supabase).
    //    Size is enforced inside the helper via `maxBytes` so we never hold a
    //    2 GB file in memory on a small Railway container.
    let downloaded;
    try {
      downloaded = await downloadFromStorageRef(match.entry.storageRef, {
        adminClient,
        ownerUserId: book.user_id,
        maxBytes: MAX_SIZE_BYTES,
      });
    } catch (err) {
      if (err instanceof StorageAdapterError) {
        if (err.code === 'AUTH_REQUIRED' || err.code === 'AUTH_EXPIRED') {
          return errorResponse(
            ErrorCodes.FORBIDDEN,
            "Owner's Google Drive is not connected — ask them to reconnect or upload the cover manually",
            403,
            { storageCode: err.code },
          );
        }
        if (err.code === 'FILE_NOT_FOUND') {
          return errors.notFound('Thumbnail file');
        }
        if (err.code === 'QUOTA_EXCEEDED') {
          return errorResponse(
            ErrorCodes.VALIDATION_ERROR,
            'Thumbnail exceeds 50MB limit',
            413,
          );
        }
      }
      logger.error('Failed to download source thumbnail', {
        context: CONTEXT,
        error: err instanceof Error ? err.message : String(err),
        metadata: { bookId: input.bookId, thumbnailId: input.thumbnailId },
      });
      return errorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Failed to download source thumbnail',
        500,
      );
    }

    // 3. Trust the bytes, not the metadata: GDrive / Supabase echo back
    //    whatever MIME the upload declared. Sniff the actual file header.
    const sniffed = sniffImageMime(downloaded.buffer);
    if (!sniffed) {
      return errorResponse(
        ErrorCodes.VALIDATION_ERROR,
        'Unsupported image format (magic-byte check failed)',
        415,
      );
    }
    if (!ALLOWED_IMAGE_TYPES.includes(sniffed)) {
      return errorResponse(
        ErrorCodes.VALIDATION_ERROR,
        `Unsupported image format: ${sniffed}`,
        415,
      );
    }
    // Prefer the sniffed type over the provider-reported one — that's what
    // we pass to storage as Content-Type.
    downloaded.mimeType = sniffed;

    // 4. Target path + orphan cleanup (same pattern as ch01 upload).
    const storagePath = buildFeaturedAssetPath(
      input.channelName,
      input.slug,
      'cover',
      downloaded.mimeType,
    );
    const folder = storagePath.split('/').slice(0, -1).join('/');

    const { data: existing } = await adminClient.storage.from(BUCKET).list(folder);
    if (existing) {
      const coverFiles = existing
        .filter((f) => f.name.startsWith('cover.'))
        .map((f) => `${folder}/${f.name}`);
      if (coverFiles.length > 0) {
        await adminClient.storage.from(BUCKET).remove(coverFiles);
      }
    }

    // 5. Upload.
    const { error: uploadError } = await adminClient.storage
      .from(BUCKET)
      .upload(storagePath, downloaded.buffer, {
        contentType: downloaded.mimeType,
        upsert: true,
      });

    if (uploadError) {
      logger.error('Failed to upload copied thumbnail', {
        context: CONTEXT,
        error: uploadError.message,
        metadata: { path: storagePath },
      });
      return errors.internal('Upload failed');
    }

    const { data: urlData } = adminClient.storage
      .from(BUCKET)
      .getPublicUrl(storagePath);

    // 6. Atomic DB update + rollback on failure.
    const { error: dbError } = await adminClient
      .from('cms_channel_books')
      .update({
        public_cover_url: urlData.publicUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.channelBookId);

    if (dbError) {
      await adminClient.storage.from(BUCKET).remove([storagePath]);
      logger.error('Rolled back copy after DB error', {
        context: CONTEXT,
        error: dbError.message,
        metadata: { channelBookId: input.channelBookId, path: storagePath },
      });
      return errors.internal('Failed to persist cover URL');
    }

    logger.info('Copied thumbnail to public cover', {
      context: CONTEXT,
      metadata: {
        channelBookId: input.channelBookId,
        bookId: input.bookId,
        thumbnailId: input.thumbnailId,
        path: storagePath,
        size: downloaded.byteLength,
        mimeType: downloaded.mimeType,
      },
    });

    return successResponse({ publicUrl: urlData.publicUrl });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-featured-assets-copy-from-thumbnail',
      apiPath: `${CONTEXT}.POST`,
    });
  }
}
