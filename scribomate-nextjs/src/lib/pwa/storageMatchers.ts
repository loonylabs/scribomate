/**
 * Pure URL predicates for the Service Worker's Supabase-Storage runtime
 * caching (src/sw.ts).
 *
 * Extracted from sw.ts so the matcher logic is unit-testable WITHOUT a Service
 * Worker runtime — sw.ts pulls in serwist/`self` globals that don't exist under
 * vitest. The predicates below are plain functions over a `URL`.
 *
 * Two matchers, and the ORDER they are registered in sw.ts matters (Serwist
 * uses the first matching entry):
 *   1. `isMiraCardStorageUrl`  — NARROW, registered FIRST.
 *   2. `isSupabaseStorageObjectUrl` — BROAD, registered SECOND (everything else).
 */

/** Supabase-Storage object host — production (`*.supabase.co`) + local dev. */
function isSupabaseStorageHost(url: URL): boolean {
  return (
    url.hostname.endsWith('.supabase.co') ||
    url.hostname === '127.0.0.1' ||
    url.hostname === 'localhost'
  );
}

/**
 * Any Supabase-Storage object URL (`sign` / `authenticated` / `public`).
 *
 * BROAD matcher — covers Mira cards, adventure music, export-studio reference
 * previews, CMS assets, voice previews, etc. Most of these render as no-cors
 * `<img>`/`<audio>` → opaque responses (status 0), so sw.ts caches them with
 * `statuses: [0, 200]`. Do NOT tighten that without giving every consumer a
 * CORS load path (see the Mira-specific matcher for why).
 */
export function isSupabaseStorageObjectUrl(url: URL): boolean {
  if (!isSupabaseStorageHost(url)) return false;
  return /^\/storage\/v1\/object\/(sign|authenticated|public)\//.test(url.pathname);
}

/**
 * Mira-card images specifically (bucket `mira-cards-images`).
 *
 * NARROW matcher — a subset of {@link isSupabaseStorageObjectUrl}, MUST be
 * registered BEFORE the broad one. The Mira `<img>` tags carry
 * `crossOrigin="anonymous"`, so their responses are real CORS responses with a
 * visible HTTP status. That lets sw.ts cache `statuses: [200]` ONLY — a `400`
 * "missing file" is therefore never cached, which is the root-cause fix for the
 * stuck-placeholder bug (an opaque 400 used to get cached forever under
 * `ignoreSearch`).
 */
export function isMiraCardStorageUrl(url: URL): boolean {
  return isSupabaseStorageObjectUrl(url) && url.pathname.includes('/mira-cards-images/');
}
