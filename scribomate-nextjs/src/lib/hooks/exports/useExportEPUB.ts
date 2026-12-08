/**
 * useExportEPUB Hook
 *
 * Manages the EPUB export lifecycle:
 * - Initiates export via POST /api/exports/epub/initiate
 * - Polls GET /api/exports/{jobId} for status updates
 * - Exposes download URL on completion
 *
 * Follows useExportStoryVideo pattern (polling + localStorage persistence).
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { useToast } from '@/lib/hooks/useToast';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

export type EPUBExportStatus = 'idle' | 'pending' | 'processing' | 'completed' | 'error';

export interface UseExportEPUBOptions {
  onJobComplete?: (job: {
    status: string;
    creditsDeducted?: number;
    costDollars?: number;
    errorMessage?: string;
  }) => void;
}

export interface UseExportEPUBReturn {
  status: EPUBExportStatus;
  downloadUrl: string | null;
  errorMessage: string | null;
  fileSizeBytes: number | null;
  isExporting: boolean;
  exportEPUB: () => Promise<void>;
  reset: () => void;
}

// ============================================
// PERSISTENCE (localStorage)
// ============================================

interface PersistedState {
  jobId: string;
  status: EPUBExportStatus;
  downloadUrl: string | null;
  fileSizeBytes: number | null;
  timestamp: number;
}

const STORAGE_KEY_PREFIX = 'epub-export:';
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const POLL_INTERVAL_MS = 3000;

function getStorageKey(bookId: string): string {
  return `${STORAGE_KEY_PREFIX}${bookId}`;
}

function loadPersistedState(bookId: string): PersistedState | null {
  if (typeof window === 'undefined') return null;

  try {
    const stored = localStorage.getItem(getStorageKey(bookId));
    if (!stored) return null;

    const parsed = JSON.parse(stored) as PersistedState;

    // Expire old states (signed URLs expire after 24h)
    if (Date.now() - parsed.timestamp > MAX_AGE_MS) {
      localStorage.removeItem(getStorageKey(bookId));
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function savePersistedState(bookId: string, state: Omit<PersistedState, 'timestamp'>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      getStorageKey(bookId),
      JSON.stringify({ ...state, timestamp: Date.now() })
    );
  } catch {
    // localStorage full or unavailable
  }
}

function clearPersistedState(bookId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getStorageKey(bookId));
  } catch {
    // Ignore
  }
}

// ============================================
// HOOK
// ============================================

export function useExportEPUB(
  bookId: string,
  options?: UseExportEPUBOptions
): UseExportEPUBReturn {
  const toast = useToast();
  const [status, setStatus] = useState<EPUBExportStatus>('idle');
  const [jobId, setJobId] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const bookIdRef = useRef(bookId);
  bookIdRef.current = bookId;

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  // Load persisted state on mount
  useEffect(() => {
    const persisted = loadPersistedState(bookId);
    if (persisted) {
      setJobId(persisted.jobId);
      setStatus(persisted.status);
      setDownloadUrl(persisted.downloadUrl);
      setFileSizeBytes(persisted.fileSizeBytes);
    }
  }, [bookId]);

  // Poll for job status
  const pollStatus = useCallback(
    async (currentJobId: string) => {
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
            setDownloadUrl(job.fileUrl || null);
            setFileSizeBytes(job.fileSizeBytes || null);
            savePersistedState(bookIdRef.current, {
              jobId: currentJobId,
              status: 'completed',
              downloadUrl: job.fileUrl || null,
              fileSizeBytes: job.fileSizeBytes || null,
            });
            if (job.quotaInfo) {
              toast.successWithQuota('EPUB export completed', job.quotaInfo);
            } else {
              toast.success('EPUB export completed');
            }
            options?.onJobComplete?.({
              status: 'COMPLETED',
              creditsDeducted: job.creditsDeducted,
              costDollars: job.costDollars,
            });
            break;

          case 'ERROR':
            stopPolling();
            setStatus('error');
            setErrorMessage(job.errorMessage || 'EPUB export failed');
            toast.error(job.errorMessage || 'EPUB export failed');
            options?.onJobComplete?.({
              status: 'ERROR',
              errorMessage: job.errorMessage || 'EPUB export failed',
            });
            break;

          case 'PROCESSING':
            setStatus('processing');
            break;
        }
      } catch {
        // Transient error — keep polling
      }
    },
    [stopPolling, options]
  );

  // Start/restart polling when jobId changes
  useEffect(() => {
    if (!jobId) return;
    if (status === 'completed' || status === 'error' || status === 'idle') return;

    // Immediate first check
    pollStatus(jobId);

    pollRef.current = setInterval(() => {
      pollStatus(jobId);
    }, POLL_INTERVAL_MS);

    return () => stopPolling();
  }, [jobId, status, pollStatus, stopPolling]);

  // Cleanup on unmount
  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  // ── Actions ──────────────────────────────────────────────────────

  const exportEPUB = useCallback(async () => {
    setStatus('pending');
    setDownloadUrl(null);
    setErrorMessage(null);
    setFileSizeBytes(null);

    try {
      const res = await apiFetch('/api/exports/epub/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId }),
      });

      const data = await res.json();

      if (!res.ok) {
        const rawError = data.error ?? data.message ?? data.details;
        const msg =
          res.status === 409
            ? 'An EPUB export is already in progress for this book'
            : typeof rawError === 'string'
              ? rawError
              : 'Failed to initiate EPUB export';
        setStatus('error');
        setErrorMessage(msg);
        return;
      }

      if (data.jobId) {
        setJobId(data.jobId);
        savePersistedState(bookId, {
          jobId: data.jobId,
          status: 'pending',
          downloadUrl: null,
          fileSizeBytes: null,
        });
      }
    } catch {
      setStatus('error');
      setErrorMessage('Network error — failed to start EPUB export');
    }
  }, [bookId]);

  const reset = useCallback(() => {
    stopPolling();
    setStatus('idle');
    setJobId(null);
    setDownloadUrl(null);
    setErrorMessage(null);
    setFileSizeBytes(null);
    clearPersistedState(bookId);
  }, [stopPolling, bookId]);

  return {
    status,
    downloadUrl,
    errorMessage,
    fileSizeBytes,
    isExporting: status === 'pending' || status === 'processing',
    exportEPUB,
    reset,
  };
}
