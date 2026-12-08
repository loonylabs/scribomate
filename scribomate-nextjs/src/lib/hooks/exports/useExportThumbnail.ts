/**
 * useExportThumbnail Hook
 *
 * Manages the thumbnail export lifecycle:
 * - Initiates the export via POST /api/exports/thumbnail/initiate
 * - Polls GET /api/exports/{jobId} for status updates
 * - Returns ThumbnailData on completion
 *
 * Unlike useExportStoryVideo, does NOT persist to localStorage because
 * the worker saves thumbnail data to book_data.book.thumbnails[] directly.
 *
 * @since Thumbnail ExportJobOrchestrator Migration v1.0
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import { loadJobThumbnail } from '@/lib/exports/loadActiveThumbnail';
import type { ThumbnailData, ThumbnailTextConfig } from '@/types/series.types';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

export type ThumbnailExportStatus = 'idle' | 'pending' | 'processing' | 'completed' | 'error';

export interface ThumbnailInitiateParams {
  bookId: string;
  aspectRatio: '16:9' | '1:1' | '9:16' | '3:4';
  optimizedPrompt?: string;
  thumbnailReferenceIds?: string[];
  userHint?: string;
  characterReferences?: Array<{ id: string; name: string; description: string; storagePath: string; type?: 'character' | 'moment' }>;
  presetId?: string;
  titleText?: string;
  subtitleText?: string;
  /** Explicit text styling configuration (position, colors, size, background) */
  textConfig?: ThumbnailTextConfig;
  /** TTI model name (e.g., 'imagen-3.0-generate-001'). If omitted, uses server default. */
  ttiModel?: string;
  /** Mood/tone for the thumbnail (e.g. "cheerful", "adventurous") */
  mood?: string;
  /** AI-generated title suggestions to persist */
  titleSuggestions?: string[];
  /** AI-generated subtitle suggestions to persist */
  subtitleSuggestions?: string[];
}

export interface UseExportThumbnailReturn {
  status: ThumbnailExportStatus;
  thumbnailData: ThumbnailData | null;
  errorMessage: string | null;
  initiate: (params: ThumbnailInitiateParams) => Promise<void>;
  reset: () => void;
}

// ============================================
// HOOK
// ============================================

const POLL_INTERVAL_MS = 3000;

export function useExportThumbnail(bookId?: string): UseExportThumbnailReturn {
  const toast = useToast();

  const [status, setStatus] = useState<ThumbnailExportStatus>('idle');
  const [jobId, setJobId] = useState<string | null>(null);
  const [thumbnailData, setThumbnailData] = useState<ThumbnailData | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Mount-Guard: prevents `setState` from running after the component using
  // this hook unmounts (e.g. user closes the modal while a DB-read is still
  // in flight). Only an issue since the COMPLETED-branch went async.
  const mountedRef = useRef(true);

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
      if (!res.ok) return; // transient error — keep polling

      const data = await res.json();
      if (!data.success || !data.job) return;

      const job = data.job;

      switch (job.status) {
        case 'COMPLETED': {
          stopPolling();
          setStatus('completed');

          // Source of truth = `book_data.book.thumbnails[]` (worker writes
          // before `markJobCompleted`, so DB is current when we see this).
          // Falls back to a job-metadata rebuild only when the DB read
          // genuinely fails — ensures the user always sees something.
          let thumbnail: ThumbnailData | null = null;
          if (bookId && job.mediaRef?.fileId) {
            thumbnail = await loadJobThumbnail(bookId, {
              fileId: job.mediaRef.fileId,
              generatedAtFloor: job.startedAt ?? job.createdAt ?? undefined,
            });
          }

          if (!thumbnail) {
            const meta = job.metadata?.thumbnail || {};
            thumbnail = {
              imageUrl: job.mediaRef?.fileId || job.fileUrl,
              prompt: meta.prompt || '',
              thumbnailConcept: meta.thumbnail_concept || '',
              aspectRatio: meta.aspect_ratio || '16:9',
              thumbnailReferenceIds: meta.thumbnail_reference_ids,
              characterReferenceIds: meta.character_reference_ids,
              llmModel: meta.llm_model || 'unknown',
              ttiModel: meta.tti_model || 'unknown',
              generatedAt: job.completedAt || new Date().toISOString(),
              presetId: meta.preset_id,
              titleText: meta.title_text,
              subtitleText: meta.subtitle_text,
            };
            logger.warn('[useExportThumbnail] DB read failed, using job-metadata fallback', {
              context: 'useExportThumbnail',
              metadata: { jobId: currentJobId, bookId },
            });
          }

          if (mountedRef.current) {
            setThumbnailData(thumbnail);
            if (job.quotaInfo) {
              toast.successWithQuota('Thumbnail generated', job.quotaInfo);
            } else {
              toast.success('Thumbnail generated');
            }
          }
          break;
        }
        case 'ERROR':
          stopPolling();
          if (mountedRef.current) {
            setStatus('error');
            setErrorMessage(job.errorMessage || 'Thumbnail generation failed');
            toast.error(job.errorMessage || 'Thumbnail generation failed');
          }
          break;
        case 'PROCESSING':
          if (mountedRef.current) setStatus('processing');
          break;
        // PENDING: no state change, keep polling
      }
    } catch {
      // Network error during polling — keep trying
    }
  }, [stopPolling, toast, bookId]);

  // Start/restart polling whenever jobId changes
  useEffect(() => {
    if (!jobId) return;

    pollStatus(jobId); // immediate first check
    pollRef.current = setInterval(() => pollStatus(jobId), POLL_INTERVAL_MS);

    return () => stopPolling();
  }, [jobId, pollStatus, stopPolling]);

  // Cleanup on unmount: stop poll loop + mark unmounted so async DB-read
  // results are dropped instead of triggering a state update after unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  // ── Actions ─────────────────────────────────────────────────────────

  const initiate = useCallback(async (params: ThumbnailInitiateParams) => {
    setStatus('pending');
    setThumbnailData(null);
    setErrorMessage(null);

    try {
      const res = await apiFetch('/api/exports/thumbnail/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });

      const data = await res.json();

      if (!res.ok) {
        const rawError = data.error ?? data.message ?? data.details;
        const msg = res.status === 409
          ? 'A thumbnail generation is already in progress'
          : (typeof rawError === 'string' ? rawError : 'Failed to initiate thumbnail generation');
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
      toast.error('Failed to start thumbnail generation');
    }
  }, [toast]);

  const reset = useCallback(() => {
    stopPolling();
    setStatus('idle');
    setJobId(null);
    setThumbnailData(null);
    setErrorMessage(null);
  }, [stopPolling]);

  return { status, thumbnailData, errorMessage, initiate, reset };
}
