// src/lib/services/exports/buildMediaRef.ts

import type { JobRowForUrl } from './buildFileUrl';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import type { ExportJobMetadata } from './exportJobMetadata.types';
import type { ExportType } from '@/lib/config/exports.config';
import { CACHE_POLICIES } from '@/lib/storage/cachePolicy.config';
import { getStorageRef } from './storageMetadataHelpers';

/**
 * Build a typed `MediaRef` for the given export job.
 *
 * Returns `null` for legacy orphan jobs without `metadata.storage` (pre-2026-02,
 * before the storage-refactor). Matches the behavior of `buildFileUrl`. The
 * caller decides what `null` means in their UI context — typically
 * "Export not available, please regenerate".
 *
 * Only `google_drive` refs are currently produced. `supabase` metadata returns
 * `null` because user-generated assets live on GDrive; public Supabase assets
 * (like Channels featured-book covers) don't go through this builder.
 */
export function buildMediaRef(
  job: JobRowForUrl,
  exportType: ExportType,
): MediaRef | null {
  const ref = getStorageRef(job.metadata as ExportJobMetadata | null | undefined);
  if (!ref || ref.provider !== 'google_drive') return null;

  return {
    kind: 'gdrive',
    fileId: ref.fileId,
    mimeType: ref.mimeType,
    cachePolicy: CACHE_POLICIES[exportType],
  };
}
