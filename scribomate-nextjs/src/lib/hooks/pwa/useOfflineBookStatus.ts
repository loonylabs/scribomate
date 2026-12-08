'use client';

/**
 * useOfflineBookStatus — reads the offline-book manifest store and
 * exposes a reactive `{ isDownloaded, manifest, refresh }` state for a
 * single bookId.
 *
 * Listens to a custom `scribomate:offline-status-changed` window event so
 * any time downloadBook / removeBook fires, all subscribed hooks re-read.
 */

import { useCallback, useEffect, useState } from 'react';
import { getManifest, type BookManifest } from '@/lib/storage/offlineBookManifest.service';

const STATUS_CHANGED_EVENT = 'scribomate:offline-status-changed';

export function emitOfflineStatusChanged(bookId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STATUS_CHANGED_EVENT, { detail: { bookId } }));
}

export interface UseOfflineBookStatusResult {
  isDownloaded: boolean;
  manifest: BookManifest | null;
  refresh: () => void;
}

export function useOfflineBookStatus(bookId: string | null): UseOfflineBookStatusResult {
  const [manifest, setManifest] = useState<BookManifest | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!bookId) {
      setManifest(null);
      return;
    }
    let cancelled = false;
    getManifest(bookId)
      .then((m) => {
        if (!cancelled) setManifest(m);
      })
      .catch(() => {
        if (!cancelled) setManifest(null);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, reloadKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (e: Event) => {
      const ce = e as CustomEvent<{ bookId: string }>;
      if (ce.detail?.bookId === bookId || !ce.detail?.bookId) {
        refresh();
      }
    };
    window.addEventListener(STATUS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(STATUS_CHANGED_EVENT, handler);
  }, [bookId, refresh]);

  return { isDownloaded: manifest !== null, manifest, refresh };
}
