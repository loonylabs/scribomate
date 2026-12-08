/**
 * useExportBookAudio Hook
 *
 * Manages full book audio export state, API calls, Realtime subscription, and error handling.
 * Combines all section audios into a single MP3 with spoken book title and section headers.
 *
 * @since Full Book Audio Feature v1.0
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isGDriveMediaRef, type MediaRef } from '@/lib/storage/mediaRef.types';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Export job status type
 */
export type ExportStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';

/**
 * Header mode (mirrors `BookAudioHeaderMode` in the merge service).
 * Narrowed to a string union so frontend code stays free of server-only imports.
 */
export type BookAudioHeaderMode = 'with-section-headers' | 'title-only';

/**
 * Picker defaults for book audio. Single source of truth for the client side
 * (compact card, sidepanel, detail view all consume these). Server-side has
 * its own constant in `EXPORT_CONFIG.bookAudio.defaultHeaderVoice` because
 * it can't import from a `'use client'` module.
 */
export const BOOK_AUDIO_DEFAULTS = {
  voice: 'Aoede',
  headerMode: 'with-section-headers',
} as const satisfies { voice: string; headerMode: BookAudioHeaderMode };

/**
 * Runtime narrowing for unknown `headerMode` values from the network. The
 * server is the only writer, but `response.json()` is `any`, so a malformed
 * row would otherwise leak through into typed state.
 */
function asHeaderMode(value: unknown): BookAudioHeaderMode | null {
  return value === 'with-section-headers' || value === 'title-only' ? value : null;
}

/**
 * Runtime narrowing for `mediaRef` payloads. Only well-formed GDrive refs
 * (built by `buildMediaRef` server-side) survive — anything else collapses
 * to `null` so consumers don't render a broken player.
 */
function asMediaRef(value: unknown): MediaRef | null {
  return isGDriveMediaRef(value as MediaRef | null | undefined) ? (value as MediaRef) : null;
}

/**
 * Book audio export job interface
 */
export interface BookAudioExportJob {
  id: string;
  bookId: string;
  userId: string;
  status: ExportStatus;
  fileUrl?: string;
  /**
   * Typed media reference for the GDrive blob. Populated by the history
   * endpoint via `buildMediaRef(job, 'book-audio')`; used by
   * `<GDriveAudio mediaRef={...}>` for opt-in in-browser playback.
   * Absent on Realtime payloads (DB row only carries `file_url`) — the UI
   * relies on the post-completion history reload to pick it up.
   */
  mediaRef?: MediaRef | null;
  fileSizeBytes?: number;
  processingDurationMs?: number;
  audioDurationMs?: number;
  audioFormat?: string;
  ttsModel?: string;
  ttsVoice?: string;
  /**
   * Header mode this export was generated with. Read from
   * `metadata.audio.header_mode` via the history endpoint. Absent on
   * legacy jobs created before the mode toggle landed.
   */
  headerMode?: BookAudioHeaderMode | null;
  characterCount?: number;
  errorMessage?: string;
  creditsDeducted?: number;
  costDollars?: number;
  createdAt: string;
  completedAt?: string;
  startedAt?: string;
}

/**
 * Per-book persisted picker defaults from `book_data.bookAudio`.
 * Used to hydrate the UI on mount so the user sees their last choice.
 */
export interface BookAudioConfig {
  voice: string | null;
  headerMode: BookAudioHeaderMode | null;
  narratorVoice?: string | null;
}

/**
 * Availability check result
 */
export interface BookAudioAvailability {
  available: boolean;
  totalSections: number;
  sectionsWithAudio: number;
  missingSections: string[];
}

/**
 * Hook options
 */
export interface UseExportBookAudioOptions {
  /** Callback when job completes (success or error) */
  onJobComplete?: (job: BookAudioExportJob) => void;
  /** Language for headers (any locale code, e.g. 'de', 'en', 'fr') */
  language?: string;
}

/**
 * Existing export from history
 */
export interface ExistingBookAudio {
  /** Export job details */
  job: BookAudioExportJob;
  /** Book title for display */
  bookTitle: string;
}

/**
 * Options passed to `exportBookAudio`.
 */
export interface ExportBookAudioOptions {
  /** Optional language override (defaults to `options.language` from hook init). */
  language?: string;
  /** Voice ID for book-title + section-header TTS (Gemini bare name, e.g. 'Aoede'). */
  voice: string;
  /** Whether per-section headers are spoken between sections. */
  headerMode: BookAudioHeaderMode;
}

