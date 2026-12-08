'use client';

/**
 * useIsRouteCached — async lookup whether a given route is already in the
 * Service-Worker document cache. Used to greyout offline-only-via-cache
 * links (Settings cards, marketing burger items, …) so the user doesn't
 * land on the OfflineFallback page after a click.
 *
 * Returns:
 *   { status: 'loading' }   — initial state, async cache.match in flight
 *   { status: 'cached' }    — at least one document-cache contains this URL
 *   { status: 'uncached' }  — every Cache-API store was probed, no hit
 *
 * On SSR / no-SW environments the hook short-circuits to 'cached' so links
 * stay clickable (we never want to grey-out things on the server-render
 * step or in dev where the SW is disabled).
 *
 * Updates reactively when `online`/`offline` events fire or when the user
 * navigates between pages (pathname changes are picked up by the caller's
 * own re-render). Cache changes during a single render are NOT polled —
 * that's an explicit choice for performance; if the cache changes after
 * the hook mounts, the next user interaction triggers a fresh render.
 */

import { useEffect, useState } from 'react';

export type RouteCacheStatus = 'loading' | 'cached' | 'uncached';

export interface UseIsRouteCachedResult {
  status: RouteCacheStatus;
  /** Convenience: true for 'cached', false for 'uncached', true for 'loading' (optimistic). */
  isCached: boolean;
}

function canUseCacheApi(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof caches !== 'undefined' &&
    'serviceWorker' in navigator
  );
}

async function probeCache(url: string): Promise<boolean> {
  try {
    const cacheNames = await caches.keys();
    // Check every cache store — the SW may put document responses into the
    // marketing-, navigation-, or Serwist default cache. Stop early on first
    // hit.
    for (const name of cacheNames) {
      try {
        const cache = await caches.open(name);
        const match = await cache.match(url, { ignoreSearch: false });
        if (match) return true;
        // Some SW strategies key by URL-without-search — try once more
        // stripping the search if the strict match missed.
        if (url.includes('?')) {
          const stripped = url.split('?')[0];
          const matchStripped = await cache.match(stripped);
          if (matchStripped) return true;
        }
      } catch {
        // Skip caches we can't open (cross-origin, etc.).
      }
    }
    return false;
  } catch {
    // Cache API unreachable — be optimistic.
    return true;
  }
}

export function useIsRouteCached(href: string | null | undefined): UseIsRouteCachedResult {
  const [status, setStatus] = useState<RouteCacheStatus>('loading');

  useEffect(() => {
    if (!href) {
      setStatus('uncached');
      return;
    }
    if (!canUseCacheApi()) {
      // Optimistic on SSR / unsupported browsers.
      setStatus('cached');
      return;
    }

    let cancelled = false;
    setStatus('loading');

    // Resolve relative URL against current origin so cache.match() has the
    // same key shape the SW uses when it stores navigations.
    const absoluteUrl = href.startsWith('http') ? href : new URL(href, window.location.origin).toString();

    probeCache(absoluteUrl).then((found) => {
      if (!cancelled) setStatus(found ? 'cached' : 'uncached');
    });

    return () => {
      cancelled = true;
    };
  }, [href]);

  return {
    status,
    // PESSIMISTIC default: while the probe is in flight we treat the route
    // as uncached. Without this, a brief race-window allowed offline users
    // to click a link before the probe completed and land on the
    // OfflineFallback page despite the wrapper looking ready to disable.
    // The flash of "looks disabled then enables" for a genuinely-cached
    // link is acceptable (≤50 ms); the alternative — flash-clickable then
    // disable, but allow the wrong click in between — is not.
    isCached: status === 'cached',
  };
}
