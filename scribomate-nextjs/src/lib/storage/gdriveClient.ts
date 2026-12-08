/**
 * Client-side Google Drive file fetcher.
 *
 * Uses an OAuth token obtained from /api/auth/gdrive-token to fetch files
 * directly from the GDrive API — bypassing the Railway proxy entirely.
 */

/**
 * Extract a GDrive fileId from a storage-proxy URL.
 *
 * Used by features that still carry proxy-URL strings (audio/video gallery
 * cards, moment-video preview, music/SFX pickers) to translate them back
 * into a fileId so the consumer can call `fetchGDriveFileAsBlob` directly.
 *
 * New audio flows should pass `MediaRef` / bare fileIds end-to-end and
 * avoid this helper — it exists only for the URL-string consumers that
 * haven't been migrated yet. Returns `null` for URLs that don't match
 * our proxy shape (blob:, data:, external, etc.).
 */
export function extractFileIdFromProxyUrl(url: string): string | null {
  if (
    !url.includes('/api/storage/proxy') &&
    !url.includes('/api/storage/internal-proxy')
  ) {
    return null;
  }
  return url.match(/[?&]id=([^&]+)/)?.[1] ?? null;
}

/**
 * Thrown when the GDrive API rejects our OAuth credentials and a refresh
 * attempt also failed. Consumers can special-case this to trigger the
 * reconnect-banner flow instead of surfacing a generic "error" state.
 */
export class GDriveAuthError extends Error {
  constructor(message = 'GDrive authentication required') {
    super(message);
    this.name = 'GDriveAuthError';
  }
}

/**
 * Fetch a GDrive file as Blob using an OAuth token.
 * On 401, invalidates the token cache and retries once with a fresh token.
 * This handles the case where the cached token has expired at Google's side
 * before our local expiry timestamp catches it.
 *
 * If the second attempt also returns 401 — or the token endpoint can't
 * hand out a fresh token at all — throws `GDriveAuthError` so consumers
 * can route the user to the reconnect flow instead of displaying a
 * generic retry button.
 */
export async function fetchGDriveFileAsBlob(fileId: string, token: string): Promise<Blob> {
  const doFetch = async (t: string) =>
    fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${t}` },
    });

  let res = await doFetch(token);

  if (res.status === 401) {
    // Token expired at Google — invalidate cache and fetch a fresh one
    const { getGDriveToken, invalidateGDriveTokenCache } = await import('@/lib/hooks/useGDriveToken');
    invalidateGDriveTokenCache();
    const freshToken = await getGDriveToken();
    if (!freshToken) {
      throw new GDriveAuthError('GDrive token refresh failed — user must reconnect');
    }
    res = await doFetch(freshToken);
    if (res.status === 401) {
      throw new GDriveAuthError('GDrive rejected refreshed token — user must reconnect');
    }
  }

  if (!res.ok) {
    throw new Error(`GDrive fetch failed: ${res.status} ${res.statusText}`);
  }
  return res.blob();
}

/**
 * Fetch a GDrive file as ArrayBuffer for audio decoding / waveform analysis.
 *
 * Strict OAuth-only path — the caller must already have a fileId (bare GDrive
 * ID, as carried by a `MediaRef`). There is no URL-string acceptance here:
 * the download URL form is CORS-blocked for `fetch()`, and we no longer want
 * a silent fallback to a plain `fetch()` that would leak Railway egress or
 * hit CORS errors.
 */
export async function fetchGDriveArrayBuffer(fileId: string): Promise<ArrayBuffer> {
  const { getGDriveToken } = await import('@/lib/hooks/useGDriveToken');
  const token = await getGDriveToken();
  if (!token) {
    throw new Error('No GDrive OAuth token available');
  }
  const blob = await fetchGDriveFileAsBlob(fileId, token);
  return blob.arrayBuffer();
}
