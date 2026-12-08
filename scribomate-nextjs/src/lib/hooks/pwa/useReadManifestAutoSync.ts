'use client';

/**
 * useReadManifestAutoSync — fires `syncAllReadManifests()` +
 * `healCachesForOfflineBooks()` on App-Focus + Online-Reconnect + initial
 * mount. Mounted once at AppProviders level, not per page.
 *
 * Triggers:
 *   1. Initial mount after isAuthenticated turns true
 *   2. `window` 'online' event (browser-level reconnect)
 *   3. `window` 'focus' event (user came back to the tab)
 *
 * Each trigger is debounced by 30s globally — the per-book 5-min throttle
 * lives in readManifestSync.service itself. This hook's debounce just
 * prevents a focus-storm from spawning multiple sync passes.
 *
 * The cache-heal pass runs in parallel with the read-manifest sync; it
 * iterates every offline-tracked book (audio download-manifest +
 * read-manifest) and re-warms the SW cache entries that look unhealthy
 * (evicted, status != 200, or offline-fallback HTML stuck). Healthy
 * entries cost a single `cache.match()` lookup, no network — keeps the
 * usual reconnect cheap.
 */

import { useEffect, useRef } from 'react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { syncAllReadManifests } from '@/lib/storage/readManifestSync.service';
import { healCachesForOfflineBooks } from '@/lib/storage/apiCache.service';

const TRIGGER_DEBOUNCE_MS = 30_000;

export function useReadManifestAutoSync(): void {
  const { isAuthenticated } = useAuth();
  const lastTriggerAt = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (typeof window === 'undefined') return;

    const tryTrigger = () => {
      const now = Date.now();
      if (inFlightRef.current) return;
      if (now - lastTriggerAt.current < TRIGGER_DEBOUNCE_MS) return;
      lastTriggerAt.current = now;
      inFlightRef.current = true;
      void Promise.allSettled([
        syncAllReadManifests(),
        healCachesForOfflineBooks(),
      ]).finally(() => {
        inFlightRef.current = false;
      });
    };

    // Initial mount — kick once.
    tryTrigger();

    const registerBgSync = () => {
      // Background Sync API (Android Chrome) — survives app-close. Falls back
      // silently on browsers without support (iOS Safari, desktop Firefox).
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
      void navigator.serviceWorker.ready.then((reg) => {
        const syncManager = (reg as unknown as { sync?: { register: (tag: string) => Promise<void> } }).sync;
        if (syncManager && typeof syncManager.register === 'function') {
          void syncManager.register('read-manifest-sync').catch(() => undefined);
        }
      }).catch(() => undefined);
    };

    const onFocus = () => tryTrigger();
    const onOnline = () => {
      tryTrigger();
      registerBgSync();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [isAuthenticated]);
}
