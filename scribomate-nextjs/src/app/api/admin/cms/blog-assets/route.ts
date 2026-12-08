/**
 * Admin Blog Assets Upload API
 *
 * POST   /api/admin/cms/blog-assets - Upload an inline editor image to the
 *                                      cms-blog-assets public bucket.
 * DELETE /api/admin/cms/blog-assets - Delete an inline image.
 *
 * Storage path pattern:
 *   - Inline:  {postId}/inline/{filename}.{ext}
 *
 * Public URL: {SUPABASE_URL}/storage/v1/object/public/cms-blog-assets/{path}
 *
 * Cover images are no longer manual uploads — covers are now generated
 * from the post's category (see src/lib/blog/cover-designs/).
 *
 * @since Blog CMS
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';

const BUCKET = 'cms-blog-assets';
const CONTEXT = 'api/admin/cms/blog-assets';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
// Must match `file_size_limit` in the cms-blog-assets bucket migration.
const MAX_SIZE_BYTES = 5_242_880; // 5 MB
const MAX_SIZE_MB = MAX_SIZE_BYTES / 1024 / 1024;

// Path pattern: {uuid}/inline/{slug}.{ext}
const STORAGE_PATH_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/inline\/[a-z0-9]+(-[a-z0-9]+)*\.(jpg|jpeg|png|webp|gif)$/;

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const storagePath = formData.get('path') as string | null;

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
      return errors.validation(`File too large (max ${MAX_SIZE_MB}MB)`);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const adminClient = getAdminClient();

    // Replace any pre-existing object at the same path before upserting.
    await adminClient.storage.from(BUCKET).remove([storagePath]);

    const { error: uploadError } = await adminClient.storage
      .from(BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      logger.error('Failed to upload blog asset', {
        context: CONTEXT,
        error: uploadError.message,
        metadata: { path: storagePath },
      });
      return errors.internal('Failed to upload file');
    }

    const { data: urlData } = adminClient.storage.from(BUCKET).getPublicUrl(storagePath);

    logger.info('Blog asset uploaded', {
      context: CONTEXT,
      metadata: { path: storagePath, size: file.size, type: file.type },
    });

    return successResponse({ publicUrl: urlData.publicUrl });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-blog-assets-upload',
      apiPath: `${CONTEXT}.POST`,
    });
  }
}

export async function DELETE(request: NextRequest) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const body = await request.json();
    const storagePath = body?.path;
    if (typeof storagePath !== 'string' || !STORAGE_PATH_PATTERN.test(storagePath)) {
      return errors.validation('Invalid storage path');
    }

    const adminClient = getAdminClient();
    const { error } = await adminClient.storage.from(BUCKET).remove([storagePath]);

    if (error) {
      logger.error('Failed to delete blog asset', {
        context: CONTEXT,
        error: error.message,
        metadata: { path: storagePath },
      });
      return errors.internal('Failed to delete file');
    }

    return successResponse({ deleted: true, path: storagePath });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-blog-assets-delete',
      apiPath: `${CONTEXT}.DELETE`,
    });
  }
}
