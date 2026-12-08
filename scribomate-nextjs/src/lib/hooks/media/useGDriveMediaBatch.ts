'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useGDriveToken } from '@/lib/hooks/useGDriveToken';
import { fetchGDriveFileAsBlob, GDriveAuthError } from '@/lib/storage/gdriveClient';
import { acquire, release } from '@/lib/storage/blobCache';
import { tryPersistThenFetch } from '@/lib/storage/offlinePersistence.service';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

export interface UseGDriveMediaBatchResult {
  /** Maps fileId → blob URL. Only successful resolutions are present. */
  urlMap: Map<string, string>;
  /** `true` when every unique ref has resolved (empty list → `false`). */
  allReady: boolean;
  /** Per-fileId fetch errors (non-auth). */
  errors: Map<string, Error>;
  /** `true` when `refs` is non-empty and the user has no GDrive token. */
  anyNeedsAuth: boolean;
  /** Progress indicator for loading-overlays. */
  progress: { loaded: number; total: number };
}

/**
 * Batch variant of `useGDriveMedia` — used by the Remotion Live-Player and
 * other places that need to resolve many assets before rendering can start.
 *
 * Deduplicates by `fileId` via the shared `blobCache`, so multiple consumers
 * (e.g. Timeline Editor + ExportStudio preview) downloading the same file
 * share one blob.
 *
 * The returned `urlMap` only contains successfully-resolved entries. Callers
 * should use `allReady` to gate rendering of the Player.
 */