/**
 * Hook return type
 */
export interface UseExportBookAudioReturn {
  /** Initiate full book audio export with explicit voice + headerMode picks. */
  exportBookAudio: (opts: ExportBookAudioOptions) => Promise<string>;
  /** Current job status */
  jobStatus: BookAudioExportJob | null;
  /** Loading state */
  isLoading: boolean;
  /** Error message */
  error: string | null;
  /** Clear error */
  clearError: () => void;
  /** Download URL (when completed) */
  downloadUrl: string | null;
  /** Availability status */
  availability: BookAudioAvailability | null;
  /** Check availability */
  checkAvailability: () => Promise<void>;
  /** Is checking availability */
  isCheckingAvailability: boolean;
  /** Existing completed export from history */
  existingExport: ExistingBookAudio | null;
  /** Is loading history */
  isLoadingHistory: boolean;
  /** Reload history after regeneration */
  reloadHistory: () => Promise<void>;
  /**
   * Persisted per-book defaults (from `book_data.bookAudio`).
   * `null` until history loads or when the user has never picked.
   */
  bookAudioConfig: BookAudioConfig | null;
}

/**
 * localStorage key for job persistence
 */
const getStorageKey = (bookId: string) => `book_audio_export_job_${bookId}`;

/**
 * useExportBookAudio Hook
 *
 * @param bookId - UUID of the book
 * @param options - Optional configuration including callbacks
 * @returns Book audio export state and control functions
 */
