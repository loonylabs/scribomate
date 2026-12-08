/**
 * Shared helper to resolve image URLs + storage paths from sys_jobs_export metadata.
 * Provider-agnostic (Supabase signed URL, Google Drive proxy URL).
 */

import { logger } from '@/lib/logging';
import { getStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { getStorageProvider } from '@/lib/storage';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

/**
 * Resolve both download URL and canonical storage path for an image job.
 *
 * storagePath semantics:
 * - Supabase: storageRef.path matches the value stored in book_data
 * - Google Drive: metadata.image.storage_path (original generateImage path) if present,
 *   else fall back to fileId (not useful for book_data comparison but better than empty)
 */
export async function resolveImageFromMetadata(
  jobMetadata: Record<string, unknown> | null,
  context = 'signedUrlHelper'
): Promise<{ url: string; storagePath: string } | null> {
  if (!jobMetadata) return null;

  const typedMetadata = jobMetadata as ExportJobMetadata;
  const storageRef = getStorageRef(typedMetadata);
  if (!storageRef) return null;

  try {
    // For Google-Drive refs we surface the bare `fileId` so consumers
    // (e.g. `<GDriveImage src={…}>`) can resolve it to a blob URL with
    // zero Railway egress. Supabase still needs a signed URL.
    let url: string;
    if (storageRef.provider === 'google_drive') {
      url = storageRef.fileId;
    } else {
      // Legacy non-Drive ref: the factory throws for removed providers → caught below.
      const adapter = getStorageProvider(storageRef.provider);
      url = (await adapter.getDownloadUrl(storageRef)) ?? '';
    }
    if (!url) return null;

    let storagePath = '';
    if (storageRef.provider === 'supabase') {
      storagePath = storageRef.path;
    } else if (storageRef.provider === 'google_drive') {
      const image = (typedMetadata as { image?: { storage_path?: string } }).image;
      storagePath = image?.storage_path || storageRef.fileId;
    }

    return { url, storagePath };
  } catch (error) {
    logger.warn('[signedUrlHelper] Failed to resolve image from metadata', {
      context,
      metadata: { error: error instanceof Error ? error.message : 'Unknown' },
    });
    return null;
  }
}

/**
 * Thin wrapper around resolveImageFromMetadata for consumers that only need the URL.
 */
export async function buildSignedImageUrl(
  jobMetadata: Record<string, unknown> | null,
  context = 'signedUrlHelper'
): Promise<string | null> {
  const resolved = await resolveImageFromMetadata(jobMetadata, context);
  return resolved?.url ?? null;
}
