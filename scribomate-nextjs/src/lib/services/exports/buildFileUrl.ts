// src/lib/services/exports/buildFileUrl.ts

import type { ExportJobMetadata } from './exportJobMetadata.types';

/**
 * Minimal job-row shape that the URL/MediaRef builders need.
 *
 * Accepts any row that carries `metadata` — by design we do NOT consult
 * the persisted `file_url` column: the source of truth is
 * `metadata.storage`, never the persisted URL string (see
 * `docs/STORAGE-ARCHITECTURE.md`).
 *
 * The metadata type is intentionally permissive (accepts the raw `Json`
 * coming back from the Supabase client). `getStorageRef` defensively
 * narrows to the `storage` key — anything else is ignored.
 *
 * **Big-Bang note (re-egress, 2026-04):** the historical `buildFileUrl`
 * function (with its `'stream' | 'view' | 'download'` intent enum) and the
 * `intentForExportType` helper are gone. Use `buildMediaRef(job, type)` for
 * client-renderable MediaRef objects and `buildDownloadUrl(job)` for direct
 * Google-Drive Save-As URLs. Server-internal callers fetch through
 * `fetchInternalProxy(buildInternalProxyUrl(fileId))`. Zero proxy URLs
 * leak into the browser anymore — this file only keeps `JobRowForUrl` as
 * the shared type so the new builders can compile against the same shape.
 */
export interface JobRowForUrl {
  metadata: ExportJobMetadata | Record<string, unknown> | unknown | null | undefined;
}
