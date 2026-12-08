/// <reference lib="webworker" />

/**
 * Service Worker source — compiled by @serwist/next to public/sw.js at build time.
 *
 * Story E foundation (C1): minimal registration + default cache strategies for
 * static assets, with shell precaching. Custom routes for API caching land in
 * the C6 commit (cached API for downloaded books).
 *
 * Update strategy: we do NOT call skipWaiting() here so that the new SW stays
 * in "waiting" state. The C4 commit's AppUpdateBanner uses a postMessage
 * from the page to trigger skipWaiting() only when the user clicks
 * "Aktualisieren" in the banner.
 */

import { defaultCache } from '@serwist/next/worker';
import type { PrecacheEntry, SerwistGlobalConfig, RuntimeCaching } from 'serwist';
import { CacheableResponsePlugin, CacheFirst, ExpirationPlugin, NetworkFirst, Serwist, StaleWhileRevalidate } from 'serwist';
import { isOfflineContentPage, isOfflineStartPage } from '@/lib/pwa/appPageMatchers';
import { isMiraCardStorageUrl, isSupabaseStorageObjectUrl } from '@/lib/pwa/storageMatchers';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// PWA offline-book routes — registered BEFORE defaultCache so they win
// when their patterns match. NetworkFirst with 3s timeout means: when
// online the user gets fresh data (and we update the cache transparently),
// when offline the SW serves whatever was last cached. The page-side
// apiCache.service warms these entries at download time so a freshly
// downloaded book has its metadata immediately available offline.
const offlineApiCaching: RuntimeCaching[] = [
  {
    matcher: /\/api\/books\/[^/]+(\/sections)?$/,
    handler: new NetworkFirst({
      cacheName: 'scribomate-api-v1',
      networkTimeoutSeconds: 3,
    }),
    method: 'GET',
  },
  {
    matcher: /\/api\/exports\/section-audio\/history\/[^/]+$/,
    handler: new NetworkFirst({
      cacheName: 'scribomate-api-v1',
      networkTimeoutSeconds: 3,
    }),
    method: 'GET',
  },
  {
    // All /api/books?... list queries (dashboard recent, BookManagementDialog
    // full list with status filters, etc.) cached as SWR. Previously only
    // matched ?sort=recent — the Bibliothek dialog uses
    // ?limit=1000&status=in_progress and was falling through to the network
    // path, showing an empty list + error toast offline.
    matcher: /\/api\/books\?/,
    handler: new StaleWhileRevalidate({
      cacheName: 'scribomate-api-v1',
    }),
    method: 'GET',
  },
  // Supabase REST API queries used by the Reader page (useStoryReaderData
  // calls `supabase.from('cnt_books').select(...)` and similar). These go
  // out as `https://{project}.supabase.co/rest/v1/cnt_books?...` and were
  // NOT covered by the `/api/books/...` patterns above — that's the actual
  // root cause why non-Mira books (e.g. classic whiteboard books) failed
  // to open in the Reader offline even though their read-manifest existed.
  // NetworkFirst with 3 s timeout: fresh data online, transparent cache
  // fallback offline. Cache key is the full URL (book-id is part of the
  // query string), so each book + endpoint pair has its own entry.
  // Supabase REST queries used by the Reader page (useStoryReaderData calls
  // `supabase.from('cnt_books').select(...)` etc.). Function matcher
  // because RegExp matchers in Serwist don't apply to cross-origin
  // requests by default — and Supabase REST is always cross-origin.
  {
    matcher: ({ url }) => {
      const isSupabaseHost =
        url.hostname.endsWith('.supabase.co') ||
        url.hostname === '127.0.0.1' ||
        url.hostname === 'localhost';
      if (!isSupabaseHost) return false;
      return (
        url.pathname.startsWith('/rest/v1/cnt_books') ||
        url.pathname.startsWith('/rest/v1/cnt_book_sections')
      );
    },
    handler: new NetworkFirst({
      cacheName: 'scribomate-supabase-v1',
      networkTimeoutSeconds: 3,
    }),
    method: 'GET',
  },
  // ── Mira Cards images — NARROW matcher, registered FIRST ──────────────────
  // Bug fix: Mira <img> tags now carry crossOrigin="anonymous", so their
  // responses are real CORS responses with a visible HTTP status. We cache
  // `statuses: [200]` ONLY, so a 400 "missing file" is NEVER cached. Previously
  // these loaded no-cors → opaque (status 0); because status 0 was cacheable +
  // `ignoreSearch` strips the token, a single failed load (a card visited
  // before its image existed in the bucket) got cached forever and served a
  // stuck placeholder for that card.
  //
  // New cacheName (`-v2`) so the old poisoned entries in `mira-cards-images`
  // are never consulted again — no manual cache-clear needed for affected users.
  //
  // Function matcher (not RegExp): a RegExp matcher only applies to same-origin
  // requests in Serwist/Workbox; cross-origin Supabase URLs would fall through.
  {
    matcher: ({ url }) => isMiraCardStorageUrl(url),
    handler: new CacheFirst({
      cacheName: 'mira-cards-images-v2',
      matchOptions: { ignoreSearch: true },
      plugins: [
        {
          // Strip the rotating signed-URL token from the cache key so every
          // fresh signature (24h TTL) hits the same entry. The request still
          // goes out with the token (server needs it on a cache-miss).
          cacheKeyWillBeUsed: async ({ request }) => {
            const url = new URL(request.url);
            url.search = '';
            return url.toString();
          },
        },
        // crossOrigin="anonymous" → real CORS response → cache successes only.
        new CacheableResponsePlugin({ statuses: [200] }),
        new ExpirationPlugin({
          maxAgeSeconds: 90 * 24 * 60 * 60, // 90 days
          maxEntries: 200,
        }),
      ],
    }),
    method: 'GET',
  },
  // ── All OTHER Supabase Storage assets — BROAD matcher, registered SECOND ───
  // Adventure music, export-studio reference previews, CMS assets, voice
  // previews, etc. These still render mostly as no-cors <img>/<audio> → opaque
  // (status 0), so `statuses: [0, 200]` stays REQUIRED here. Do not tighten it
  // without giving each consumer a CORS load path (see the Mira matcher above).
  //
  // cacheName kept as `mira-cards-images` (despite now excluding Mira) so the
  // other consumers' existing cached bytes are NOT invalidated by this change.
  {
    matcher: ({ url }) => isSupabaseStorageObjectUrl(url),
    handler: new CacheFirst({
      cacheName: 'mira-cards-images',
      matchOptions: { ignoreSearch: true },
      plugins: [
        {
          // Strip the signed-URL token from the cache key so every fresh
          // signature hits the same entry. The actual request still goes
          // out with the token (server needs it for auth on cache-miss).
          cacheKeyWillBeUsed: async ({ request }) => {
            const url = new URL(request.url);
            url.search = '';
            return url.toString();
          },
        },
        // <img>/<audio>-tag requests are no-cors → opaque responses (status 0).
        // Workbox refuses to cache status 0 by default; this plugin opts in.
        new CacheableResponsePlugin({ statuses: [0, 200] }),
        new ExpirationPlugin({
          maxAgeSeconds: 90 * 24 * 60 * 60, // 90 days
          maxEntries: 200,
        }),
      ],
    }),
    method: 'GET',
  },
  // Mira Cards URL-Map API — without this cached, the app cannot render
  // any card image offline even when the bytes are in the storage cache,
  // because it has no URL to put into <img src>. SWR keeps the map fresh
  // online and survives offline.
  {
    matcher: /\/api\/mira-cards\/card-images(\?|$)/,
    handler: new StaleWhileRevalidate({
      cacheName: 'scribomate-api-v1',
      plugins: [
        new ExpirationPlugin({
          maxAgeSeconds: 7 * 24 * 60 * 60, // 7 days
        }),
      ],
    }),
    method: 'GET',
  },
  // Launch pages of the installed PWA: start_url `/` (which a signed-in user
  // gets as a redirect to /dashboard) and /dashboard itself. Before this route
  // they fell through to defaultCache's `others` route, whose 24 h expiry made
  // every offline launch more than a day after the last online one show the
  // offline-fallback page - downloaded audiobooks were unreachable (measured
  // 2026-12-08 on a production build).
  //
  // NetworkFirst, not SWR: online the user must always get the live answer
  // for `/` (a signed-out user gets the landing page, not a stale redirect to
  // /dashboard). The cached `/` is an opaqueredirect (status 0), which
  // NetworkFirst's default cacheable check accepts. The 90-day expiry is a
  // heuristic matching the content-page cache below, not derived.
  {
    matcher: ({ url, sameOrigin, request }) => {
      if (!sameOrigin) return false;
      if (request.destination !== 'document') return false;
      return isOfflineStartPage(url);
    },
    handler: new NetworkFirst({
      cacheName: 'scribomate-start-pages-v1',
      plugins: [
        new ExpirationPlugin({
          maxAgeSeconds: 90 * 24 * 60 * 60, // 90 days
          maxEntries: 10,
        }),
      ],
    }),
    method: 'GET',
  },
  // App content pages that need to survive offline — primarily the audio
  // player (/listen?bookId=…) and the reader (/books/[bookId]/read). These
  // are app-internal routes the user opens from book cards / dashboard;
  // without a dedicated cache they share the small LRU-bounded `pages`
  // default cache and get evicted after some browsing. Dedicated cache
  // with 100 entries keeps both routes available for offline downloaded /
  // read books even after extended sessions.
  //
  // Function matcher because /listen carries a `?bookId=` query — Serwist
  // RegExp matchers only consider pathname, so a function lets us match
  // both the bare `/listen` and `/listen?bookId=…` cache keys consistently.
  {
    matcher: ({ url, sameOrigin, request }) => {
      if (!sameOrigin) return false;
      if (request.destination !== 'document') return false;
      return isOfflineContentPage(url);
    },
    handler: new StaleWhileRevalidate({
      cacheName: 'scribomate-app-pages-v1',
      plugins: [
        new ExpirationPlugin({
          maxAgeSeconds: 90 * 24 * 60 * 60, // 90 days
          maxEntries: 100,
        }),
      ],
    }),
    method: 'GET',
  },
  // i18next locale files — without this cached, components that mount only
  // when the user goes offline (OfflineBanner, AppUpdateBanner) can't resolve
  // their translation keys and render raw strings like
  // "pwa.offline.banner.title". SWR keeps locales fresh online; offline the
  // last-known version is served instantly. Both `/locales/...` (default
  // i18next-http-backend path) and `/static/locales/...` (custom loadPath)
  // are matched so neither layout-out triggers a cache-miss.
  {
    matcher: ({ url, sameOrigin }) => {
      if (!sameOrigin) return false;
      return /^\/(?:static\/)?locales\/[^/]+\/.*\.json$/.test(url.pathname);
    },
    handler: new StaleWhileRevalidate({
      cacheName: 'scribomate-locales-v1',
      plugins: [
        new ExpirationPlugin({
          maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
          maxEntries: 100,
        }),
      ],
    }),
    method: 'GET',
  },
  // Marketing routes (Blog, Pricing, Credit-Packages, Credit-Promo) — SWR
  // so they show the last-known version offline and refresh transparently
  // when online. Includes EN-prefix variants. Pricing is a Client Component
  // that redirects to /credit-packages (authenticated) or /credit-promo
  // (anonymous); without those two in the cache the redirect lands on the
  // offline-fallback page even though /pricing itself was cached.
  {
    matcher: ({ url, sameOrigin, request }) => {
      if (!sameOrigin) return false;
      if (request.destination !== 'document') return false;
      return /^\/(en\/)?(blog|pricing|credit-packages|credit-promo)(\/|$)/.test(url.pathname);
    },
    handler: new StaleWhileRevalidate({
      cacheName: 'scribomate-marketing-v1',
      plugins: [
        new ExpirationPlugin({
          maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
          maxEntries: 50,
        }),
      ],
    }),
    method: 'GET',
  },
];

