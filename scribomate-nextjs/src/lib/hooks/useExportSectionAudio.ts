/**
 * useExportSectionAudio Hook
 *
 * Manages section audio export state, API calls, Realtime subscription, and error handling.
 * Provides a complete interface for per-section audio export functionality.
 *
 * @since Audio Export Feature v1.0
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { extractAudioMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { InsufficientCreditsError, parseApiErrorBody } from '@/lib/api/parseApiError';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import {
  handleOfflineFetchError,
  isFetchNetworkError,
} from '@/lib/hooks/pwa/handleOfflineFetchError';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Export job status type
 */
export type ExportStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';

/**
 * Audio export job interface
 */
export interface AudioExportJob {
  id: string;
  sectionId: string;
  bookId: string;
  userId: string;
  status: ExportStatus;
  fileUrl?: string;
  fileSizeBytes?: number;
  processingDurationMs?: number;
  audioDurationMs?: number;
  audioFormat?: string;
  ttsModel?: string;
  ttsVoice?: string;
  characterCount?: number;
  errorMessage?: string;
  // Quota info (added in migration 017)
  creditsDeducted?: number;
  costDollars?: number;
  createdAt: string;
  completedAt?: string;
  startedAt?: string;
}

/**
 * TTS configuration for audio export
 */
export interface TTSExportConfig {
  ttsModel?: string;
  ttsVoice?: string;
  language?: 'de' | 'en';
}

/**
 * Hook options
 */
export interface UseExportSectionAudioOptions {
  /** Callback when a job completes (success or error) */
  onJobComplete?: (job: AudioExportJob) => void;
  /** TTS configuration (model, voice, language) */
  ttsConfig?: TTSExportConfig;
}

/**
 * Section audio status (from history endpoint)
 */
export interface SectionAudioStatus {
  sectionId: string;
  sectionName: string;
  hasContent: boolean;
  characterCount: number;
  /** @deprecated No longer used for blocking - chunking handles long content */
  maxCharacters: number;
  /** Indicates that chunking is supported for long content */
  chunkingEnabled?: boolean;
  hasAudio: boolean;
  contentChanged: boolean;
  lastExport: {
    id: string;
    completedAt: string;
    expiresAt: string | null;
    audioDurationMs: number | null;
    audioFormat: string | null;
    fileSizeBytes: number | null;
    ttsVoice: string | null;
    ttsStylePrompt?: string | null;
  } | null;
  /** Direct Google-Drive download URL (zero Railway egress). */
  downloadUrl: string | null;
  /** Typed media reference for `<GDriveAudio mediaRef={...}>`. */
  mediaRef: import('@/lib/storage/mediaRef.types').MediaRef | null;
  activeJob: {
    id: string;
    status: 'PENDING' | 'PROCESSING';
  } | null;
  /**
   * Full `ttsAudio` entry from `cnt_book_sections.translations[locale]`.
   * Drives the AM03 `<MasterButton>` state — it's the only place in the
   * client where we have the mastering version + masteredStoragePath fields
   * available to decide between idle / re-master / processing UI states.
   * `null` when the section has no audio yet.
   *
   * @since AM03 (Audio Mastering UI)
   */
  ttsAudio: import('@/shared/types/translation.types').SectionTranslationTTS | null;
}

/**
 * Hook return type
 */
export interface UseExportSectionAudioReturn {
  exportAudio: (sectionId: string) => Promise<string>;
  getJobStatus: (sectionId: string) => AudioExportJob | null;
  getSectionStatus: (sectionId: string) => SectionAudioStatus | null;
  isLoading: boolean;
  error: string | null;
  clearError: () => void;
  // All sections status
  sections: SectionAudioStatus[];
  isChecking: boolean;
  refreshHistory: () => Promise<void>;
  // Summary
  summary: {
    totalSections: number;
    sectionsWithAudio: number;
    sectionsNeedingUpdate: number;
    sectionsProcessing: number;
  };
}

/**
 * localStorage key factory
 */
const getStorageKey = (bookId: string, sectionId: string) =>
  `audio_export_job_${bookId}_${sectionId}`;

