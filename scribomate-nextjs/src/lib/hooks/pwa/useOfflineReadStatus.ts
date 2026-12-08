'use client';

/**
 * useOfflineReadStatus — reads the auto-tracked read-manifest store and
 * exposes a reactive `{ isReadable, manifest, refresh }` state for a
 * single bookId.
 *
 * Sibling to `useOfflineBookStatus` (which tracks explicit audio downloads).
 * The two hooks differ in semantics:
 *   - isDownloaded (audio) → user clicked "Offline verfügbar machen"
 *                            ("make available offline")
 *   - isReadable  (text)   → user opened this book online at least once,
 *                            so /api/books/[id] + sections are in SW cache.
 *
 * Listens to a custom `scribomate:read-status-changed` window event so any
 * time the auto-write or sync service writes a manifest, all subscribed
 * hooks re-read.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  getReadManifest,
  type BookReadManifest,
} from '@/lib/storage/offlineReadManifest.service';

const STATUS_CHANGED_EVENT = 'scribomate:read-status-changed';

export function emitReadStatusChanged(bookId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STATUS_CHANGED_EVENT, { detail: { bookId } }));
}

export interface UseOfflineReadStatusResult {
  isReadable: boolean;
  manifest: BookReadManifest | null;
  refresh: () => void;
}

export function useOfflineReadStatus(bookId: string | null): UseOfflineReadStatusResult {
  const [manifest, setManifest] = useState<BookReadManifest | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!bookId) {
      setManifest(null);
      return;
    }
    let cancelled = false;
    getReadManifest(bookId)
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

  return { isReadable: manifest !== null, manifest, refresh };
}
