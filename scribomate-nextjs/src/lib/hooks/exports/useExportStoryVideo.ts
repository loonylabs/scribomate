/**
 * useExportStoryVideo Hook
 *
 * Manages the story video export lifecycle:
 * - Initiates the export via POST /api/exports/story-video/initiate
 * - Polls GET /api/exports/{jobId} for status updates
 * - Exposes download URL on completion
 *
 * Polling stops on COMPLETED or ERROR. The hook cleans up its interval on unmount.
 *
 * @since Story Video Export v1.0
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useToast } from '@/lib/hooks/useToast';
import type { StoryScene, SceneSFX, SceneMusic, SceneOverlay, SceneTextOverlay, SectionAudioTrack, WatermarkConfig, KaraokeConfig } from '@/remotion/types';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

export type StoryVideoExportStatus = 'idle' | 'pending' | 'processing' | 'completed' | 'error';

export interface StartExportInput {
  bookId: string;
  scenes: StoryScene[];
  format: '16:9' | '9:16';
  totalDurationFrames: number;
  sfxTracks?: SceneSFX[];
  musicTracks?: SceneMusic[];
  overlayTracks?: SceneOverlay[];
  textOverlayTracks?: SceneTextOverlay[];
  sectionAudioTracks?: SectionAudioTrack[];
  watermark?: WatermarkConfig;
  karaokeConfig?: KaraokeConfig;
  /** Export language (locale code). Omitted = native language. @since TR04 */
  language?: string;
}

export interface UseExportStoryVideoReturn {
  status: StoryVideoExportStatus;
  downloadUrl: string | null;
  errorMessage: string | null;
  fileSizeBytes: number | null;
  startExport: (input: StartExportInput) => Promise<void>;
  reset: () => void;
}

// ============================================
// PERSISTENCE (localStorage)
// ============================================

interface PersistedExportState {
  jobId: string;
  status: StoryVideoExportStatus;
  downloadUrl: string | null;
  fileSizeBytes: number | null;
  timestamp: number;
}

const STORAGE_KEY_PREFIX = 'story-video-export:';
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

function getStorageKey(bookId: string, locale?: string): string {
  return locale
    ? `${STORAGE_KEY_PREFIX}${bookId}:${locale}`
    : `${STORAGE_KEY_PREFIX}${bookId}`;
}

