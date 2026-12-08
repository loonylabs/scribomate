'use client';

/**
 * useOnlineStatus — single source of truth for "is the user actually
 * online?". Hybrid detection:
 *
 *   1. `navigator.onLine` — fast initial signal, fires on/off events.
 *   2. `noteFetchFailure()` — callers report fetch TypeErrors so we flip
 *      to offline even when the WiFi is "connected" but the router has
 *      no internet uplink (frequent in cafes, hotels, trains).
 *
 * State flips are debounced by 10 seconds to avoid flicker on bouncy
 * connections (trains, weak WiFi).
 *
 * Consumers in the UI subscribe via `useOnlineStatus()` and gate buttons
 * with `disabled={!isOnline}`. The OfflineBanner reads this same hook.
 */

import { useEffect, useState } from 'react';

type Listener = (isOnline: boolean) => void;

// Debounce for "WiFi flap" — short flashes don't flip UI. Real offline
// (sustained fetch failures) flips after this delay.
const STABILIZE_MS = 3_000;

interface OnlineStatusStore {
  isOnline: boolean;
  listeners: Set<Listener>;
  stabilizeTimer: ReturnType<typeof setTimeout> | null;
}

const store: OnlineStatusStore =
  typeof window === 'undefined'
    ? { isOnline: true, listeners: new Set(), stabilizeTimer: null }
    : ((globalThis as { __scribomateOnlineStore?: OnlineStatusStore }).__scribomateOnlineStore ??=
        {
          isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
          listeners: new Set(),
          stabilizeTimer: null,
        });

function setOnline(next: boolean, immediate = false) {
  if (store.isOnline === next) {
    if (store.stabilizeTimer) {
      clearTimeout(store.stabilizeTimer);
      store.stabilizeTimer = null;
    }
    return;
  }

  if (immediate) {
    if (store.stabilizeTimer) {
      clearTimeout(store.stabilizeTimer);
      store.stabilizeTimer = null;
    }
    store.isOnline = next;
    store.listeners.forEach((l) => l(next));
    return;
  }

  if (store.stabilizeTimer) clearTimeout(store.stabilizeTimer);
  store.stabilizeTimer = setTimeout(() => {
    store.stabilizeTimer = null;
    store.isOnline = next;
    store.listeners.forEach((l) => l(next));
  }, STABILIZE_MS);
}

/**
 * Call this from any catch-clause that catches a fetch TypeError. Flips
 * the store to offline (debounced) — regardless of what navigator.onLine
 * claims. On Android with WiFi-connected-no-internet, navigator.onLine
 * reports `true` even when fetches uniformly fail; we trust the actual
 * fetch outcome, not the browser flag.
 *
 * The store flips back automatically when (a) a window 'online' event
 * fires, or (b) noteFetchSuccess() is called from a successful fetch.
 */
export function noteFetchFailure(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    // Browser also says offline — flip immediately, no debounce.
    setOnline(false, true);
    return;
  }
  setOnline(false);
}

/** Call from a successful fetch to confirm we are online. */
export function noteFetchSuccess(): void {
  setOnline(true);
}

/**
 * Read the live online state without React re-render semantics. Useful in
 * imperative paths (event handlers, async navigation flows) where the
 * useOnlineStatus closure may have captured a stale value.
 */
export function getOnlineStatusSync(): boolean {
  return store.isOnline;
}

if (typeof window !== 'undefined') {
  // Top-level: install one set of listeners. Idempotent if module is HMR-reloaded
  // — we check for an existing marker on globalThis.
  const marker = '__scribomateOnlineStatusInstalled';
  const g = globalThis as Record<string, unknown>;
  if (!g[marker]) {
    g[marker] = true;
    window.addEventListener('online', () => setOnline(true, true));
    window.addEventListener('offline', () => setOnline(false, true));
  }
}

export interface UseOnlineStatusResult {
  isOnline: boolean;
}

export function useOnlineStatus(): UseOnlineStatusResult {
  const [isOnline, setLocal] = useState<boolean>(store.isOnline);

  useEffect(() => {
    const listener: Listener = (next) => setLocal(next);
    store.listeners.add(listener);
    // Sync in case the store changed between SSR-mount and effect-run.
    setLocal(store.isOnline);
    return () => {
      store.listeners.delete(listener);
    };
  }, []);

  return { isOnline };
}
