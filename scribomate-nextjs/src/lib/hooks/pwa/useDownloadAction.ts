'use client';

/**
 * useDownloadAction — local state machine for the DownloadButton's 4-state
 * UI (idle / downloading / done / failed). Wraps offlineDownload.service.
 *
 * Inputs:
 *   - bookId
 *   - getDownloadInput(): function that returns the freshly-computed list
 *     of sections to download (called when user clicks Download — captures
 *     latest sectionAudio state).
 *
 * The hook auto-syncs `state` from the manifest store via
 * useOfflineBookStatus, so a page reload after a prior download lands on
 * `done` without re-downloading.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useGDriveToken } from '@/lib/hooks/useGDriveToken';
import {
  downloadBook,
  removeBook,
  type DownloadInput,
} from '@/lib/storage/offlineDownload.service';
import {
  useOfflineBookStatus,
  emitOfflineStatusChanged,
} from './useOfflineBookStatus';

export type DownloadActionState = 'idle' | 'downloading' | 'done' | 'failed';

export interface UseDownloadActionResult {
  state: DownloadActionState;
  /** When downloading: { current, total } chapter counter. */
  progress: { current: number; total: number };
  /** Last completed download's total bytes. Falls back to manifest.totalBytes. */
  bytesDownloaded: number;
  /** Last error message (for failed state). */
  errorMessage: string | null;
  /** Trigger the download. Async — resolves when complete or aborted. */
  start: () => Promise<void>;
  /** Abort an in-flight download. Cleans up any partial blobs. */
  cancel: () => void;
  /** Remove the downloaded data + manifest. Returns bytes freed. */
  remove: () => Promise<number>;
}

export interface UseDownloadActionOptions {
  bookId: string | null;
  /**
   * Builds the download input lazily — called only when the user clicks
   * start. This lets the page pass the latest section list + content
   * hashes without re-mounting the hook.
   */
  buildInput: () => Omit<DownloadInput, 'token' | 'onProgress' | 'signal'>;
}

export function useDownloadAction(options: UseDownloadActionOptions): UseDownloadActionResult {
  const { bookId, buildInput } = options;
  const { token } = useGDriveToken();
  const { manifest } = useOfflineBookStatus(bookId);

  const [state, setState] = useState<DownloadActionState>('idle');
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [bytesDownloaded, setBytesDownloaded] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Sync state from manifest store: a manifest = a successful prior download.
  useEffect(() => {
    if (state === 'downloading') return; // active download wins
    if (manifest) {
      setState('done');
      setBytesDownloaded(manifest.totalBytes);
    } else if (state === 'done') {
      // Manifest was removed elsewhere → reset.
      setState('idle');
      setBytesDownloaded(0);
    }
  }, [manifest, state]);

  const start = useCallback(async () => {
    if (!bookId || !token) {
      setErrorMessage('Nicht angemeldet');
      setState('failed');
      return;
    }
    const input = buildInput();
    if (input.sections.length === 0) {
      setErrorMessage('Keine vertonten Kapitel verfügbar');
      setState('failed');
      return;
    }
    setState('downloading');
    setProgress({ current: 0, total: input.sections.length });
    setErrorMessage(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await downloadBook({
        ...input,
        token,
        signal: controller.signal,
        onProgress: (current, total) => setProgress({ current, total }),
      });
      if (result.success) {
        setBytesDownloaded(result.bytesDownloaded);
        setState('done');
        emitOfflineStatusChanged(bookId);
      } else {
        const msg = result.error?.message ?? 'Download fehlgeschlagen';
        // Surface to DevTools so users can debug local failures quickly.
        // eslint-disable-next-line no-console
        console.error('[offline-download] failed', {
          bookId,
          sections: input.sections.length,
          error: result.error,
        });
        setErrorMessage(msg);
        setState('failed');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[offline-download] threw', { bookId, error: err });
      setErrorMessage(err instanceof Error ? err.message : String(err));
      setState('failed');
    } finally {
      abortRef.current = null;
    }
  }, [bookId, token, buildInput]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    setState('idle');
    setProgress({ current: 0, total: 0 });
  }, []);

  const remove = useCallback(async (): Promise<number> => {
    if (!bookId) return 0;
    const freed = await removeBook(bookId);
    setState('idle');
    setBytesDownloaded(0);
    setProgress({ current: 0, total: 0 });
    emitOfflineStatusChanged(bookId);
    return freed;
  }, [bookId]);

  return { state, progress, bytesDownloaded, errorMessage, start, cancel, remove };
}
