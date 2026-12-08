// src/lib/storage/internalProxyUrl.ts

/**
 * Server-only helpers for talking to the internal storage proxy route
 * (`/api/storage/internal-proxy`).
 *
 * The route is locked down via a shared secret; these helpers hide the
 * header-injection so no caller forgets it. Client code MUST NOT import from
 * this module — `process.env.INTERNAL_PROXY_SECRET` is a server-only var
 * and leaks into the client bundle cause a build-time error (verified by
 * Next.js's env-var handling: vars without the `NEXT_PUBLIC_` prefix are
 * stripped from client bundles).
 *
 * Typical callers:
 *   - `bookAudioMerge.service.ts` — fetches section-audio server-side for
 *     concatenation.
 *   - `storyVideoRender.service.ts` — rewrites composition URLs before
 *     handing them to Remotion/Puppeteer.
 *
 * Historical note: the route used to be `/api/storage/proxy`; re03 renamed
 * it to `/internal-proxy` and added header-based auth. The helpers below
 * keep the interface stable so call-sites did not need to change beyond
 * the import.
 */

const INTERNAL_PROXY_PATH = '/api/storage/internal-proxy';

/**
 * Build an absolute URL that targets the server-internal storage proxy.
 *
 * Accepts either a raw GDrive file ID or a legacy full proxy URL (some
 * older DB rows persisted the full URL rather than the ID, and some
 * records still reference the old `/api/storage/proxy` path — both cases
 * are normalised to the current route).
 */
export function buildInternalProxyUrl(storagePathOrLegacyUrl: string): string {
  let fileId = storagePathOrLegacyUrl;
  if (
    storagePathOrLegacyUrl.includes('/api/storage/proxy') ||
    storagePathOrLegacyUrl.includes('/api/storage/internal-proxy')
  ) {
    const match = storagePathOrLegacyUrl.match(/[?&]id=([^&]+)/);
    if (match) fileId = match[1];
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3000';
  return `${appUrl}${INTERNAL_PROXY_PATH}?id=${fileId}&provider=google_drive`;
}

/**
 * Return the headers every server-internal caller must attach to requests
 * against the internal proxy. Throws early in production if the secret is
 * missing so deployment misconfiguration fails loud.
 */
export function getInternalProxyHeaders(): Record<string, string> {
  const secret = process.env.INTERNAL_PROXY_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        '[internalProxyUrl] INTERNAL_PROXY_SECRET is not set. The internal ' +
          'storage proxy will reject every request until it is configured.',
      );
    }
    // Dev warning only — local tests may not need it
    console.warn(
      '[internalProxyUrl] INTERNAL_PROXY_SECRET is not set (development). ' +
        'Internal proxy fetches will return 500 until it is configured.',
    );
    return {};
  }
  return { 'X-Internal-Proxy-Secret': secret };
}

/**
 * Convenience wrapper around `fetch` that attaches the secret header.
 * Use this for server-internal calls to the proxy so nobody has to remember
 * to set the header manually.
 */
export async function fetchInternalProxy(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const headers = {
    ...(init?.headers as Record<string, string> | undefined),
    ...getInternalProxyHeaders(),
  };
  return fetch(url, { ...init, headers });
}

/**
 * The relative path of the internal proxy. Exposed for tests and for
 * redirect-logic that needs to strip the path from a full URL. Consumers
 * should normally use `buildInternalProxyUrl` instead.
 */
export const INTERNAL_PROXY_PATH_ONLY = INTERNAL_PROXY_PATH;
