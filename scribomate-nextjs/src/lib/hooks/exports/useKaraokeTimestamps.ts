/**
 * useKaraokeTimestamps Hook
 *
 * Manages the karaoke timestamp generation lifecycle:
 * - Initiates extraction via POST /api/exports/karaoke-timestamps/initiate
 * - Polls GET /api/exports/{jobId} for status updates
 * - Derives initial status from Section data (cnt_book_sections.translations[locale].karaokeTimestamps)
 *
 * After KAR02: no localStorage — canonical source is cnt_book_sections.
 * On job completion, router.refresh() reloads section data so initialSections updates.
 *
 * @since Karaoke Subtitles Feature v1.0
 * @modified KAR02 — removed localStorage, added initialSections param
 */

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/lib/hooks/useToast';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

export type KaraokeTimestampStatus = 'idle' | 'pending' | 'processing' | 'completed' | 'error';

export interface SectionTimestampInput {
  sectionId: string;
  audioUrl: string;
  language: 'de' | 'en';
  /** Original section text for forced alignment (display real text, not STT output) */
  sectionText: string;
}

export interface SectionTimestampResult {
  sectionId: string;
  language: string;
  wordTimestamps: Array<{ word: string; start: number; end: number }>;
  audioDurationMs: number;
}

/** Section data used to initialise the hook from cnt_book_sections */
export interface SectionWithTimestamps {
  sectionId: string;
  language: string;
  karaokeTimestamps: Array<{ word: string; start: number; end: number }> | null;
}

export interface UseKaraokeTimestampsReturn {
  status: KaraokeTimestampStatus;
  timestamps: SectionTimestampResult[] | null;
  totalWords: number;
  errorMessage: string | null;
  startGeneration: (bookId: string, sections: SectionTimestampInput[]) => Promise<void>;
  reset: () => void;
}

// ============================================
// HOOK
// ============================================

const POLL_INTERVAL_MS = 3000;

export function useKaraokeTimestamps(
  bookId?: string,
  /** Initial section data from cnt_book_sections — used to derive status without a job */
  initialSections?: SectionWithTimestamps[],
): UseKaraokeTimestampsReturn {
  const toast = useToast();
  const router = useRouter();

  // Derive initial status + timestamps from sections (canonical DB source)
  const derivedTimestamps = useMemo<SectionTimestampResult[] | null>(() => {
    if (!initialSections) return null;
    const withData = initialSections.filter(s => (s.karaokeTimestamps?.length ?? 0) > 0);
    if (withData.length === 0) return null;
    return withData.map(s => ({
      sectionId: s.sectionId,
      language: s.language,
      wordTimestamps: s.karaokeTimestamps!,
      audioDurationMs: 0,
    }));
  }, [initialSections]);

  const derivedStatus = useMemo<KaraokeTimestampStatus>(() => {
    if (!initialSections) return 'idle';
    return derivedTimestamps !== null ? 'completed' : 'idle';
  }, [initialSections, derivedTimestamps]);

  const derivedTotalWords = useMemo(() => {
    return derivedTimestamps?.reduce((sum, s) => sum + s.wordTimestamps.length, 0) ?? 0;
  }, [derivedTimestamps]);

  const [status, setStatus] = useState<KaraokeTimestampStatus>(derivedStatus);
  const [jobId, setJobId] = useState<string | null>(null);
  const [timestamps, setTimestamps] = useState<SectionTimestampResult[] | null>(derivedTimestamps);
  const [totalWords, setTotalWords] = useState(derivedTotalWords);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Sync derived values when initialSections update (e.g. after router.refresh())
  useEffect(() => {
    if (derivedStatus === 'completed' && derivedTimestamps) {
      setStatus('completed');
      setTimestamps(derivedTimestamps);
      setTotalWords(derivedTotalWords);
    }
  }, [derivedStatus, derivedTimestamps, derivedTotalWords]);

  // ── Polling ─────────────────────────────────────────────────────────

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(async (currentJobId: string) => {
    try {
      const res = await apiFetch(`/api/exports/${currentJobId}`);
      if (!res.ok) return;

      const data = await res.json();
      if (!data.success || !data.job) return;

      const job = data.job;

      switch (job.status) {
        case 'COMPLETED': {
          stopPolling();
          setStatus('completed');

          // Stats from metadata (no sections[] blob — timestamps in cnt_book_sections)
          const karaokeData = job.metadata?.karaoke;
          setTotalWords(karaokeData?.totalWords ?? 0);

          // Reload section data so initialSections updates with new karaokeTimestamps
          router.refresh();

          if (job.quotaInfo) {
            toast.successWithQuota('Karaoke timestamps generated', job.quotaInfo);
          } else {
            toast.success('Karaoke timestamps generated');
          }
          break;
        }
        case 'ERROR':
          stopPolling();
          setStatus('error');
          setErrorMessage(job.errorMessage || 'Timestamp extraction failed');
          toast.error(job.errorMessage || 'Karaoke timestamp extraction failed');
          break;
        case 'PROCESSING':
          setStatus('processing');
          break;
      }
    } catch {
      // Network error — keep polling
    }
  }, [stopPolling, router, toast]);

  // Start/restart polling whenever jobId changes
  useEffect(() => {
    if (!jobId || !bookId) return;
    if (status === 'completed' || status === 'error') return;

    pollStatus(jobId);
    pollRef.current = setInterval(() => pollStatus(jobId), POLL_INTERVAL_MS);

    return () => stopPolling();
  }, [jobId, bookId, pollStatus, stopPolling, status]);

  // Cleanup on unmount
  useEffect(() => () => stopPolling(), [stopPolling]);

  // ── Actions ─────────────────────────────────────────────────────────

  const startGeneration = useCallback(async (targetBookId: string, sections: SectionTimestampInput[]) => {
    setStatus('pending');
    setTimestamps(null);
    setTotalWords(0);
    setErrorMessage(null);

    try {
      const res = await apiFetch('/api/exports/karaoke-timestamps/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId: targetBookId, sections }),
      });

      const data = await res.json();

      if (!res.ok) {
        const rawError = data.error ?? data.message ?? data.details;
        const msg = res.status === 409
          ? 'Timestamp extraction already in progress'
          : (typeof rawError === 'string' ? rawError : 'Failed to initiate timestamp extraction');
        setStatus('error');
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      setJobId(data.jobId);
    } catch {
      setStatus('error');
      setErrorMessage('Network error');
      toast.error('Failed to start karaoke timestamp extraction');
    }
  }, [toast]);

  const reset = useCallback(() => {
    stopPolling();
    setStatus('idle');
    setJobId(null);
    setTimestamps(null);
    setTotalWords(0);
    setErrorMessage(null);
  }, [stopPolling]);

  return { status, timestamps, totalWords, errorMessage, startGeneration, reset };
}