export function useExportBookAudio(
  bookId: string,
  options?: UseExportBookAudioOptions
): UseExportBookAudioReturn {
  const { onJobComplete, language = 'de' } = options || {};

  const [jobStatus, setJobStatus] = useState<BookAudioExportJob | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availability, setAvailability] = useState<BookAudioAvailability | null>(null);
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);
  const [existingExport, setExistingExport] = useState<ExistingBookAudio | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [bookAudioConfig, setBookAudioConfig] = useState<BookAudioConfig | null>(null);

  const realtimeChannel = useRef<RealtimeChannel | null>(null);
  const pollingInterval = useRef<NodeJS.Timeout | null>(null);
  const isMounted = useRef(true);

  /**
   * Track mounted state
   */
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      // Cleanup subscriptions
      if (realtimeChannel.current) {
        realtimeChannel.current.unsubscribe();
      }
      if (pollingInterval.current) {
        clearInterval(pollingInterval.current);
      }
    };
  }, []);

  /**
   * Check availability (all sections have audio)
   */
  const checkAvailability = useCallback(async () => {
    if (!bookId) return;

    setIsCheckingAvailability(true);

    try {
      // Use section-audio history endpoint to check status
      const response = await apiFetch(`/api/exports/section-audio/history/${bookId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (data.success && data.sections) {
        const sections = data.sections;
        const sectionsWithAudio = sections.filter((s: any) => s.hasAudio);
        const missingSections = sections
          .filter((s: any) => !s.hasAudio)
          .map((s: any) => s.sectionName);

        setAvailability({
          available: missingSections.length === 0 && sections.length > 0,
          totalSections: sections.length,
          sectionsWithAudio: sectionsWithAudio.length,
          missingSections,
        });
      }
    } catch (err) {
      logger.error('Availability check error', { context: 'useExportBookAudio', error: String(err) });
      setAvailability({
        available: false,
        totalSections: 0,
        sectionsWithAudio: 0,
        missingSections: [],
      });
    } finally {
      if (isMounted.current) {
        setIsCheckingAvailability(false);
      }
    }
  }, [bookId]);

  /**
   * Listen for section audio completion events to refresh availability
   */
  useEffect(() => {
    const handleSectionAudioCompleted = (event: CustomEvent) => {
      // Only react to events for the same book
      if (event.detail?.bookId === bookId) {
        // Small delay to ensure DB is updated
        setTimeout(() => {
          checkAvailability();
        }, 500);
      }
    };

    window.addEventListener('section-audio-completed', handleSectionAudioCompleted as EventListener);

    return () => {
      window.removeEventListener('section-audio-completed', handleSectionAudioCompleted as EventListener);
    };
  }, [bookId, checkAvailability]);

  /**
   * Load existing export history
   */
  const loadHistory = useCallback(async () => {
    if (!bookId) return;

    setIsLoadingHistory(true);

    try {
      const response = await apiFetch(`/api/exports/book-audio/history/${bookId}`);

      if (!response.ok) {
        // 404 is expected if no history exists
        if (response.status !== 404) {
          logger.error('History fetch failed', { context: 'useExportBookAudio', metadata: { status: response.status } });
        }
        return;
      }

      const data = await response.json();

      // Always update persisted per-book picker defaults — even if no
      // export exists yet, the user may have already had one in the past
      // that got purged, but the picks survive in book_data.
      if (data.success) {
        setBookAudioConfig(
          data.bookAudio
            ? {
                voice: data.bookAudio.voice ?? null,
                headerMode: asHeaderMode(data.bookAudio.headerMode),
              }
            : null,
        );
      }

      if (data.success && data.lastExport) {
        const job: BookAudioExportJob = {
          id: data.lastExport.id,
          bookId,
          userId: '',
          status: data.lastExport.status,
          fileUrl: data.lastExport.fileUrl,
          mediaRef: asMediaRef(data.lastExport.mediaRef),
          fileSizeBytes: data.lastExport.fileSizeBytes,
          processingDurationMs: data.lastExport.processingDurationMs,
          audioDurationMs: data.lastExport.audioDurationMs,
          audioFormat: data.lastExport.audioFormat,
          ttsModel: data.lastExport.ttsModel,
          ttsVoice: data.lastExport.ttsVoice,
          headerMode: asHeaderMode(data.lastExport.headerMode),
          characterCount: data.lastExport.characterCount,
          creditsDeducted: data.lastExport.creditsDeducted,
          costDollars: data.lastExport.costDollars,
          createdAt: data.lastExport.createdAt,
          startedAt: data.lastExport.startedAt,
          completedAt: data.lastExport.completedAt,
        };

        setExistingExport({
          job,
          bookTitle: data.bookTitle || 'Full Book',
        });
      }
    } catch (err) {
      logger.error('History load error', { context: 'useExportBookAudio', error: String(err) });
    } finally {
      if (isMounted.current) {
        setIsLoadingHistory(false);
      }
    }
  }, [bookId]);

  /**
   * Check availability and load history on mount
   */
  useEffect(() => {
    checkAvailability();
    loadHistory();
  }, [checkAvailability, loadHistory]);

  /**
   * Subscribe to Realtime updates for a job
   */
  const subscribeToJob = useCallback(
    (jobId: string) => {
      // Don't duplicate subscriptions
      if (realtimeChannel.current) {
        realtimeChannel.current.unsubscribe();
      }

      const supabase = createClient();

      const channel = supabase
        .channel(`book_audio_export_job_${jobId}`)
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
            logger.debug('Realtime update', { context: 'useExportBookAudio', metadata: { status: (payload.new as any)?.status } });

            const updatedJob = payload.new as any;

            const newJobStatus: BookAudioExportJob = {
              id: updatedJob.id,
              bookId: updatedJob.book_id,
              userId: updatedJob.user_id,
              status: updatedJob.status,
              fileUrl: updatedJob.file_url,
              fileSizeBytes: updatedJob.file_size_bytes,
              processingDurationMs: updatedJob.processing_duration_ms,
              audioDurationMs: updatedJob.audio_duration_ms,
              audioFormat: updatedJob.audio_format,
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

            setJobStatus(newJobStatus);

            // Handle completion
            if (updatedJob.status === 'COMPLETED' || updatedJob.status === 'ERROR') {
              if (onJobComplete) {
                onJobComplete(newJobStatus);
              }

              // Stop polling if active
              if (pollingInterval.current) {
                clearInterval(pollingInterval.current);
                pollingInterval.current = null;
              }

              // Reload history to update existingExport with fresh signed URL
              if (updatedJob.status === 'COMPLETED') {
                // Small delay to ensure DB is updated
                setTimeout(() => {
                  loadHistory();
                }, 500);
              }
            }

            // Set error if ERROR status
            if (updatedJob.status === 'ERROR' && updatedJob.error_message) {
              setError(updatedJob.error_message);
            }
          }
        )
        .subscribe();

      realtimeChannel.current = channel;

      // Fallback: Start polling if no Realtime events for 10 seconds
      setTimeout(() => {
        startPolling(jobId);
      }, 10000);
    },
    [onJobComplete, loadHistory]
  );

  /**
   * Start polling as fallback for Realtime
   */
  const startPolling = useCallback(
    (jobId: string) => {
      if (pollingInterval.current) return;

      logger.debug('Starting polling fallback', { context: 'useExportBookAudio' });

      const interval = setInterval(async () => {
        try {
          const response = await apiFetch(`/api/exports/${jobId}`);
          if (!response.ok) return;

          const data = await response.json();

          if (data.success && data.job) {
            const job = data.job;
            const newJobStatus: BookAudioExportJob = {
              id: job.id,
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

            setJobStatus(newJobStatus);

            // Stop polling if finished
            if (job.status === 'COMPLETED' || job.status === 'ERROR') {
              if (onJobComplete) {
                onJobComplete(newJobStatus);
              }
              clearInterval(interval);
              pollingInterval.current = null;

              // Reload history to update existingExport with fresh signed URL
              if (job.status === 'COMPLETED') {
                setTimeout(() => {
                  loadHistory();
                }, 500);
              }
            }
          }
        } catch (err) {
          logger.error('Polling error', { context: 'useExportBookAudio', error: String(err) });
        }
      }, 5000);

      pollingInterval.current = interval;
    },
    [onJobComplete, loadHistory]
  );

  /**
   * Initiate full book audio export.
   *
   * Voice + headerMode are required so the API row carries the exact picks
   * that produced the file. The UI compares these against the persisted
   * `bookAudioConfig` to decide whether to highlight the Regenerate CTA.
   */
  const exportBookAudio = useCallback(async (opts: ExportBookAudioOptions): Promise<string> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await apiFetch('/api/exports/book-audio/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bookId,
          language: opts.language ?? language,
          voice: opts.voice,
          headerMode: opts.headerMode,
        }),
      });

      // Handle 404 specifically (route not found)
      if (response.status === 404) {
        throw new Error('API route not found. Please restart the dev server.');
      }

      // Try to parse JSON, but handle parsing errors gracefully
      let data: any;
      try {
        data = await response.json();
      } catch (parseError) {
        throw new Error(`Server error: ${response.status} ${response.statusText}`);
      }

      if (!response.ok) {
        // Handle specific error codes (using standard errors.validation() format)
        if (data.error?.details?.code === 'MISSING_SECTION_AUDIO') {
          const missing = data.error.details.missingSections?.join(', ') || 'Some sections';
          throw new Error(`Missing audio for: ${missing}`);
        }

        if (response.status === 409) {
          // Export already in progress - subscribe to existing job
          if (data.jobId) {
            subscribeToJob(data.jobId);
            return data.jobId;
          }
        }

        // Extract error message from response (standard API format)
        const errorMsg = data.error?.message || data.message || `HTTP ${response.status}`;
        throw new Error(errorMsg);
      }

      if (data.success && data.jobId) {
        // Set initial job status
        const initialStatus: BookAudioExportJob = {
          id: data.jobId,
          bookId,
          userId: '',
          status: 'PENDING',
          createdAt: new Date().toISOString(),
        };

        setJobStatus(initialStatus);

        // Subscribe to updates
        subscribeToJob(data.jobId);

        // Store in localStorage
        const storageKey = getStorageKey(bookId);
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
      // Ensure we extract a proper error message
      let errorMessage = 'Unknown error';
      if (err instanceof Error) {
        errorMessage = err.message;
      } else if (typeof err === 'string') {
        errorMessage = err;
      } else if (err && typeof err === 'object' && 'message' in err) {
        errorMessage = String((err as { message: unknown }).message);
      }
      logger.error('Export error', { context: 'useExportBookAudio', error: errorMessage });

      // Map error messages to user-friendly text
      if (errorMessage.includes('Missing audio')) {
        setError(errorMessage);
      } else if (errorMessage.includes('Unauthorized')) {
        setError('Please log in again.');
      } else if (errorMessage.includes('not found')) {
        setError('Book was deleted.');
      } else if (errorMessage.includes('Network') || errorMessage.includes('fetch')) {
        setError('Network error. Check your connection.');
      } else if (errorMessage.includes('credits')) {
        setError('Insufficient credits for this export.');
      } else {
        setError(errorMessage);
      }

      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [bookId, language, subscribeToJob]);

  /**
   * Clear error state
   */
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  /**
   * Get download URL from job status
   */
  const downloadUrl = jobStatus?.status === 'COMPLETED' ? jobStatus.fileUrl || null : null;

  return {
    exportBookAudio,
    jobStatus,
    isLoading,
    error,
    clearError,
    downloadUrl,
    availability,
    checkAvailability,
    isCheckingAvailability,
    existingExport,
    isLoadingHistory,
    reloadHistory: loadHistory,
    bookAudioConfig,
  };
}