export function useGDriveMediaBatch(refs: MediaRef[]): UseGDriveMediaBatchResult {
  const { token, isLoading: tokenLoading } = useGDriveToken();

  // Dedup by fileId — each file fetched exactly once per effect-run even if
  // multiple scenes reference it (e.g. the same moment-image in 3 clips).
  const uniqueFileIds = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const ref of refs) {
      if (ref && ref.kind === 'gdrive' && !seen.has(ref.fileId)) {
        seen.add(ref.fileId);
        out.push(ref.fileId);
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refs.map((r) => (r?.kind === 'gdrive' ? r.fileId : '')).join('|')]);

  const [urlMap, setUrlMap] = useState<Map<string, string>>(new Map());
  const [errors, setErrors] = useState<Map<string, Error>>(new Map());
  const [loadedCount, setLoadedCount] = useState(0);
  // Separate signal for "token got rejected mid-fetch" — complements the
  // initial-token-missing signal below. One `GDriveAuthError` anywhere in
  // the batch flips this to `true`; consumers treat it exactly like the
  // initial `anyNeedsAuth` and show the reconnect banner.
  const [authRevoked, setAuthRevoked] = useState(false);

  // Live list of fileIds we have successfully acquired — populated as each
  // `acquire()` resolves, **before** we check `cancelled`. This is the sole
  // release-ledger: cleanup iterates this ref and releases every entry.
  //
  // Why this matters (fix for review finding C2):
  // The previous design only assigned the ledger at the end of `Promise.all`,
  // so fileIds that resolved before an unmount-induced cancel were leaked —
  // the in-flight promise still ran, pushed the fileId into a local array,
  // but that array was never installed on the ref because `cancelled` was
  // already true. With the live ref, every resolved acquire has a
  // corresponding release on cleanup.
  const acquiredIdsRef = useRef<string[]>([]);

  // `anyNeedsAuth` is now driven exclusively by `authRevoked` — set when a
  // batch round ends with at least one fileId that couldn't be resolved
  // from the offline cache AND no token was available (or the token was
  // rejected mid-fetch). The pre-2026-05-28 shortcut "no token + has refs"
  // skipped the cache lookup entirely and produced an endless spinner over
  // downloaded audio when the GDrive token expired.
  const anyNeedsAuth = authRevoked;

  useEffect(() => {
    // Release refs from the previous effect pass
    for (const id of acquiredIdsRef.current) release(id);
    acquiredIdsRef.current = [];

    if (tokenLoading || uniqueFileIds.length === 0) {
      setUrlMap(new Map());
      setErrors(new Map());
      setLoadedCount(0);
      return;
    }

    // Reset the mid-fetch revocation signal at the start of every effect
    // pass. If the batch runs cleanly this round it stays `false`.
    setAuthRevoked(false);

    let cancelled = false;
    setLoadedCount(0);
    // Reset urlMap + errors at the start of each effect pass so stale
    // entries from a previous bookId don't survive. Incremental setState
    // below replaces the old end-of-Promise.all single-write pattern,
    // which delayed re-renders until ALL blobs landed (= the player UI
    // froze on a spinner for the full batch duration).
    setUrlMap(new Map());
    setErrors(new Map());

    // When no token is present we still try the offline cache: downloaded
    // audio blobs live in the persistence layer and must remain playable
    // when the OAuth token expires. The fetcher rejects with a
    // GDriveAuthError on cache-miss so the existing catch routes us to
    // `setAuthRevoked(true)` for those refs that genuinely need a reconnect.
    const runFetcher = token
      ? (fileId: string) => fetchGDriveFileAsBlob(fileId, token)
      : (_fileId: string) => Promise.reject(new GDriveAuthError('no-token'));

    const run = async () => {
      await Promise.all(
        uniqueFileIds.map(async (fileId) => {
          try {
            // PWA: try offline-persisted blob before going to network. No-op
            // when nothing is persisted for this fileId.
            const url = await acquire(fileId, () =>
              tryPersistThenFetch(fileId, () => runFetcher(fileId)),
            );
            // Record the acquire IMMEDIATELY so cleanup can release it even
            // if the promise resolves after an unmount. Do NOT gate this on
            // `!cancelled` — the ledger must reflect physical acquires.
            acquiredIdsRef.current.push(fileId);
            if (!cancelled) {
              // Incremental update — each resolved blob triggers a render,
              // so consumers can show the player as soon as the FIRST file
              // is ready instead of waiting for the whole batch.
              setUrlMap((prev) => {
                const next = new Map(prev);
                next.set(fileId, url);
                return next;
              });
            }
          } catch (err) {
            // acquire() removes its entry on fetch failure, so no release()
            // needed for this fileId — we intentionally do NOT push it into
            // acquiredIdsRef.
            if (!cancelled) {
              if (err instanceof GDriveAuthError) {
                // Global auth state — reconnect flow will be triggered by
                // the consumer via `anyNeedsAuth`. Don't record a per-file
                // error, the token is the real problem.
                setAuthRevoked(true);
              } else {
                setErrors((prev) => {
                  const next = new Map(prev);
                  next.set(fileId, err instanceof Error ? err : new Error(String(err)));
                  return next;
                });
              }
            }
          } finally {
            if (!cancelled) setLoadedCount((n) => n + 1);
          }
        }),
      );
    };

    run();

    // Cleanup: release EVERY acquire recorded so far (both in-flight and
    // completed). If the component unmounts and the run() then resolves a
    // pending acquire, that entry will push into acquiredIdsRef *after* we
    // iterated here — so we guard that case with the second useEffect
    // below which reads `acquiredIdsRef.current` at unmount time.
    return () => {
      cancelled = true;
      for (const id of acquiredIdsRef.current) release(id);
      acquiredIdsRef.current = [];
    };
  }, [uniqueFileIds, token, tokenLoading]);

  // Belt-and-suspenders: on component unmount, drain whatever is still in
  // the ledger (typically empty; non-empty only if a pending acquire
  // resolved after the main cleanup but before unmount tore everything
  // down — vanishingly rare but the cost of covering it is zero).
  useEffect(() => {
    return () => {
      for (const id of acquiredIdsRef.current) release(id);
      acquiredIdsRef.current = [];
    };
  }, []);

  const allReady = uniqueFileIds.length > 0 && urlMap.size === uniqueFileIds.length;

  return {
    urlMap,
    allReady,
    errors,
    anyNeedsAuth,
    progress: { loaded: loadedCount, total: uniqueFileIds.length },
  };
}
