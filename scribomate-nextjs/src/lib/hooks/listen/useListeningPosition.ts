'use client';

/**
 * useListeningPosition — per-user audio-player resume position.
 *
 * Backs `/listen/[bookId]`. Loads the saved `{ sectionId, positionSeconds }`
 * on mount and exposes a throttled `persist` writer (~10s trailing, flushed
 * via `navigator.sendBeacon` on unmount so a tab-close doesn't lose the last
 * second of progress).
 *
 * The PUT throttle does NOT send while values are unchanged — calling
 * `persist` with the same `(sectionId, positionSeconds)` as the last sent
 * write is a no-op.
 *
 * Errors are silent: the player is a comfort feature, not a billing surface.
 * Worst case the user resumes at the prior saved position.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

const PERSIST_INTERVAL_MS = 10_000;

export interface ListeningPosition {
  sectionId: string | null;
  positionSeconds: number;
  updatedAt: string;
}

export interface UseListeningPositionResult {
  /** Saved position from the server. `null` until loaded; stays null if no row exists. */
  position: ListeningPosition | null;
  /** True once the initial GET has resolved (success or empty). */
  isLoaded: boolean;
  /**
   * Queue an updated position. Trailing-throttled to 1× per 10s. Repeated
   * calls with unchanged values are dropped. Flush happens automatically
   * on unmount via `navigator.sendBeacon`.
   */
  persist: (sectionId: string | null, positionSeconds: number) => void;
}

interface PendingWrite {
  sectionId: string | null;
  positionSeconds: number;
}

function buildUrl(bookId: string): string {
  return `/api/books/${bookId}/listening-position`;
}

function getOfflineBufferKey(bookId: string): string {
  return `scribomate:listening-position-pending:${bookId}`;
}

/**
 * Attempts to PUT a pending buffered position for the given bookId. If the
 * PUT succeeds (i.e. we're online), removes the buffered entry. Otherwise
 * silently leaves the buffer in place for the next online attempt.
 */
async function flushBufferedPosition(bookId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const raw = localStorage.getItem(getOfflineBufferKey(bookId));
  if (!raw) return;
  let payload: PendingWrite;
  try {
    payload = JSON.parse(raw) as PendingWrite;
  } catch {
    localStorage.removeItem(getOfflineBufferKey(bookId));
    return;
  }
  try {
    const res = await fetch(buildUrl(bookId), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      localStorage.removeItem(getOfflineBufferKey(bookId));
    }
  } catch {
    /* still offline, leave for next attempt */
  }
}

function valuesEqual(a: PendingWrite | null, b: PendingWrite | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.sectionId === b.sectionId && a.positionSeconds === b.positionSeconds;
}

export function useListeningPosition(bookId: string | null): UseListeningPositionResult {
  const [position, setPosition] = useState<ListeningPosition | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  // Mutable refs avoid rerenders on every throttle tick.
  const pendingRef = useRef<PendingWrite | null>(null);
  const lastSentRef = useRef<PendingWrite | null>(null);
  const lastSentAtRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Initial fetch on mount / bookId change.
  useEffect(() => {
    if (!bookId) {
      setPosition(null);
      setIsLoaded(true);
      return;
    }

    let cancelled = false;
    setIsLoaded(false);

    // PWA: try to flush a previously-buffered offline position to the
    // server BEFORE we GET, so the GET returns the latest state.
    void flushBufferedPosition(bookId).then(() => {
      if (cancelled) return;
    });

    fetch(buildUrl(bookId), { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        const next = (json?.data?.position ?? null) as ListeningPosition | null;
        setPosition(next);
        if (next) {
          lastSentRef.current = {
            sectionId: next.sectionId,
            positionSeconds: next.positionSeconds,
          };
        }
        setIsLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setIsLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId]);

  const sendNow = useCallback(
    (payload: PendingWrite) => {
      if (!bookId) return;
      lastSentRef.current = payload;
      lastSentAtRef.current = Date.now();
      pendingRef.current = null;
      // Fire-and-forget; on network failure store in localStorage so we
      // can flush on reconnect. PWA offline-listening relies on this:
      // user pauses 20min into chapter 3 offline → on next online
      // open, server has the correct resume position.
      fetch(buildUrl(bookId), {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {
        try {
          localStorage.setItem(getOfflineBufferKey(bookId), JSON.stringify(payload));
        } catch {
          /* localStorage full or unavailable — silent */
        }
      });
    },
    [bookId],
  );

  const scheduleFlush = useCallback(() => {
    if (timerRef.current) return;
    const now = Date.now();
    const elapsed = now - lastSentAtRef.current;
    const delay = Math.max(0, PERSIST_INTERVAL_MS - elapsed);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const pending = pendingRef.current;
      if (!pending) return;
      if (valuesEqual(pending, lastSentRef.current)) {
        pendingRef.current = null;
        return;
      }
      sendNow(pending);
    }, delay);
  }, [sendNow]);

  const persist = useCallback(
    (sectionId: string | null, positionSeconds: number) => {
      const next: PendingWrite = {
        sectionId,
        positionSeconds: Math.max(0, Math.floor(positionSeconds)),
      };
      if (valuesEqual(next, lastSentRef.current)) {
        pendingRef.current = null;
        return;
      }
      pendingRef.current = next;
      scheduleFlush();
    },
    [scheduleFlush],
  );

  // PWA: when the browser reports we're back online, flush any buffered
  // position. Subscribes for the lifetime of the component.
  useEffect(() => {
    if (!bookId || typeof window === 'undefined') return;
    const handler = () => {
      void flushBufferedPosition(bookId);
    };
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, [bookId]);

  // Flush on unmount via sendBeacon — survives tab-close.
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const pending = pendingRef.current;
      if (!pending || !bookId) return;
      if (valuesEqual(pending, lastSentRef.current)) return;
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([JSON.stringify(pending)], { type: 'application/json' });
        navigator.sendBeacon(buildUrl(bookId), blob);
      } else {
        // Fallback: best-effort fetch with keepalive. May still be cut off
        // mid-flight on real tab-close, but covers SSR-render / older clients.
        fetch(buildUrl(bookId), {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pending),
          keepalive: true,
        }).catch(() => {
          /* silent */
        });
      }
    };
  }, [bookId]);

  return { position, isLoaded, persist };
}
