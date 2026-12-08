'use client';

/**
 * apiCache.service — proactively warms the Cache-API namespace used by the
 * Service-Worker route handlers, so requests for a downloaded book's
 * metadata + section list + audio-history serve from cache when offline.
 *
 * Symmetric remove() too.
 *
 * Cache name must match the runtime-caching route in src/sw.ts.
 */

import { apiFetch } from '@/lib/api/apiFetch';

const API_CACHE_NAME = 'scribomate-api-v1';
// Must match the dedicated app-pages runtime route in src/sw.ts.
const APP_PAGES_CACHE_NAME = 'scribomate-app-pages-v1';

function isClient(): boolean {
  return typeof window !== 'undefined' && typeof caches !== 'undefined';
}

const RELATIVE_API_URLS_FOR_BOOK = (bookId: string): string[] => [
  `/api/books/${bookId}`,
  `/api/books/${bookId}/sections`,
  `/api/exports/section-audio/history/${bookId}`,
];

// App-internal HTML pages that need to be available offline after a book
// download — without seeding these, a user who downloads a book and then
// goes offline before opening the player lands on the offline-fallback page
// because the SW has never seen the URL yet.
const RELATIVE_PAGE_URLS_FOR_BOOK = (bookId: string): string[] => [
  `/listen?bookId=${bookId}`,
  `/books/${bookId}/read`,
];

/**
 * Decide whether a cached entry can be considered healthy and reused as-is.
 * Three failure modes covered:
 *   - Eviction → `match` returns undefined.
 *   - Non-200 status accidentally cached (defensive — shouldn't happen
 *     because Workbox cache strategies cache only 200s, but doesn't hurt).
 *   - SW fallback HTML stuck in the cache: if the response body looks like
 *     `/public/offline-fallback.html` (sentinel via <title>) we treat the
 *     entry as invalid — the user would land on the fallback page instead
 *     of the real document.
 *
 * The sentinel check only runs for `text/html` responses; everything else
 * (JSON, audio, etc.) passes the size/status gate alone.
 */
async function isCacheEntryHealthy(cache: Cache, url: string): Promise<boolean> {
  const cached = await cache.match(url);
  if (!cached) return false;
  if (cached.status !== 200) return false;

  const contentType = cached.headers.get('content-type') ?? '';
  if (contentType.includes('text/html')) {
    try {
      const text = await cached.clone().text();
      if (text.includes('<title>Offline · Scribomate</title>')) return false;
    } catch {
      // Body read failed — treat as invalid so we re-fetch.
      return false;
    }
  }
  return true;
}

/**
 * Fetch + cache the relevant API endpoints for a downloaded book, plus the
 * audio-player and reader HTML pages. Errors on individual endpoints are
 * tolerated — partial warm-up is OK, the SW falls back to network when
 * those entries are missed.
 *
 * Smart-skip: each URL is checked for an existing healthy cache entry
 * first. If present, the fetch is skipped — saves traffic on the heal-on-
 * reconnect path where the function is called for every offline-tracked
 * book, most of which are already in good shape.
 */
export async function cacheApiForBook(bookId: string): Promise<void> {
  if (!isClient()) return;
  const apiCache = await caches.open(API_CACHE_NAME);
  const pagesCache = await caches.open(APP_PAGES_CACHE_NAME);
  await Promise.all([
    ...RELATIVE_API_URLS_FOR_BOOK(bookId).map(async (url) => {
      if (await isCacheEntryHealthy(apiCache, url)) return;
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (res.ok) await apiCache.put(url, res.clone());
      } catch {
        // Network failure during cache-warm is OK; we'll fall back to
        // network on the next online use.
      }
    }),
    ...RELATIVE_PAGE_URLS_FOR_BOOK(bookId).map(async (url) => {
      if (await isCacheEntryHealthy(pagesCache, url)) return;
      try {
        // mode: 'navigate' so the server returns the navigation HTML the
        // SW would also see for a real page visit (instead of an RSC chunk).
        const res = await fetch(url, {
          credentials: 'same-origin',
          mode: 'same-origin',
          headers: { Accept: 'text/html' },
        });
        if (res.ok) await pagesCache.put(url, res.clone());
      } catch {
        /* Silent — best-effort warm-up. */
      }
    }),
  ]);
}

/**
 * Self-heal pass over every offline-tracked book. Iterates the audio
 * download-manifests + the read-cache manifests, dedupes by bookId, and
 * calls `cacheApiForBook(bookId)` for each — which skips work for entries
 * that are already healthy (see `isCacheEntryHealthy`).
 *
 * Called by `useReadManifestAutoSync` on reconnect / focus / initial
 * mount. Cheap when the cache is fine: each healthy entry only costs a
 * `cache.match()` lookup, no network. Expensive only after an event that
 * actually broke the cache (LRU eviction, fallback-HTML stuck) — and
 * then exactly the broken entries are re-fetched.
 *
 * Returns counts for observability; callers may surface them as a
 * silent dev-log only.
 */
export async function healCachesForOfflineBooks(): Promise<{
  total: number;
  triggered: number;
  failed: number;
}> {
  if (!isClient()) return { total: 0, triggered: 0, failed: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { total: 0, triggered: 0, failed: 0 };
  }

  // Dynamic imports keep the manifest services lazy — they pull IndexedDB
  // helpers we don't want bundled into every page that imports apiCache.
  const [{ listManifests }, { listReadManifests }] = await Promise.all([
    import('./offlineBookManifest.service'),
    import('./offlineReadManifest.service'),
  ]);
  const [audioManifests, readManifests] = await Promise.all([
    listManifests().catch(() => []),
    listReadManifests().catch(() => []),
  ]);
  const bookIds = Array.from(
    new Set<string>([
      ...audioManifests.map((m) => m.bookId),
      ...readManifests.map((m) => m.bookId),
    ]),
  );
  if (bookIds.length === 0) return { total: 0, triggered: 0, failed: 0 };

  let failed = 0;
  await Promise.all(
    bookIds.map(async (bookId) => {
      try {
        await cacheApiForBook(bookId);
      } catch {
        failed++;
      }
    }),
  );
  return { total: bookIds.length, triggered: bookIds.length, failed };
}

export async function uncacheApiForBook(bookId: string): Promise<void> {
  if (!isClient()) return;
  const [apiCache, pagesCache] = await Promise.all([
    caches.open(API_CACHE_NAME),
    caches.open(APP_PAGES_CACHE_NAME),
  ]);
  await Promise.all([
    ...RELATIVE_API_URLS_FOR_BOOK(bookId).map((url) =>
      apiCache.delete(url).catch(() => undefined),
    ),
    ...RELATIVE_PAGE_URLS_FOR_BOOK(bookId).map((url) =>
      pagesCache.delete(url).catch(() => undefined),
    ),
  ]);
}

/**
 * Warm the dashboard-list cache. Called periodically (e.g. on each
 * successful dashboard load) so the offline dashboard always has the
 * latest snapshot of the user's books.
 */
export async function cacheDashboardList(): Promise<void> {
  if (!isClient()) return;
  const cache = await caches.open(API_CACHE_NAME);
  try {
    const res = await apiFetch('/api/books?limit=4&sort=recent', {
      credentials: 'same-origin',
    });
    if (res.ok) await cache.put('/api/books?limit=4&sort=recent', res.clone());
  } catch {
    // Silent.
  }
}
