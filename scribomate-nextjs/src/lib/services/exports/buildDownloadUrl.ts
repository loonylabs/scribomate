// src/lib/services/exports/buildDownloadUrl.ts

import type { JobRowForUrl } from './buildFileUrl';
import type { ExportJobMetadata } from './exportJobMetadata.types';
import { getStorageRef } from './storageMetadataHelpers';

/**
 * Build a direct Google-Drive download URL for user-initiated Save-As.
 *
 * The user's browser fetches directly from Google using their existing Google
 * session cookie — no bytes flow through Scribomate / Railway infrastructure.
 *
 * Edge case: when the browser is signed out of Google (Incognito etc.), Google
 * shows a login prompt instead of streaming the file. Acceptable trade-off
 * per the storage-refactor plan.
 *
 * Returns `null` for legacy orphan jobs without `metadata.storage`.
 */
export function buildDownloadUrl(job: JobRowForUrl): string | null {
  const ref = getStorageRef(job.metadata as ExportJobMetadata | null | undefined);
  if (!ref || ref.provider !== 'google_drive') return null;
  return `https://drive.google.com/uc?id=${ref.fileId}&export=download`;
}
