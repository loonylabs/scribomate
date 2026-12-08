'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useGDriveToken } from '@/lib/hooks/useGDriveToken';
import { fetchGDriveFileAsBlob, GDriveAuthError } from '@/lib/storage/gdriveClient';
import { acquire, release } from '@/lib/storage/blobCache';
import { tryPersistThenFetch } from '@/lib/storage/offlinePersistence.service';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

/**
 * Lifecycle states of the resolution hook.
 *
 * - `idle`     — no ref was passed (null) or ref changed and cleanup ran
 * - `loading`  — token resolving OR blob fetch in progress
 * - `ready`    — blob URL available in `blobUrl`
 * - `needsAuth` — user has no GDrive OAuth token → UI should prompt reconnect
 * - `error`    — fetch failed for a non-auth reason → UI may offer retry
 */
export type MediaState = 'idle' | 'loading' | 'ready' | 'needsAuth' | 'error';

export interface UseGDriveMediaResult {
  blobUrl: string | null;
  state: MediaState;
  error?: Error;
  /** Trigger a fresh fetch attempt (e.g. after transient network failure). */
  retry: () => void;
}

/**
 * Resolve a `MediaRef` to a local blob URL that bypasses the Railway proxy
 * entirely. The blob is fetched directly from the Google Drive API using
 * the user's OAuth token, cached in the shared `blobCache` module, and
 * released on unmount.
 *
 * Consumers should typically use `<GDriveImage>` / `<GDriveAudio>` /
 * `<GDriveVideo>` which wrap this hook with a skeleton/error/banner UI.
 *
 * @param mediaRef — the MediaRef returned by `buildMediaRef(job, exportType)`,
 *                   or `null` while no asset is selected.
 */
export function useGDriveMedia(mediaRef: MediaRef | null): UseGDriveMediaResult {
  const { token, isLoading: tokenLoading } = useGDriveToken();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [state, setState] = useState<MediaState>(mediaRef ? 'loading' : 'idle');
  const [error, setError] = useState<Error | undefined>(undefined);
  const [retryCounter, setRetryCounter] = useState(0);

  // Track whether we've called acquire() for the current ref, so cleanup
  // can release exactly once. Double-invoke under React Strict Mode will
  // run acquire/release in pairs — the cache's ref-counting handles that
  // correctly as long as each acquire is paired with exactly one release.
  const acquiredFileIdRef = useRef<string | null>(null);

  const retry = useCallback(() => {
    setError(undefined);
    setRetryCounter((c) => c + 1);
  }, []);

  useEffect(() => {
    if (!mediaRef) {
      setState('idle');
      setBlobUrl(null);
      return;
    }

    if (tokenLoading) {
      setState('loading');
      return;
    }

    const fileId = mediaRef.fileId;
    let cancelled = false;
    setState('loading');
    setError(undefined);

    // When no GDrive token is available we still try the offline cache
    // first — a downloaded book's audio blob lives in the persistence layer
    // and shouldn't be locked out just because the OAuth token expired. The
    // fetcher only runs on cache-miss; without a token it throws a
    // GDriveAuthError so the .catch below routes us to `needsAuth` exactly
    // like a token rejected mid-fetch.
    const networkFetcher = token
      ? () => fetchGDriveFileAsBlob(fileId, token)
      : () => Promise.reject(new GDriveAuthError('no-token'));

    acquiredFileIdRef.current = fileId;
    // tryPersistThenFetch consults the offline Cache API first (populated
    // by the PWA download flow) — returns the persisted blob immediately
    // when available, otherwise falls back to the live Google Drive fetch.
    // Zero behavior change when nothing is persisted.
    acquire(fileId, () => tryPersistThenFetch(fileId, networkFetcher))
      .then((url) => {
        if (cancelled) return;
        setBlobUrl(url);
        setState('ready');
      })
      .catch((err: unknown) => {
        // acquire() removes its entry on failure, so no release() is needed
        // for this fileId. Mark that we have no held reference.
        acquiredFileIdRef.current = null;
        if (cancelled) return;
        // Route auth-specific failures to `needsAuth` so the consumer UI
        // shows the reconnect banner instead of a generic retry button.
        // This fires when the GDrive token was live when the effect started
        // but got rejected by Google — `fetchGDriveFileAsBlob` can't
        // transparently refresh this case and throws `GDriveAuthError`.
        if (err instanceof GDriveAuthError) {
          setState('needsAuth');
          return;
        }
        setError(err instanceof Error ? err : new Error(String(err)));
        setState('error');
      });

    return () => {
      cancelled = true;
      // Release our reference — balanced with the acquire() above.
      if (acquiredFileIdRef.current === fileId) {
        release(fileId);
        acquiredFileIdRef.current = null;
      }
    };
  }, [mediaRef?.fileId, token, tokenLoading, retryCounter]);

  return { blobUrl, state, error, retry };
}
