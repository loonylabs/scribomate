/**
 * useMomentVideos Hook
 *
 * Manages video generation state for moment videos in the Export Studio.
 * Provides actions for generating prompts, initiating video generation,
 * and polling for completion status.
 *
 * @since TTV Integration v1.0
 */

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError, parseApiErrorBody } from '@/lib/api/parseApiError';

import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { getEstimatedTTVCredits } from '@/lib/ttv/ttvQuota';
import type {
  MomentVideoState,
  MomentVideoStatus,
  VeoModel,
  VideoDuration,
  VideoAspectRatio,
  GenerateMomentVideoPromptApiResponse,
  InitiateMomentVideoApiResponse,
  MomentVideoHistoryApiResponse,
} from '@/lib/ttv/types';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Input for generating a video prompt
 */
export interface GeneratePromptInput {
  momentDescription: string;
  visualElements?: string[];
  mood?: string;
  characters: Array<{ name: string; visualDescription: string }>;
  storyTitle?: string;
}

/**
 * Input for generating a video
 */
export interface GenerateVideoInput {
  sectionId: string;
  momentId: string;
  prompt: string;
  model?: VeoModel;
  duration?: VideoDuration;
  aspectRatio?: VideoAspectRatio;
  referenceImagePath?: string;
  generateAudio?: boolean;
}

/**
 * Section progress information
 */
export interface SectionProgress {
  total: number;
  completed: number;
  processing: number;
}

/**
 * Return type for useMomentVideos hook
 */
export interface UseMomentVideosResult {
  /** Map of momentId to video state */
  momentVideos: Record<string, MomentVideoState>;
  /** Whether the hook is loading initial data */
  isLoading: boolean;
  /** Current error if any */
  error: string | null;

  /** Generate optimized video prompt for a moment */
  generatePrompt: (momentId: string, input: GeneratePromptInput) => Promise<string | null>;
  /** Generate video for a moment */
  generateVideo: (input: GenerateVideoInput) => Promise<void>;
  /** Generate all videos for a section */
  generateAllForSection: (
    sectionId: string,
    moments: Array<{ momentId: string; input: GeneratePromptInput; referenceImagePath?: string }>
  ) => Promise<void>;

  /** Get video state for a specific moment */
  getVideoForMoment: (momentId: string) => MomentVideoState | null;
  /** Get progress stats for a section */
  getSectionProgress: (sectionId: string) => SectionProgress;
  /** Refresh video history from API */
  refreshHistory: () => Promise<void>;

  /** Swap to a different video version for a moment */
  swapVideo: (momentId: string, videoData: {
    videoUrl: string;
    storagePath: string;
    durationSeconds?: number;
    prompt?: string;
    generatedAt?: string;
    jobId: string;
  }) => void;

  /** Selected model for video generation */
  selectedModel: VeoModel;
  /** Set selected model */
  setSelectedModel: (model: VeoModel) => void;
  /** Selected duration for video generation */
  selectedDuration: VideoDuration;
  /** Set selected duration */
  setSelectedDuration: (duration: VideoDuration) => void;
  /** Estimated credits for current duration */
  estimatedCredits: number;
}

/**
 * Polling interval for checking job status (10 seconds)
 */
const POLL_INTERVAL_MS = 10000;

/**
 * Maximum polling time before giving up (5 minutes)
 */
const MAX_POLL_TIME_MS = 300000;

/**
 * LocalStorage key prefix for caching generated prompts
 * Prompts are cached so they survive page reloads before video generation
 */
const PROMPT_CACHE_PREFIX = 'ttv-prompt';

/**
 * Get cached prompt from localStorage
 */
function getCachedPrompt(bookId: string, momentId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(`${PROMPT_CACHE_PREFIX}-${bookId}-${momentId}`);
  } catch {
    return null;
  }
}

/**
 * Save prompt to localStorage cache
 */
