/**
 * useExportTeaserVideo Hook
 *
 * Manages the teaser video export lifecycle:
 * - Initiates via POST /api/exports/story-video-teaser/initiate
 * - Polls GET /api/exports/{jobId} for status updates
 * - Exposes download URL on completion
 *
 * Mirrors useExportStoryVideo. Persists state to localStorage (24h TTL)
 * so the download URL survives page reloads.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useToast } from '@/lib/hooks/useToast';
import type { StoryScene, SceneSFX, SceneMusic, SceneOverlay, SceneTextOverlay, SectionAudioTrack, WatermarkConfig, KaraokeConfig } from '@/remotion/types';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

export type TeaserExportStatus = 'idle' | 'pending' | 'processing' | 'completed' | 'error';

export interface StartTeaserExportInput {
  bookId: string;
  scenes: StoryScene[];
  format: '16:9' | '9:16';
  totalDurationFrames: number;
  teaserStartSeconds: number;
  teaserEndSeconds: number;
  fadeInSeconds: number;
  fadeOutSeconds: number;
  sfxTracks?: SceneSFX[];
  musicTracks?: SceneMusic[];
  overlayTracks?: SceneOverlay[];
  textOverlayTracks?: SceneTextOverlay[];
  sectionAudioTracks?: SectionAudioTrack[];
  watermark?: WatermarkConfig;
  karaokeConfig?: KaraokeConfig;
  language?: string;
}

export interface UseExportTeaserVideoReturn {
  status: TeaserExportStatus;
  downloadUrl: string | null;
  errorMessage: string | null;
  fileSizeBytes: number | null;
  startExport: (input: StartTeaserExportInput) => Promise<void>;
  reset: () => void;
}

// ============================================
// PERSISTENCE
// ============================================

interface PersistedTeaserState {
  jobId: string;
  status: TeaserExportStatus;
  downloadUrl: string | null;
  fileSizeBytes: number | null;
  timestamp: number;
}

const STORAGE_KEY_PREFIX = 'story-video-teaser-export:';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function getStorageKey(bookId: string, locale?: string): string {
  return locale
    ? `${STORAGE_KEY_PREFIX}${bookId}:${locale}`
    : `${STORAGE_KEY_PREFIX}${bookId}`;
}

function loadPersistedState(bookId: string, locale?: string): PersistedTeaserState | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(getStorageKey(bookId, locale));
    if (!stored) return null;
    const parsed = JSON.parse(stored) as PersistedTeaserState;
    if (Date.now() - parsed.timestamp > MAX_AGE_MS) {
      localStorage.removeItem(getStorageKey(bookId, locale));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function savePersistedState(bookId: string, locale: string | undefined, state: Omit<PersistedTeaserState, 'timestamp'>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(bookId, locale), JSON.stringify({ ...state, timestamp: Date.now() }));
  } catch { /* ignore */ }
}

function clearPersistedState(bookId: string, locale?: string): void {
  if (typeof window === 'undefined') return;
  try { localStorage.removeItem(getStorageKey(bookId, locale)); } catch { /* ignore */ }
}

// ============================================
// HOOK
// ============================================

const POLL_INTERVAL_MS = 3000;

export function useExportTeaserVideo(bookId?: string, locale?: string): UseExportTeaserVideoReturn {
  const toast = useToast();

  const [status, setStatus] = useState<TeaserExportStatus>('idle');
  const [jobId, setJobId] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;

  // Restore from localStorage on mount
  useEffect(() => {
    if (!bookId) return;
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }

    const persisted = loadPersistedState(bookId, locale);
    if (persisted?.status === 'completed' && persisted.downloadUrl) {
      setStatus('completed');
      setDownloadUrl(persisted.downloadUrl);
      setFileSizeBytes(persisted.fileSizeBytes);
    } else {
      setStatus('idle');
      setJobId(null);
      setDownloadUrl(null);
      setErrorMessage(null);
      setFileSizeBytes(null);
    }
  }, [bookId, locale]);

  // Polling
  const stopPolling = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  const pollStatus = useCallback(async (currentJobId: string, currentBookId: string) => {
    try {
      const res = await apiFetch(`/api/exports/${currentJobId}`);
      if (!res.ok) return;
      const data = await res.json();
      if (!data.success || !data.job) return;
      const job = data.job;

      switch (job.status) {
        case 'COMPLETED':
          stopPolling();
          setStatus('completed');
          setDownloadUrl(job.fileUrl);
          setFileSizeBytes(job.fileSizeBytes);
          savePersistedState(currentBookId, localeRef.current, {
            jobId: currentJobId,
            status: 'completed',
            downloadUrl: job.fileUrl,
            fileSizeBytes: job.fileSizeBytes,
          });
          if (job.quotaInfo) {
            toast.successWithQuota('Teaser export completed', job.quotaInfo);
          } else {
            toast.success('Teaser export completed');
          }
          break;
        case 'ERROR':
          stopPolling();
          setStatus('error');
          setErrorMessage(job.errorMessage || 'Export failed');
          toast.error(job.errorMessage || 'Teaser export failed');
          break;
        case 'PROCESSING':
          setStatus('processing');
          break;
      }
    } catch { /* keep polling on network errors */ }
  }, [stopPolling, toast]);

  useEffect(() => {
    if (!jobId || !bookId) return;
    pollStatus(jobId, bookId);
    pollRef.current = setInterval(() => pollStatus(jobId, bookId), POLL_INTERVAL_MS);
    return () => stopPolling();
  }, [jobId, bookId, pollStatus, stopPolling]);

  useEffect(() => () => stopPolling(), [stopPolling]);

  // Actions
  const startExport = useCallback(async (input: StartTeaserExportInput) => {
    setStatus('pending');
    setDownloadUrl(null);
    setErrorMessage(null);
    setFileSizeBytes(null);

    try {
      const res = await apiFetch('/api/exports/story-video-teaser/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();

      if (!res.ok) {
        const rawError = data.error ?? data.message ?? data.details;
        const msg = res.status === 409
          ? 'A teaser export is already in progress for this book'
          : (typeof rawError === 'string' ? rawError : 'Failed to initiate teaser export');
        setStatus('error');
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }
      setJobId(data.jobId);
    } catch {
      setStatus('error');
      setErrorMessage('Network error');
      toast.error('Failed to start teaser export');
    }
  }, [toast]);

  const reset = useCallback(() => {
    stopPolling();
    setStatus('idle');
    setJobId(null);
    setDownloadUrl(null);
    setErrorMessage(null);
    setFileSizeBytes(null);
    if (bookId) clearPersistedState(bookId, localeRef.current);
  }, [stopPolling, bookId]);

  return { status, downloadUrl, errorMessage, fileSizeBytes, startExport, reset };
}
