// src/lib/storage/mediaRefFromProxyUrl.ts

import type { MediaRef } from './mediaRef.types';
import { CACHE_POLICIES } from './cachePolicy.config';
import type { ExportType } from '@/lib/config/exports.config';

/**
 * Transitional helper: build a `MediaRef` from a legacy proxy-URL or a bare
 * GDrive file ID.
 *
 * **When to use:**
 * - When consuming an API response whose shape still returns URL strings
 *   (the Railway-egress refactor migrates routes incrementally; this helper
 *   bridges un-migrated routes).
 * - Wraps the existing URL/fileId into a typed `MediaRef` so the consumer
 *   can use `<GDriveAudio mediaRef={...}>` etc. without constructing its
 *   own discriminated-union object.
 *
 * **When NOT to use:**
 * - When the route already exposes a `mediaRef` field — consume that directly
 *   (avoids fileId-extraction overhead).
 * - For URLs that are not Scribomate proxy URLs (Supabase public URLs,
 *   external URLs, etc.) — this helper only handles GDrive-backed assets.
 *
 * Accepts three input shapes:
 *   1. Full proxy URL: `https://scribomate.ai/api/storage/proxy?id=XYZ&provider=google_drive`
 *   2. Relative proxy URL: `/api/storage/proxy?id=XYZ&provider=google_drive`
 *   3. Bare fileId: `XYZ`
 *
 * Returns `null` if the input doesn't parse into a GDrive file ID. Callers
 * should treat `null` as "asset not available" and render fallback UI.
 */
export function mediaRefFromProxyUrl(
  urlOrFileId: string | null | undefined,
  exportType: ExportType,
): MediaRef | null {
  if (!urlOrFileId) return null;

  let fileId = urlOrFileId;

  // Unwrap any of our internal proxy-URL shapes that carry a GDrive `id`:
  //   - legacy:  /api/storage/proxy?id=...
  //   - current: /api/storage/internal-proxy?id=...
  // Used by image/video call-sites whose persisted data still carries a
  // proxy URL string. Audio consumers pass `MediaRef` directly and never
  // reach this path.
  if (
    fileId.includes('/api/storage/proxy') ||
    fileId.includes('/api/storage/internal-proxy')
  ) {
    const match = fileId.match(/[?&]id=([^&]+)/);
    if (!match) return null;
    fileId = decodeURIComponent(match[1]);
  }

  // Reject obvious non-IDs (blob:, data:, full URLs without a known host)
  if (
    !fileId ||
    fileId.startsWith('blob:') ||
    fileId.startsWith('data:') ||
    fileId.startsWith('http://') ||
    fileId.startsWith('https://')
  ) {
    return null;
  }

  return {
    kind: 'gdrive',
    fileId,
    cachePolicy: CACHE_POLICIES[exportType],
  };
}