function setCachedPrompt(bookId: string, momentId: string, prompt: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${PROMPT_CACHE_PREFIX}-${bookId}-${momentId}`, prompt);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Remove prompt from localStorage cache
 */
function removeCachedPrompt(bookId: string, momentId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(`${PROMPT_CACHE_PREFIX}-${bookId}-${momentId}`);
  } catch {
    // Ignore storage errors
  }
}

/**
 * LocalStorage key prefix for selected video overrides (swap)
 */
const VIDEO_SELECTED_PREFIX = 'ttv-selected';

/**
 * Get selected video job ID override from localStorage
 */
function getSelectedVideoJobId(bookId: string, momentId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(`${VIDEO_SELECTED_PREFIX}-${bookId}-${momentId}`);
  } catch {
    return null;
  }
}

/**
 * Save selected video job ID override to localStorage
 */
function setSelectedVideoJobId(bookId: string, momentId: string, jobId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${VIDEO_SELECTED_PREFIX}-${bookId}-${momentId}`, jobId);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Remove selected video override (revert to latest)
 */
function removeSelectedVideoJobId(bookId: string, momentId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(`${VIDEO_SELECTED_PREFIX}-${bookId}-${momentId}`);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Hook options
 */
interface UseMomentVideosOptions {
  /** All moment IDs from illustration data (for loading cached prompts) */
  allMomentIds?: Array<{ momentId: string; sectionId: string }>;
}

/**
 * Hook for managing moment video generation
 */
export function useMomentVideos(
  bookId: string | null,
  options?: UseMomentVideosOptions
): UseMomentVideosResult {
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();
  const { getSelectedModel: getSelectedLLMModel } = useModelSelection();
  const [momentVideos, setMomentVideos] = useState<Record<string, MomentVideoState>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<VeoModel>('veo-3.0-fast-generate-001');
  const [selectedDuration, setSelectedDuration] = useState<VideoDuration>(6);

  // Track active polling jobs
  const pollingJobsRef = useRef<Set<string>>(new Set());

  /**
   * Update state for a specific moment
   */
  const updateMomentState = useCallback((momentId: string, update: Partial<MomentVideoState>) => {
    setMomentVideos((prev) => ({
      ...prev,
      [momentId]: {
        ...prev[momentId],
        ...update,
        momentId,
        sectionId: update.sectionId || prev[momentId]?.sectionId || '',
      } as MomentVideoState,
    }));
  }, []);

  /**
   * Poll for job completion
   */
  const pollJobStatus = useCallback(
    async (jobId: string, momentId: string) => {
      if (!bookId) return;
      if (pollingJobsRef.current.has(jobId)) return; // Already polling

      pollingJobsRef.current.add(jobId);
      const startTime = Date.now();

      const poll = async () => {
        // Check timeout
        if (Date.now() - startTime > MAX_POLL_TIME_MS) {
          pollingJobsRef.current.delete(jobId);
          updateMomentState(momentId, {
            status: 'error',
            error: 'Video generation timed out',
          });
          return;
        }

        try {
          const response = await apiFetch(`/api/exports/moment-video/history/${bookId}`);
          const data: MomentVideoHistoryApiResponse = await response.json();

          if (data.success) {
            const job = data.data.jobs.find((j) => j.jobId === jobId);
            if (job) {
              if (job.status === 'COMPLETED') {
                // Find the section with this moment
                const section = data.data.sections.find((s) =>
                  s.moments.some((m) => m.momentId === momentId)
                );
                const momentStatus = section?.moments.find((m) => m.momentId === momentId);

                updateMomentState(momentId, {
                  status: 'completed',
                  // `videoUrl` is filled by the batch resolver (see useMemo
                  // below) — we only carry the typed reference through state.
                  mediaRef: momentStatus?.mediaRef ?? null,
                  storagePath: momentStatus?.lastExport?.storagePath || undefined,
                  durationSeconds: momentStatus?.lastExport?.durationSeconds || undefined,
                  generatedAt: momentStatus?.lastExport?.completedAt,
                });
                pollingJobsRef.current.delete(jobId);
                // Remove cached prompt - it's now stored in DB with the completed job
                removeCachedPrompt(bookId, momentId);
                toast.success('Video generated successfully');
                return;
              } else if (job.status === 'ERROR') {
                updateMomentState(momentId, {
                  status: 'error',
                  error: job.error || 'Video generation failed',
                });
                pollingJobsRef.current.delete(jobId);
                toast.error(job.error || 'Video generation failed');
                return;
              } else if (job.status === 'PROCESSING') {
                updateMomentState(momentId, { status: 'processing' });
              }
            }
          }

          // Continue polling
          setTimeout(poll, POLL_INTERVAL_MS);
        } catch (err) {
          console.error('[useMomentVideos] Poll error:', err);
          // Continue polling on network errors
          setTimeout(poll, POLL_INTERVAL_MS);
        }
      };

      // Start polling
      setTimeout(poll, POLL_INTERVAL_MS);
    },
    [bookId, updateMomentState, toast]
  );

  /**
   * Generate optimized video prompt
   */
  const generatePrompt = useCallback(
    async (momentId: string, input: GeneratePromptInput): Promise<string | null> => {
      if (!bookId) {
        toast.error('No book selected');
        return null;
      }

      try {
        updateMomentState(momentId, { status: 'generating-prompt' });

        const { data } = await postViaJobPipeline<{ prompt: string }>(
          '/api/exports/moment-video/generate-prompt/initiate',
          {
            bookId,
            ...input,
            model: getSelectedLLMModel('video-generate-moment-prompt'),
          },
          { context: 'useMomentVideos.generatePrompt' },
        );

        if (!data?.prompt) {
          throw new Error('Failed to generate prompt');
        }

        updateMomentState(momentId, {
          status: 'idle',
          prompt: data.prompt,
        });

        // Cache prompt to localStorage for persistence across page reloads
        setCachedPrompt(bookId, momentId, data.prompt);

        return data.prompt;
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          notifyCredits(err);
          updateMomentState(momentId, {
            status: 'error',
            error: 'Insufficient credits',
          });
          return null;
        }
        const errorMessage = err instanceof Error ? err.message : 'Failed to generate prompt';
        updateMomentState(momentId, {
          status: 'error',
          error: errorMessage,
        });
        toast.error(errorMessage);
        return null;
      }
    },
    [bookId, updateMomentState, toast, notifyCredits]
  );

  /**
   * Generate video for a moment
   */
  const generateVideo = useCallback(
    async (input: GenerateVideoInput): Promise<void> => {
      if (!bookId) {
        toast.error('No book selected');
        return;
      }

      try {
        updateMomentState(input.momentId, {
          status: 'pending',
          sectionId: input.sectionId,
          prompt: input.prompt,
        });

        const response = await apiFetch('/api/exports/moment-video/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookId,
            sectionId: input.sectionId,
            momentId: input.momentId,
            prompt: input.prompt,
            model: input.model || selectedModel,
            duration: input.duration || selectedDuration,
            aspectRatio: input.aspectRatio || '16:9',
            referenceImagePath: input.referenceImagePath,
            generateAudio: input.generateAudio ?? false,
          }),
        });

        const data: InitiateMomentVideoApiResponse = await response.json();

        if (!response.ok || !data.success) {
          const apiError = parseApiErrorBody(response.status, data);
          if (apiError.kind === 'insufficient-credits') {
            throw new InsufficientCreditsError(
              apiError.creditsRequired,
              apiError.creditsRemaining
            );
          }
          throw new Error((data as any).error?.message || 'Failed to initiate video generation');
        }

        updateMomentState(input.momentId, {
          status: 'pending',
          jobId: data.jobId,
        });

        // Start polling for completion
        pollJobStatus(data.jobId, input.momentId);
        toast.success('Video generation started');
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          // Central toast with CTA is shown; mark moment as error but don't
          // duplicate the message in a second generic toast.
          notifyCredits(err);
          updateMomentState(input.momentId, {
            status: 'error',
            error: 'Insufficient credits',
          });
          return;
        }
        const errorMessage = err instanceof Error ? err.message : 'Failed to generate video';
        updateMomentState(input.momentId, {
          status: 'error',
          error: errorMessage,
        });
        toast.error(errorMessage);
      }
    },
    [bookId, selectedModel, selectedDuration, updateMomentState, pollJobStatus, toast, notifyCredits]
  );

  /**
   * Generate all videos for a section
   */
  const generateAllForSection = useCallback(
    async (
      sectionId: string,
      moments: Array<{ momentId: string; input: GeneratePromptInput; referenceImagePath?: string }>
    ): Promise<void> => {
      for (const moment of moments) {
        // Generate prompt if not already available
        let prompt: string | undefined = momentVideos[moment.momentId]?.prompt;
        if (!prompt) {
          const generatedPrompt = await generatePrompt(moment.momentId, moment.input);
          if (!generatedPrompt) continue; // Skip if prompt generation failed
          prompt = generatedPrompt;
        }

        // Generate video
        await generateVideo({
          sectionId,
          momentId: moment.momentId,
          prompt,
          referenceImagePath: moment.referenceImagePath,
        });

        // Small delay between requests to avoid rate limiting
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    },
    [momentVideos, generatePrompt, generateVideo]
  );

  /**
   * Get video state for a specific moment
   */
  const getVideoForMoment = useCallback(
    (momentId: string): MomentVideoState | null => {
      return momentVideos[momentId] || null;
    },
    [momentVideos]
  );

  /**
   * Get progress stats for a section
   */
  const getSectionProgress = useCallback(
    (sectionId: string): SectionProgress => {
      const sectionMoments = Object.values(momentVideos).filter((m) => m.sectionId === sectionId);
      return {
        total: sectionMoments.length,
        completed: sectionMoments.filter((m) => m.status === 'completed').length,
        processing: sectionMoments.filter(
          (m) => m.status === 'pending' || m.status === 'processing' || m.status === 'generating-prompt'
        ).length,
      };
    },
    [momentVideos]
  );

  /**
   * Refresh video history from API
   */
  const refreshHistory = useCallback(async () => {
    if (!bookId) return;

    setIsLoading(true);
    setError(null);

    try {
      const response = await apiFetch(`/api/exports/moment-video/history/${bookId}`);
      const data: MomentVideoHistoryApiResponse = await response.json();

      if (!response.ok || !data.success) {
        throw new Error((data as any).error || 'Failed to load video history');
      }

      // Build moment videos state from history
      const newMomentVideos: Record<string, MomentVideoState> = {};

      // Build a lookup of all jobs by jobId for swap resolution
      const jobsById = new Map<string, typeof data.data.jobs[0]>();
      for (const job of data.data.jobs) {
        jobsById.set(job.jobId, job);
      }

      for (const section of data.data.sections) {
        for (const moment of section.moments) {
          const status: MomentVideoStatus = moment.activeJob
            ? moment.activeJob.status === 'PROCESSING'
              ? 'processing'
              : 'pending'
            : moment.hasVideo
              ? 'completed'
              : 'idle';

          // Get prompt from DB (lastExport) or localStorage cache
          const dbPrompt = moment.lastExport?.prompt;
          const cachedPrompt = !dbPrompt ? getCachedPrompt(bookId, moment.momentId) : null;

          // Check for localStorage video override (swap)
          const selectedJobId = getSelectedVideoJobId(bookId, moment.momentId);
          const selectedJob = selectedJobId ? jobsById.get(selectedJobId) : null;

          // Use swapped job data if available and valid, otherwise use latest.
          // `videoUrl` is intentionally not set here — the batch resolver
          // below derives it from `mediaRef`.
          const useSwapped = selectedJob && selectedJob.status === 'COMPLETED' && selectedJob.mediaRef;

          newMomentVideos[moment.momentId] = {
            momentId: moment.momentId,
            sectionId: moment.sectionId,
            status,
            mediaRef: useSwapped ? (selectedJob.mediaRef ?? null) : (moment.mediaRef ?? null),
            storagePath: useSwapped ? (selectedJob.storagePath ?? undefined) : (moment.lastExport?.storagePath || undefined),
            durationSeconds: useSwapped ? (selectedJob.durationSeconds ?? undefined) : (moment.lastExport?.durationSeconds || undefined),
            prompt: useSwapped ? (selectedJob.prompt ?? undefined) : (dbPrompt || cachedPrompt || undefined),
            jobId: useSwapped ? selectedJob.jobId : moment.activeJob?.id,
            generatedAt: useSwapped ? (selectedJob.completedAt ?? undefined) : moment.lastExport?.completedAt,
          };

          // Resume polling for active jobs
          if (moment.activeJob) {
            pollJobStatus(moment.activeJob.id, moment.momentId);
          }
        }
      }

      // Also check localStorage for moments that don't have jobs yet
      // (e.g., prompt was generated but video not started)
      if (options?.allMomentIds) {
        for (const { momentId, sectionId } of options.allMomentIds) {
          // Skip if already loaded from API
          if (newMomentVideos[momentId]) continue;

          // Check localStorage for cached prompt
          const cachedPrompt = getCachedPrompt(bookId, momentId);
          if (cachedPrompt) {
            newMomentVideos[momentId] = {
              momentId,
              sectionId,
              status: 'idle',
              prompt: cachedPrompt,
            };
          }
        }
      }

      setMomentVideos(newMomentVideos);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load video history';
      setError(errorMessage);
      console.error('[useMomentVideos] refreshHistory error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [bookId, pollJobStatus, options?.allMomentIds]);

  // Load history on mount and when bookId changes
  useEffect(() => {
    if (bookId) {
      refreshHistory();
    }
  }, [bookId, refreshHistory]);

  /**
   * Swap to a different video version for a moment
   */
  const swapVideo = useCallback(
    (momentId: string, videoData: {
      videoUrl: string;
      storagePath: string;
      durationSeconds?: number;
      prompt?: string;
      generatedAt?: string;
      jobId: string;
    }) => {
      if (!bookId) return;

      updateMomentState(momentId, {
        status: 'completed',
        videoUrl: videoData.videoUrl,
        storagePath: videoData.storagePath,
        durationSeconds: videoData.durationSeconds,
        prompt: videoData.prompt,
        generatedAt: videoData.generatedAt,
        jobId: videoData.jobId,
      });

      // Persist selection to localStorage
      setSelectedVideoJobId(bookId, momentId, videoData.jobId);
      toast.success('Video swapped');
    },
    [bookId, updateMomentState, toast]
  );

  // Calculate estimated credits
  const estimatedCredits = getEstimatedTTVCredits(selectedDuration);

  // Resolve every moment's MediaRef → blob URL via the shared cache.
  // Consumers continue to read `videoUrl` from each MomentVideoState; we
  // overlay the blob URL transparently so no Railway egress flows even if
  // the consumer renders a raw `<video src={videoUrl}>`.
  const allMediaRefs = useMemo<MediaRef[]>(() => {
    const refs: MediaRef[] = [];
    for (const v of Object.values(momentVideos)) {
      if (v.mediaRef) refs.push(v.mediaRef);
    }
    return refs;
  }, [momentVideos]);
  const { urlMap: videoBlobUrlMap } = useGDriveMediaBatch(allMediaRefs);

  const resolvedMomentVideos = useMemo<Record<string, MomentVideoState>>(() => {
    const out: Record<string, MomentVideoState> = {};
    for (const [momentId, state] of Object.entries(momentVideos)) {
      const blobUrl = state.mediaRef ? videoBlobUrlMap.get(state.mediaRef.fileId) : undefined;
      out[momentId] = blobUrl ? { ...state, videoUrl: blobUrl } : state;
    }
    return out;
  }, [momentVideos, videoBlobUrlMap]);

  // Wrap getVideoForMoment so callers also read the resolved blob URLs.
  const getResolvedVideoForMoment = useCallback(
    (momentId: string): MomentVideoState | null => resolvedMomentVideos[momentId] || null,
    [resolvedMomentVideos],
  );

  return {
    momentVideos: resolvedMomentVideos,
    isLoading,
    error,
    generatePrompt,
    generateVideo,
    generateAllForSection,
    getVideoForMoment: getResolvedVideoForMoment,
    getSectionProgress,
    refreshHistory,
    swapVideo,
    selectedModel,
    setSelectedModel,
    selectedDuration,
    setSelectedDuration,
    estimatedCredits,
  };
}