function loadPersistedState(bookId: string, locale?: string): PersistedExportState | null {
  if (typeof window === 'undefined') return null;

  try {
    const stored = localStorage.getItem(getStorageKey(bookId, locale));
    if (!stored) return null;

    const parsed = JSON.parse(stored) as PersistedExportState;

    // Expire old states (signed URLs expire after 24h anyway)
    if (Date.now() - parsed.timestamp > MAX_AGE_MS) {
      localStorage.removeItem(getStorageKey(bookId, locale));
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function savePersistedState(bookId: string, locale: string | undefined, state: Omit<PersistedExportState, 'timestamp'>): void {
  if (typeof window === 'undefined') return;

  try {
    const toSave: PersistedExportState = {
      ...state,
      timestamp: Date.now(),
    };
    localStorage.setItem(getStorageKey(bookId, locale), JSON.stringify(toSave));
  } catch {
    // Ignore localStorage errors
  }
}

function clearPersistedState(bookId: string, locale?: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getStorageKey(bookId, locale));
  } catch {
    // Ignore
  }
}

// ============================================
// HOOK
// ============================================

const POLL_INTERVAL_MS = 3000;

export function useExportStoryVideo(bookId?: string, locale?: string): UseExportStoryVideoReturn {
  const toast = useToast();

  const [status, setStatus] = useState<StoryVideoExportStatus>('idle');
  const [jobId, setJobId] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;

  // ── Restore from localStorage, then API fallback on mount ────────────

  useEffect(() => {
    if (!bookId) return;

    // Stop any in-flight polling from the previous locale
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }

    const persisted = loadPersistedState(bookId, locale);
    if (persisted && persisted.status === 'completed' && persisted.downloadUrl) {
      setStatus('completed');
      // Do NOT set jobId — that would trigger the polling effect and fire
      // the success toast again every time the user switches back to this locale.
      // A completed job needs no polling; the download URL is already known.
      setDownloadUrl(persisted.downloadUrl);
      setFileSizeBytes(persisted.fileSizeBytes);
      return;
    }

    // No localStorage state — query the API for a completed job.
    // Covers the case where the page was closed/reloaded during a long render
    // before polling had a chance to persist the completed state.
    const url = locale
      ? `/api/exports/story-video/latest/${bookId}?language=${encodeURIComponent(locale)}`
      : `/api/exports/story-video/latest/${bookId}`;

    fetch(url)
      .then((r) => r.json())
      .then((data) => {
        if (data?.jobId && data?.downloadUrl) {
          setStatus('completed');
          setDownloadUrl(data.downloadUrl);
          setFileSizeBytes(data.fileSizeBytes ?? null);
          savePersistedState(bookId, locale, {
            jobId: data.jobId,
            status: 'completed',
            downloadUrl: data.downloadUrl,
            fileSizeBytes: data.fileSizeBytes ?? null,
          });
        } else {
          setStatus('idle');
          setJobId(null);
          setDownloadUrl(null);
          setErrorMessage(null);
          setFileSizeBytes(null);
        }
      })
      .catch(() => {
        // Network error — fall back to idle, user can retry
        setStatus('idle');
        setJobId(null);
        setDownloadUrl(null);
        setErrorMessage(null);
        setFileSizeBytes(null);
      });
  }, [bookId, locale]);

  // ── Polling ─────────────────────────────────────────────────────────

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(async (currentJobId: string, currentBookId: string) => {
    try {
      const res = await apiFetch(`/api/exports/${currentJobId}`);
      if (!res.ok) return; // transient error — keep polling

      const data = await res.json();
      if (!data.success || !data.job) return;

      const job = data.job;

      switch (job.status) {
        case 'COMPLETED':
          stopPolling();
          setStatus('completed');
          setDownloadUrl(job.fileUrl);
          setFileSizeBytes(job.fileSizeBytes);
          // Persist completed state for reload — use localeRef for current locale
          savePersistedState(currentBookId, localeRef.current, {
            jobId: currentJobId,
            status: 'completed',
            downloadUrl: job.fileUrl,
            fileSizeBytes: job.fileSizeBytes,
          });
          if (job.quotaInfo) {
            toast.successWithQuota('Video export completed', job.quotaInfo);
          } else {
            toast.success('Video export completed');
          }
          break;
        case 'ERROR':
          stopPolling();
          setStatus('error');
          setErrorMessage(job.errorMessage || 'Export failed');
          toast.error(job.errorMessage || 'Video export failed');
          break;
        case 'PROCESSING':
          setStatus('processing');
          break;
        // PENDING: no state change, keep polling
      }
    } catch {
      // Network error during polling — keep trying
    }
  }, [stopPolling, toast]);

  // Start/restart polling whenever jobId changes
  useEffect(() => {
    if (!jobId || !bookId) return;

    pollStatus(jobId, bookId); // immediate first check
    pollRef.current = setInterval(() => pollStatus(jobId, bookId), POLL_INTERVAL_MS);

    return () => stopPolling();
  }, [jobId, bookId, pollStatus, stopPolling]);

  // Cleanup on unmount
  useEffect(() => () => stopPolling(), [stopPolling]);

  // ── Actions ─────────────────────────────────────────────────────────

  const startExport = useCallback(async (input: StartExportInput) => {
    setStatus('pending');
    setDownloadUrl(null);
    setErrorMessage(null);
    setFileSizeBytes(null);

    try {
      const res = await apiFetch('/api/exports/story-video/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });

      const data = await res.json();

      if (!res.ok) {
        // 409 = duplicate job already in progress
        // API may return { error: string } or { code, message } — normalize to string
        const rawError = data.error ?? data.message ?? data.details;
        const msg = res.status === 409
          ? 'An export is already in progress for this book'
          : (typeof rawError === 'string' ? rawError : 'Failed to initiate export');
        setStatus('error');
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      // Kick off polling
      setJobId(data.jobId);
    } catch {
      setStatus('error');
      setErrorMessage('Network error');
      toast.error('Failed to start video export');
    }
  }, [toast]);

  const reset = useCallback(() => {
    stopPolling();
    setStatus('idle');
    setJobId(null);
    setDownloadUrl(null);
    setErrorMessage(null);
    setFileSizeBytes(null);
    // Clear persisted state when user explicitly resets
    if (bookId) {
      clearPersistedState(bookId, localeRef.current);
    }
  }, [stopPolling, bookId]);

  return { status, downloadUrl, errorMessage, fileSizeBytes, startExport, reset };
}
