/**
 * useExportThumbnailCompose Hook
 *
 * Manages the thumbnail compose lifecycle:
 * - Sends client-rendered Canvas blob (base64) to POST /api/exports/thumbnail/compose
 * - Polls GET /api/exports/{jobId} for status updates
 * - Returns ThumbnailData on completion
 *
 * No AI cost — the image is composed client-side; server only uploads + saves.
 *
 * @since Thumbnail Compose Mode v1.0
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import { loadJobThumbnail } from '@/lib/exports/loadActiveThumbnail';
import type { ThumbnailData, ThumbnailTextConfig } from '@/types/series.types';
import type { OverlayPresetId } from '@/lib/config/thumbnail';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

export type ThumbnailComposeStatus = 'idle' | 'pending' | 'processing' | 'completed' | 'error';

export interface ThumbnailComposeParams {
  bookId: string;
  /** Base64-encoded PNG (from Canvas.toBlob → FileReader) */
  imageBase64: string;
  aspectRatio: '16:9' | '1:1' | '9:16' | '3:4';
  presetId?: string;
  overlayPresetId?: OverlayPresetId;
  overlayColor?: string;
  overlayOpacity?: number;
  titleText?: string;
  subtitleText?: string;
  textConfig?: ThumbnailTextConfig;
  sourceImagePath?: string;
  /** AI-generated title suggestions to persist alongside the thumbnail */
  titleSuggestions?: string[];
  /** AI-generated subtitle suggestions to persist alongside the thumbnail */
  subtitleSuggestions?: string[];
}

export interface UseExportThumbnailComposeReturn {
  status: ThumbnailComposeStatus;
  thumbnailData: ThumbnailData | null;
  errorMessage: string | null;
  initiate: (params: ThumbnailComposeParams) => Promise<void>;
  reset: () => void;
}

// ============================================
// HOOK
// ============================================

const POLL_INTERVAL_MS = 2000; // Faster polling — compose jobs are quick

export function useExportThumbnailCompose(): UseExportThumbnailComposeReturn {
  const toast = useToast();

  const [status, setStatus] = useState<ThumbnailComposeStatus>('idle');
  const [jobId, setJobId] = useState<string | null>(null);
  const [thumbnailData, setThumbnailData] = useState<ThumbnailData | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Mount-Guard against late state updates after the consumer unmounts.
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
      if (!res.ok) return;

      const data = await res.json();
      if (!data.success || !data.job) return;

      const job = data.job;

      switch (job.status) {
        case 'COMPLETED': {
          stopPolling();
          setStatus('completed');

          // Source of truth = `book_data.book.thumbnails[]`. Compose hook has
          // no `bookId` constructor param — pull it from the job row instead.
          let thumbnail: ThumbnailData | null = null;
          if (job.bookId && job.mediaRef?.fileId) {
            thumbnail = await loadJobThumbnail(job.bookId, {
              fileId: job.mediaRef.fileId,
              generatedAtFloor: job.startedAt ?? job.createdAt ?? undefined,
            });
          }

          if (!thumbnail) {
            const meta = job.metadata?.thumbnailCompose || {};
            thumbnail = {
              imageUrl: job.mediaRef?.fileId || job.fileUrl,
              prompt: 'Composed from existing image',
              thumbnailConcept: 'User-composed thumbnail',
              aspectRatio: meta.aspect_ratio || '16:9',
              llmModel: 'none',
              ttiModel: 'none',
              generatedAt: job.completedAt || new Date().toISOString(),
              presetId: meta.preset_id,
              titleText: meta.title_text,
              subtitleText: meta.subtitle_text,
              source: 'compose',
              sourceImagePath: meta.source_image_path,
            };
            logger.warn('[useExportThumbnailCompose] DB read failed, using job-metadata fallback', {
              context: 'useExportThumbnailCompose',
              metadata: { jobId: currentJobId, bookId: job.bookId },
            });
          }

          if (mountedRef.current) {
            setThumbnailData(thumbnail);
            if (job.quotaInfo) {
              toast.successWithQuota('Thumbnail created', job.quotaInfo);
            } else {
              toast.success('Thumbnail created');
            }
          }
          break;
        }
        case 'ERROR':
          stopPolling();
          if (mountedRef.current) {
            setStatus('error');
            setErrorMessage(job.errorMessage || 'Thumbnail compose failed');
            toast.error(job.errorMessage || 'Thumbnail compose failed');
          }
          break;
        case 'PROCESSING':
          if (mountedRef.current) setStatus('processing');
          break;
      }
    } catch {
      // Network error — keep polling
    }
  }, [stopPolling, toast]);

  useEffect(() => {
    if (!jobId) return;
    pollStatus(jobId);
    pollRef.current = setInterval(() => pollStatus(jobId), POLL_INTERVAL_MS);
    return () => stopPolling();
  }, [jobId, pollStatus, stopPolling]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  // ── Actions ─────────────────────────────────────────────────────────

  const initiate = useCallback(async (params: ThumbnailComposeParams) => {
    setStatus('pending');
    setThumbnailData(null);
    setErrorMessage(null);

    try {
      const res = await apiFetch('/api/exports/thumbnail/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });

      const data = await res.json();

      if (!res.ok) {
        const rawError = data.error ?? data.message ?? data.details;
        const msg = res.status === 409
          ? 'A thumbnail compose is already in progress'
          : (typeof rawError === 'string' ? rawError : 'Failed to initiate thumbnail compose');
        setStatus('error');
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      setJobId(data.jobId);
    } catch {
      setStatus('error');
      setErrorMessage('Network error');
      toast.error('Failed to start thumbnail compose');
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
