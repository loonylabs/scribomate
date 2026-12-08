'use client';

/**
 * useOfflineAutoReplace — silent in-place audio refresh for downloaded
 * books whose audio has been re-vertonized since the last download.
 *
 * Mount this once in the Player. It watches the active book's tracks for
 * content drift (= contentHash in the live data differs from the
 * manifest's stored hash) and re-downloads exactly the affected
 * section. No UI, no toast — the user opted-in by downloading.
 *
 * Concurrency: replaces are sequential, one section at a time, to avoid
 * piling up parallel GDrive fetches and to keep storage-quota changes
 * tractable.
 */

import { useEffect, useRef } from 'react';
import { useGDriveToken } from '@/lib/hooks/useGDriveToken';
import { replaceSectionAudio } from '@/lib/storage/offlineDownload.service';
import {
  useOfflineBookStatus,
  emitOfflineStatusChanged,
} from './useOfflineBookStatus';
import type { ResolvedTrack } from '@/lib/hooks/listen/useResolvedTracks';

export interface UseOfflineAutoReplaceOptions {
  bookId: string | null;
  tracks: ResolvedTrack[];
}

export function useOfflineAutoReplace({ bookId, tracks }: UseOfflineAutoReplaceOptions): void {
  const { token } = useGDriveToken();
  const { manifest } = useOfflineBookStatus(bookId);
  const inFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!bookId || !token || !manifest) return;

    const drifted = tracks.filter((t) => {
      if (!t.hasAudio || !t.contentHash || !t.mediaRef) return false;
      const oldHash = manifest.audioContentHashes[t.id];
      if (!oldHash) return false;
      if (oldHash === t.contentHash) return false;
      if (inFlightRef.current.has(t.id)) return false;
      return true;
    });

    if (drifted.length === 0) return;

    let cancelled = false;

    (async () => {
      for (const t of drifted) {
        if (cancelled) return;
        if (!t.mediaRef || !t.contentHash) continue;
        inFlightRef.current.add(t.id);
        try {
          const result = await replaceSectionAudio({
            bookId,
            sectionId: t.id,
            mediaRef: t.mediaRef,
            contentHash: t.contentHash,
            token,
          });
          if (result.success) {
            emitOfflineStatusChanged(bookId);
          }
        } finally {
          inFlightRef.current.delete(t.id);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bookId, token, manifest, tracks]);
}