/**
 * useExportSectionAudio Hook
 *
 * @param bookId - UUID of the book
 * @param options - Optional configuration including callbacks
 * @returns Audio export state and control functions for all sections
 */
export function useExportSectionAudio(
  bookId: string,
  options?: UseExportSectionAudioOptions
): UseExportSectionAudioReturn {
  const { onJobComplete, ttsConfig } = options || {};
  const notifyCredits = useInsufficientCreditsToast();

  // Store callback in ref to avoid effect re-runs when callback reference changes
  const onJobCompleteRef = useRef(onJobComplete);
  useEffect(() => {
    onJobCompleteRef.current = onJobComplete;
  }, [onJobComplete]);

  // Job status per section
  const [jobStatuses, setJobStatuses] = useState<Map<string, AudioExportJob>>(new Map());
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sections history state
  const [sections, setSections] = useState<SectionAudioStatus[]>([]);
  const [isChecking, setIsChecking] = useState(true);

  const realtimeChannels = useRef<Map<string, RealtimeChannel>>(new Map());
  const pollingIntervals = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const isMounted = useRef(true);

  /**
   * Track mounted state
   */
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      // Cleanup all subscriptions
      realtimeChannels.current.forEach((channel) => channel.unsubscribe());
      pollingIntervals.current.forEach((interval) => clearInterval(interval));
    };
  }, []);

  /**
   * Check audio export history for all sections
   */
  const checkExportHistory = useCallback(async () => {
    if (isMounted.current) {
      setIsChecking(true);
    }

    try {
      const response = await apiFetch(`/api/exports/section-audio/history/${bookId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (isMounted.current && data.success) {
        setSections(data.sections || []);
        setIsChecking(false);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to check audio history';
      logger.error('History check error', { context: 'useExportSectionAudio', error: errorMessage });

      if (isMounted.current) {
        setSections([]);
        setIsChecking(false);
      }
    }
  }, [bookId]);

  /**
   * Initialize: Check export history on mount
   */
  useEffect(() => {
    checkExportHistory();
  }, [checkExportHistory]);

  /**
   * Subscribe to Realtime updates for a specific job
   */
  const subscribeToJob = useCallback((jobId: string, sectionId: string) => {
    // Don't duplicate subscriptions
    if (realtimeChannels.current.has(jobId)) return;

    const supabase = createClient();

    const channel = supabase
      .channel(`audio_export_job_${jobId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sys_jobs_export',
          filter: `id=eq.${jobId}`,
        },
        (payload) => {
          // TODO(tech-debt): Type realtime payload properly (requires mapping null→undefined, string→ExportStatus)
          logger.debug('Realtime update', { context: 'useExportSectionAudio', metadata: { status: (payload.new as any)?.status } });

          const updatedJob = payload.new as any;

          const newJobStatus: AudioExportJob = {
            id: updatedJob.id,
            sectionId: updatedJob.section_id,
            bookId: updatedJob.book_id,
            userId: updatedJob.user_id,
            status: updatedJob.status,
            fileUrl: updatedJob.file_url,
            fileSizeBytes: updatedJob.file_size_bytes,
            processingDurationMs: updatedJob.processing_duration_ms,
            // audio_duration_ms is stored in metadata.audio, not as a direct column
            audioDurationMs: extractAudioMetadata(updatedJob.metadata)?.audio_duration_ms ?? undefined,
            audioFormat: extractAudioMetadata(updatedJob.metadata)?.format ?? updatedJob.audio_format,
            ttsModel: updatedJob.tts_model,
            ttsVoice: updatedJob.tts_voice,
            characterCount: updatedJob.character_count,
            errorMessage: updatedJob.error_message,
            creditsDeducted: updatedJob.credits_deducted,
            costDollars: updatedJob.cost_dollars,
            createdAt: updatedJob.created_at,
            completedAt: updatedJob.completed_at,
            startedAt: updatedJob.started_at,
          };

          setJobStatuses((prev) => new Map(prev).set(sectionId, newJobStatus));

          // Handle completion - call callback
          if (updatedJob.status === 'COMPLETED' || updatedJob.status === 'ERROR') {
            // Call onJobComplete callback via ref
            if (onJobCompleteRef.current) {
              onJobCompleteRef.current(newJobStatus);
            }
            // Stop polling if active
            const interval = pollingIntervals.current.get(sectionId);
            if (interval) {
              clearInterval(interval);
              pollingIntervals.current.delete(sectionId);
            }

            // Refresh history after a delay
            setTimeout(() => {
              checkExportHistory();
            }, 1000);

            // Dispatch custom event for cross-component communication
            if (updatedJob.status === 'COMPLETED') {
              window.dispatchEvent(new CustomEvent('section-audio-completed', {
                detail: { sectionId, bookId: updatedJob.book_id, jobId: updatedJob.id }
              }));
            }
          }

          // Set error if ERROR status
          if (updatedJob.status === 'ERROR' && updatedJob.error_message) {
            setError(updatedJob.error_message);
          }
        }
      )
      .subscribe();

    realtimeChannels.current.set(jobId, channel);

    // Fallback: Start polling if no Realtime events for 10 seconds
    setTimeout(() => {
      startPolling(jobId, sectionId);
    }, 10000);
    // Note: onJobComplete accessed via ref - no dependency needed
  }, [checkExportHistory]);

  /**
   * Start polling as fallback for Realtime
   */
  const startPolling = useCallback((jobId: string, sectionId: string) => {
    if (pollingIntervals.current.has(sectionId)) return;

    logger.debug('Starting polling fallback for section', { context: 'useExportSectionAudio', metadata: { sectionId } });

    const interval = setInterval(async () => {
      try {
        const response = await apiFetch(`/api/exports/${jobId}`);
        if (!response.ok) return;

        const data = await response.json();

        if (data.success && data.job) {
          const job = data.job;
          const newJobStatus: AudioExportJob = {
            id: job.id,
            sectionId: job.sectionId || sectionId,
            bookId: job.bookId,
            userId: job.userId,
            status: job.status,
            fileUrl: job.fileUrl,
            fileSizeBytes: job.fileSizeBytes,
            processingDurationMs: job.processingDurationMs,
            audioDurationMs: job.audioDurationMs,
            audioFormat: job.audioFormat,
            ttsModel: job.ttsModel,
            ttsVoice: job.ttsVoice,
            characterCount: job.characterCount,
            errorMessage: job.errorMessage,
            creditsDeducted: job.creditsDeducted,
            costDollars: job.costDollars,
            createdAt: job.createdAt,
            completedAt: job.completedAt,
            startedAt: job.startedAt,
          };

          setJobStatuses((prev) => new Map(prev).set(sectionId, newJobStatus));

          // Stop polling if finished
          if (job.status === 'COMPLETED' || job.status === 'ERROR') {
            // Call onJobComplete callback via ref
            if (onJobCompleteRef.current) {
              onJobCompleteRef.current(newJobStatus);
            }
            clearInterval(interval);
            pollingIntervals.current.delete(sectionId);
            checkExportHistory();

            // Dispatch custom event for cross-component communication
            if (job.status === 'COMPLETED') {
              window.dispatchEvent(new CustomEvent('section-audio-completed', {
                detail: { sectionId, bookId: job.bookId, jobId: job.id }
              }));
            }
          }
        }
      } catch (err) {
        logger.error('Polling error', { context: 'useExportSectionAudio', error: String(err) });
      }
    }, 5000);

    pollingIntervals.current.set(sectionId, interval);
    // Note: onJobComplete accessed via ref - no dependency needed
  }, [checkExportHistory]);

  /**
   * Initiate audio export for a section
   */
  const exportAudio = useCallback(
    async (sectionId: string): Promise<string> => {
      // Set pending status IMMEDIATELY to show spinner before API responds
      const pendingStatus: AudioExportJob = {
        id: 'pending',
        sectionId,
        bookId,
        userId: '',
        status: 'PENDING',
        createdAt: new Date().toISOString(),
      };
      setJobStatuses((prev) => new Map(prev).set(sectionId, pendingStatus));

      setIsLoading(true);
      setError(null);

      try {
        let response: Response;
        try {
          response = await apiFetch('/api/exports/section-audio/initiate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              bookId,
              sectionId,
              // Include TTS config if provided
              ...(ttsConfig?.ttsModel && { ttsModel: ttsConfig.ttsModel }),
              ...(ttsConfig?.ttsVoice && { ttsVoice: ttsConfig.ttsVoice }),
              ...(ttsConfig?.language && { language: ttsConfig.language }),
            }),
          });
        } catch (netErr) {
          if (isFetchNetworkError(netErr)) handleOfflineFetchError();
          throw netErr;
        }

        const data = await response.json();

        if (!response.ok) {
          // Handle 409 Conflict (export in progress)
          if (response.status === 409 && data.jobId) {
            logger.debug('Export already in progress', { context: 'useExportSectionAudio', metadata: { jobId: data.jobId } });
            subscribeToJob(data.jobId, sectionId);
            return data.jobId;
          }

          // 402 INSUFFICIENT_CREDITS → central toast + CTA to /credit-packages
          const apiError = parseApiErrorBody(response.status, data);
          if (apiError.kind === 'insufficient-credits') {
            notifyCredits(apiError);
            throw new InsufficientCreditsError(
              apiError.creditsRequired,
              apiError.creditsRemaining
            );
          }

          throw new Error(apiError.message);
        }

        if (data.success && data.jobId) {
          // Set initial job status immediately
          const initialStatus: AudioExportJob = {
            id: data.jobId,
            sectionId,
            bookId,
            userId: '',
            status: 'PENDING',
            createdAt: new Date().toISOString(),
          };

          setJobStatuses((prev) => new Map(prev).set(sectionId, initialStatus));

          // Subscribe to updates
          subscribeToJob(data.jobId, sectionId);

          // Store in localStorage
          const storageKey = getStorageKey(bookId, sectionId);
          localStorage.setItem(
            storageKey,
            JSON.stringify({
              jobId: data.jobId,
              createdAt: new Date().toISOString(),
            })
          );

          return data.jobId;
        }

        throw new Error('Invalid response from server');
      } catch (err) {
        // Remove the pending status on error (run for all error types)
        setJobStatuses((prev) => {
          const next = new Map(prev);
          next.delete(sectionId);
          return next;
        });

        // InsufficientCreditsError is handled by the central toast — don't
        // surface as a banner-error message on top.
        if (err instanceof InsufficientCreditsError) {
          throw err;
        }

        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        logger.error('Export error', { context: 'useExportSectionAudio', error: errorMessage });

        // Map error messages to user-friendly text
        if (errorMessage.includes('no content')) {
          setError('Section has no content to convert.');
        } else if (errorMessage.includes('Unauthorized')) {
          setError('Please log in again.');
        } else if (errorMessage.includes('not found')) {
          setError('Section was deleted.');
        } else if (errorMessage.includes('Network') || errorMessage.includes('fetch')) {
          setError('Network error. Check your connection.');
        } else {
          setError(errorMessage);
        }

        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [bookId, subscribeToJob, ttsConfig, notifyCredits]
  );

  /**
   * Get job status for a specific section
   */
  const getJobStatus = useCallback(
    (sectionId: string): AudioExportJob | null => {
      return jobStatuses.get(sectionId) || null;
    },
    [jobStatuses]
  );

  /**
   * Get section status (from history)
   */
  const getSectionStatus = useCallback(
    (sectionId: string): SectionAudioStatus | null => {
      return sections.find((s) => s.sectionId === sectionId) || null;
    },
    [sections]
  );

  /**
   * Clear error state
   */
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  /**
   * Calculate summary
   */
  const summary = {
    totalSections: sections.length,
    sectionsWithAudio: sections.filter((s) => s.hasAudio).length,
    sectionsNeedingUpdate: sections.filter((s) => s.hasAudio && s.contentChanged).length,
    sectionsProcessing: sections.filter((s) => s.activeJob !== null).length,
  };

  return {
    exportAudio,
    getJobStatus,
    getSectionStatus,
    isLoading,
    error,
    clearError,
    sections,
    isChecking,
    refreshHistory: checkExportHistory,
    summary,
  };
}