// Static offline-fallback HTML — served when a document request fails
// (cold-start offline on /channels, /pricing, /blog, etc. — never visited
// before, so cacheOnNavigation has nothing for them). The file lives under
// public/ and is precached by `__SW_MANIFEST` automatically (Serwist picks
// up everything in public/ into the precache list).
const OFFLINE_FALLBACK_URL = '/offline-fallback.html';

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // User-controlled updates: the C4 banner sends 'SKIP_WAITING' message to
  // trigger activation. Until then the new SW stays in 'waiting' so the
  // running session keeps its existing JS bundle (no mid-session reload).
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [...offlineApiCaching, ...defaultCache],
  fallbacks: {
    entries: [
      {
        url: OFFLINE_FALLBACK_URL,
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

// Manual SKIP_WAITING handler — called by the AppUpdateBanner click handler
// once we land C4. Until then this is a no-op since no client sends it.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

// Background Sync API — fires when the device regains connectivity after
// an outage, even if the app tab is closed. We use it to revalidate every
// `/api/books/[id]` entry in the SW cache so the next visit shows fresh
// data without the user explicitly triggering a sync. The same scrub also
// runs on Android Chrome's periodic-sync if registered (we only register
// the one-shot 'sync' tag from app code; periodic-sync needs a permission
// prompt we don't want to ask for yet).
//
// NOTE: SW has no React-Context. We iterate the api-cache directly by
// regex-matching `/api/books/[uuid]` keys, then re-fetch with the cookies
// from the original request (Workbox routes' default credentials behave
// the same way during normal navigation). Failed fetches are ignored —
// the foreground sync (useReadManifestAutoSync) will retry.
async function revalidateBookApiCache(): Promise<void> {
  try {
    const cache = await caches.open('scribomate-api-v1');
    const keys = await cache.keys();
    const bookEntries = keys.filter((req) =>
      /\/api\/books\/[^/?]+(\?|$)/.test(new URL(req.url).pathname),
    );
    await Promise.all(
      bookEntries.map(async (req) => {
        try {
          const res = await fetch(req, { credentials: 'same-origin' });
          if (res.ok) await cache.put(req, res.clone());
        } catch {
          /* swallow — next online visit retries */
        }
      }),
    );
  } catch {
    /* cache layer not available */
  }
}

interface BgSyncEvent extends ExtendableEvent {
  tag: string;
}

self.addEventListener('sync', (event) => {
  const syncEvent = event as BgSyncEvent;
  if (syncEvent.tag === 'read-manifest-sync') {
    syncEvent.waitUntil(revalidateBookApiCache());
  }
});

serwist.addEventListeners();
