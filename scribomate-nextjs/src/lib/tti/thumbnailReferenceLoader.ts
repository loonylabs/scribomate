/**
 * Thumbnail Reference Image Loader
 *
 * Loads thumbnail reference images from the private Supabase bucket
 * via signed URLs and converts them to base64 for use with TTI middleware.
 *
 * Used by the thumbnail generation API route.
 */

import { createClient } from '@supabase/supabase-js';
import { getThumbnailReferenceById } from '@/lib/config/thumbnail';
import { logger } from '@/lib/logging';

/**
 * Load a thumbnail reference image by its ID.
 * Uses service role key to generate a signed URL, then fetches the image.
 * Returns base64 data and mime type, or null if not found/failed.
 */
export async function loadThumbnailReferenceImage(
  thumbnailReferenceId: string
): Promise<{ base64: string; mimeType: string } | null> {
  const ref = getThumbnailReferenceById(thumbnailReferenceId);
  if (!ref) {
    logger.warn('[thumbnailReferenceLoader] Thumbnail reference not found', {
      context: 'loadThumbnailReferenceImage',
      metadata: { thumbnailReferenceId },
    });
    return null;
  }

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );

    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from('thumbnail-style-references')
      .createSignedUrl(ref.filename, 300); // 5 minutes — only needed for this fetch

    if (signedUrlError || !signedUrlData?.signedUrl) {
      logger.error('[thumbnailReferenceLoader] Failed to create signed URL', {
        context: 'loadThumbnailReferenceImage',
        metadata: { thumbnailReferenceId, error: signedUrlError?.message },
      });
      return null;
    }

    const response = await fetch(signedUrlData.signedUrl);
    if (!response.ok) {
      logger.error('[thumbnailReferenceLoader] Failed to fetch thumbnail reference image', {
        context: 'loadThumbnailReferenceImage',
        metadata: { thumbnailReferenceId, status: response.status },
      });
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');

    const contentType = response.headers.get('content-type') || 'image/png';
    const mimeType = contentType.startsWith('image/') ? contentType : 'image/png';

    logger.debug('[thumbnailReferenceLoader] Loaded thumbnail reference image', {
      context: 'loadThumbnailReferenceImage',
      metadata: { thumbnailReferenceId, sizeBytes: arrayBuffer.byteLength },
    });

    return { base64, mimeType };
  } catch (error) {
    logger.error('[thumbnailReferenceLoader] Error loading thumbnail reference image', {
      context: 'loadThumbnailReferenceImage',
      metadata: {
        thumbnailReferenceId,
        error: error instanceof Error ? error.message : 'Unknown',
      },
    });
    return null;
  }
}

/**
 * Load multiple thumbnail reference images by their IDs.
 * Returns only successfully loaded images (filters out failures).
 */
export async function loadThumbnailReferenceImages(
  thumbnailReferenceIds: string[]
): Promise<Array<{ base64: string; mimeType: string }>> {
  const results = await Promise.all(
    thumbnailReferenceIds.map((id) => loadThumbnailReferenceImage(id))
  );
  return results.filter((r): r is { base64: string; mimeType: string } => r !== null);
}
