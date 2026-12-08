/**
 * useSectionImages Hook
 *
 * Manages section image generation using job-based export system.
 * Pattern follows useExportSectionAudio for consistency (Realtime + Polling).
 *
 * @since Image Export Feature v2.0 (Job-based)
 */

'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { useToast } from '@/lib/hooks/useToast';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { IllustrationCharacter, CharacterVisualDetails, CharacterImage } from '@/shared/types/tti.character.types';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Flat character snapshot consumed by the section-image hook.
 * After R40 `IllustrationCharacter` is a slim rendering overlay (no name /
 * image / details at the top level) — the Export-Studio wires
 * `CharacterWithStatus` from the character-illustrations hook into here, which
 * carries the flattened computed fields. This alias captures exactly the
 * fields the section-image pipeline reads.
 */
export interface CharacterSnapshotForMoment extends IllustrationCharacter {
  name: string;
  visualDescription?: string;
  visualDescriptionEnglish?: string;
  image?: CharacterImage;
  details?: CharacterVisualDetails;
}
import type { IllustrationData } from '@/shared/types/tti.types';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import type { SectionIllustration } from '@/shared/types/tti.moment.types';
import type { MomentRefData } from '@/shared/types/tti.usecase.types';
import type { MomentRefVisualElement } from '@/shared/types/tti.scene.types';
import { getSceneLocation } from '@/shared/types/tti.moment.helpers';

/**
 * Export job status type
 */
export type ExportStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';

/**
 * Image export job interface
 */
export interface ImageExportJob {
  id: string;
  sectionId: string;
  bookId: string;
  userId: string;
  status: ExportStatus;
  fileUrl?: string;
  fileSizeBytes?: number;
  processingDurationMs?: number;
  width?: number;
  height?: number;
  format?: string;
  prompt?: string;
  errorMessage?: string;
  creditsDeducted?: number;
  costDollars?: number;
  createdAt: string;
  completedAt?: string;
  startedAt?: string;
  /** For multi-image sections */
  momentId?: string;
}

/**
 * Section image status (from history endpoint)
 */
export interface SectionImageStatus {
  sectionId: string;
  sectionName: string;
  hasImage: boolean;
  lastExport: {
    id: string;
    completedAt: string;
    expiresAt: string | null;
    fileSizeBytes: number | null;
    width: number | null;
    height: number | null;
    format: string | null;
    prompt: string | null;
  } | null;
  /**
   * Typed media reference for the image. Consumers render this via
   * `<GDriveImage mediaRef={mediaRef}>` to get a blob URL — no Railway egress.
   * Replaces the old `downloadUrl` proxy-URL string field.
   */
  mediaRef: import('@/lib/storage/mediaRef.types').MediaRef | null;
  activeJob: {
    id: string;
    status: 'PENDING' | 'PROCESSING';
  } | null;
  // Computed fields
  sectionIndex: number;
  sectionTitle: string;
  imageUrl?: string;
  storagePath?: string;
  prompt?: string;
  generatedAt?: string;
  isGenerating: boolean;
  error?: string;
  expiresAt?: string;
}

/**
 * Section data from API
 */
interface SectionData {
  id: string;
  name: string;
  selectedDraft?: {
    content?: string;
  };
}

interface UseSectionImagesParams {
  bookId: string;
  sections: SectionData[];
  protagonistImageStoragePath?: string;
  protagonistDescription?: string;
  storyTitle: string;
  /** All characters with their illustration data (for multi-character moment generation) */
  characters?: CharacterSnapshotForMoment[];
  /** Optional style reference image IDs (max 1) */
  styleReferenceIds?: string[];
  /** Illustration data for moment aspect ratio updates */
  illustration?: IllustrationData;
  /** Function to update illustration data in book_data */
  updateIllustration?: (data: IllustrationData) => Promise<void>;
}

/** Single ref image data (used internally and in momentRefs array) */
interface MomentRefOption {
  storagePath: string;
  imageUrl: string;
  sourceMomentId: string;
}

/** Options for moment image generation */
export interface GenerateMomentOptions {
  /** Character IDs present in this moment (for multi-character image generation) */
  characterIds?: string[];
  /** Key visual elements in the scene */
  visualElements?: string[];
  /** Mood/atmosphere of the scene */
  mood?: string;
  /** Aspect ratio for image generation (default: '1:1') */
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Dry mode - validate and log prompt without making actual API calls */
  dry?: boolean;
  /**
   * Existing optimized prompt from previous generation.
   * If provided, preprocessing is skipped to save credits.
   * Users can regenerate the cached prompt via the "Regenerate Prompt" button
   * in the TTI model selector (see regenerateMomentPrompt).
   */
  existingOptimizedPrompt?: string;
  /**
   * Callback to save the optimized prompt after preprocessing.
   * Called only when preprocessing runs (no existingOptimizedPrompt).
   */
  onOptimizedPromptGenerated?: (optimizedPrompt: string) => Promise<void>;
  /** Optional: TTI model name from cfg_models (e.g., 'gemini-3.1-flash-image') */
  ttiModel?: string;
  /** Optional: Moment reference images for cross-moment visual consistency (up to 3) */
  momentRefs?: MomentRefOption[];
  /** Optional: Moment style reference image for style anchoring (max 1) */
  momentStyleRef?: MomentRefOption;
  /** Optional: Moment mood reference image — color/light mood only, no poses (max 1) */
  momentMoodRef?: MomentRefOption;
  /**
   * Pre-resolved scene location for the target moment.
   * Pass this from the call site (where the illustration data is current) to avoid
   * stale-closure issues when reading illustration?.locations inside the useCallback.
   */
  targetLocation?: import('@/shared/types/tti.scene.types').SceneLocation;
}

/** Image data for swapping */
export interface MomentImageSwapData {
  storagePath: string;
  imageUrl: string;
  prompt: string;
  generatedAt: string;
}

/** Options for generating an image variant */
export interface GenerateVariantOptions {
  /** Storage path of the source image to create a variant from */
  sourceImageStoragePath: string;
  /** User-provided prompt describing the desired variation */
  variationPrompt: string;
  /** Aspect ratio (inherits from source if not provided) */
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Optional: TTI model name from cfg_models (e.g., 'gemini-3.1-flash-image') */
  ttiModel?: string;
  /** Optional: Storage path of a context reference image */
  contextRefStoragePath?: string;
  /** Optional: Prompt describing what to use from the context reference image */
  contextRefPrompt?: string;
}

/** Options for generating a masking/inpainting variant */
export interface GenerateMaskingOptions {
  /** Storage path of the source image to inpaint */
  sourceImageStoragePath: string;
  /** Base64-encoded mask (white = regenerate, black = preserve) */
  maskBase64: string;
  /** Prompt describing what to generate in the masked area */
  maskingPrompt: string;
  /** Edit operation to perform on the masked region */
  editMode?: 'inpainting-insert' | 'inpainting-remove' | 'background-swap' | 'outpainting';
  /** Aspect ratio (inherits from source if not provided) */
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** TTI model name from cfg_models (must support imageEditing) */
  ttiModel?: string;
}

/** Options for generating animation variant images (sequential chain) */
export interface GenerateAnimationVariantsOptions {
  /** Storage path of the source image (first in the chain) */
  sourceImageStoragePath: string;
  /** All prompts to generate (each uses previous image as reference) */
  prompts: string[];
  /** Aspect ratio for all images in the sequence */
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Optional: TTI model name from cfg_models (e.g., 'gemini-3.1-flash-image') */
  ttiModel?: string;
}

/** Options for generating a single animation step */
export interface GenerateSingleStepOptions {
  /** Storage path of the source/reference image */
  sourceImageStoragePath: string;
  /** Prompt for this step */
  prompt: string;
  /** Aspect ratio */
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Optional: TTI model name */
  ttiModel?: string;
}

/** Result from a single animation step generation */
export interface AnimationStepResult {
  /** Storage path of the generated image */
  storagePath: string;
  /** Signed/proxy URL for display */
  signedUrl: string;
  /** Job ID */
  jobId: string;
}

/** Result of a delete attempt */
export interface DeleteImageResult {
  success: boolean;
  hasVariants?: boolean;
  variantCount?: number;
}

export interface UseSectionImagesReturn {
  sectionStatuses: SectionImageStatus[];
  /** Generate image for a specific moment */
  handleGenerateMoment: (
    sectionId: string,
    momentId: string,
    momentDescription: string,
    options?: GenerateMomentOptions
  ) => Promise<void>;
  /** Swap image for a moment (select from history) */
  swapMomentImage: (sectionId: string, momentId: string, imageData: MomentImageSwapData) => Promise<void>;
  /**
   * Regenerate only the optimized TTI prompt for a moment (no TTI call).
   * Persists to `moment.optimizedPrompt` in book_data.
   */
  regenerateMomentPrompt: (sectionId: string, momentId: string) => Promise<{ success: boolean; prompt?: string }>;
  /** Generate an image variant from an existing moment image */
  generateVariant: (sectionId: string, momentId: string, options: GenerateVariantOptions) => Promise<string | undefined>;
  /** Generate a masking/inpainting variant from an existing moment image */
  generateMaskingVariant: (sectionId: string, momentId: string, options: GenerateMaskingOptions) => Promise<string | undefined>;
  /** Wait for a job to complete and return the storage path */
  waitForJobCompletion: (jobId: string, sectionId: string, momentId: string) => Promise<string>;
  /** Generate animation variant images sequentially (each using previous as reference) */
  generateAnimationVariants: (sectionId: string, momentId: string, options: GenerateAnimationVariantsOptions) => void;
  /** Generate a single animation step and return the result (for step-by-step mode) */
  generateSingleAnimationStep: (sectionId: string, momentId: string, options: GenerateSingleStepOptions) => Promise<AnimationStepResult>;
  /** Delete the active image for a moment */
  deleteMomentImage: (sectionId: string, momentId: string) => Promise<DeleteImageResult>;
  /** Delete a variant image by job ID */
  deleteVariant: (jobId: string) => Promise<DeleteImageResult>;
  /** Update aspect ratio for a moment */
  updateMomentAspectRatio?: (sectionId: string, momentId: string, aspectRatio: string) => void;
  clearError: (sectionId: string) => void;
  /** Clear error for a specific moment */
  clearMomentError: (sectionId: string, momentId: string) => void;
  /** Check if a moment is generating */
  isMomentGenerating: (sectionId: string, momentId: string) => boolean;
  /** Get error for a moment */
  getMomentError: (sectionId: string, momentId: string) => string | undefined;
  hasProtagonistImage: boolean;
  isAnyGenerating: boolean;
  refreshHistory: () => Promise<void>;
  summary: {
    totalSections: number;
    sectionsWithImages: number;
    sectionsProcessing: number;
  };
}

/**
 * useSectionImages Hook
 */
export function useSectionImages({
  bookId,
  sections,
  protagonistImageStoragePath,
  protagonistDescription,
  storyTitle,
  characters,
  styleReferenceIds,
  illustration,
  updateIllustration,
}: UseSectionImagesParams): UseSectionImagesReturn {
  const { t } = useTranslation();
  const toast = useToast();

  // Job status per moment - keyed by "sectionId:momentId"
  const [momentJobStatuses, setMomentJobStatuses] = useState<Map<string, ImageExportJob>>(new Map());
  const [momentErrors, setMomentErrors] = useState<Record<string, string>>({});

  // Sections history state
  const [sectionsHistory, setSectionsHistory] = useState<SectionImageStatus[]>([]);
  const [isChecking, setIsChecking] = useState(true);

  const realtimeChannels = useRef<Map<string, RealtimeChannel>>(new Map());
  const pollingIntervals = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const fallbackTimeouts = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const historyRefreshTimeouts = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const subscribingJobs = useRef<Set<string>>(new Set());
  const pollingRetryCounters = useRef<Map<string, number>>(new Map());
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
      fallbackTimeouts.current.forEach((timeout) => clearTimeout(timeout));
      historyRefreshTimeouts.current.forEach((timeout) => clearTimeout(timeout));
    };
  }, []);

  /**
   * Check image export history for all sections
   */
  const checkExportHistory = useCallback(async () => {
    if (isMounted.current) {
      setIsChecking(true);
    }

    try {
      const response = await apiFetch(`/api/exports/section-image/history/${bookId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (isMounted.current && data.success) {
        setSectionsHistory(data.sections || []);
        setIsChecking(false);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to check image history';
      logger.error('History check error', { context: 'useSectionImages', error: errorMessage });

      if (isMounted.current) {
        setSectionsHistory([]);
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
   * @param momentId - Optional moment ID for multi-image sections
   */
  const subscribeToJob = useCallback((jobId: string, sectionId: string, momentId?: string) => {
    // Don't duplicate subscriptions (atomic lock)
    if (realtimeChannels.current.has(jobId) || subscribingJobs.current.has(jobId)) return;
    subscribingJobs.current.add(jobId);

    const supabase = createClient();
    const statusKey = momentId ? `${sectionId}:${momentId}` : sectionId;

    const channel = supabase
      .channel(`image_export_job_${jobId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sys_jobs_export',
          filter: `id=eq.${jobId}`,
        },
        (payload) => {
          if (!isMounted.current) return;

          // TODO(tech-debt): Type realtime payload properly (requires mapping null→undefined, string→ExportStatus)
          logger.debug('Realtime update', { context: 'useSectionImages', metadata: { status: (payload.new as any)?.status, momentId } });

          const updatedJob = payload.new as any;

          const newJobStatus: ImageExportJob = {
            id: updatedJob.id,
            sectionId: updatedJob.section_id,
            bookId: updatedJob.book_id,
            userId: updatedJob.user_id,
            status: updatedJob.status,
            fileUrl: updatedJob.file_url,
            fileSizeBytes: updatedJob.file_size_bytes,
            processingDurationMs: updatedJob.processing_duration_ms,
            errorMessage: updatedJob.error_message,
            creditsDeducted: updatedJob.credits_deducted,
            costDollars: updatedJob.cost_dollars,
            createdAt: updatedJob.created_at,
            completedAt: updatedJob.completed_at,
            startedAt: updatedJob.started_at,
            momentId, // Include momentId if present
          };

          if (!isMounted.current) return;

          // Update moment job status
          setMomentJobStatuses((prev) => new Map(prev).set(statusKey, newJobStatus));

          // Handle completion
          if (updatedJob.status === 'COMPLETED' || updatedJob.status === 'ERROR') {
            // Stop polling if active
            const interval = pollingIntervals.current.get(statusKey);
            if (interval) {
              clearInterval(interval);
              pollingIntervals.current.delete(statusKey);
            }

            // Clear fallback timeout
            const fallbackTimeout = fallbackTimeouts.current.get(statusKey);
            if (fallbackTimeout) {
              clearTimeout(fallbackTimeout);
              fallbackTimeouts.current.delete(statusKey);
            }

            // Refresh history after a delay
            const refreshTimeout = setTimeout(() => {
              if (isMounted.current) {
                checkExportHistory();
              }
            }, 1000);
            historyRefreshTimeouts.current.set(statusKey, refreshTimeout);

            // Dispatch custom event for cross-component communication
            if (updatedJob.status === 'COMPLETED') {
              window.dispatchEvent(new CustomEvent('section-image-completed', {
                detail: { sectionId, momentId, bookId: updatedJob.book_id, jobId: updatedJob.id }
              }));
              // Show success toast with quota info
              const message = momentId
                ? t('illustration.momentImageGenerated', 'Moment image generated')
                : t('illustration.sectionImageGenerated', 'Section image generated');
              if (updatedJob.credits_deducted) {
                toast.successWithQuota(message, {
                  creditsUsed: updatedJob.credits_deducted,
                  creditsRemaining: 0,
                });
              } else {
                toast.success(message);
              }
            }
          }

          // Set error if ERROR status
          if (updatedJob.status === 'ERROR' && updatedJob.error_message) {
            if (!isMounted.current) return;
            setMomentErrors((prev) => ({
              ...prev,
              [statusKey]: updatedJob.error_message,
            }));
            toast.error(updatedJob.error_message);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          logger.debug('Realtime connected for section image', {
            context: 'useSectionImages',
            metadata: { jobId, sectionId, momentId },
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          logger.warn('Realtime failed, starting polling immediately', {
            context: 'useSectionImages',
            metadata: { jobId, sectionId, momentId, status },
          });
          // Start polling immediately on Realtime failure
          startPolling(jobId, sectionId, momentId);
          // Clear the 10-second timeout since we're starting polling now
          const fallbackTimeout = fallbackTimeouts.current.get(statusKey);
          if (fallbackTimeout) {
            clearTimeout(fallbackTimeout);
            fallbackTimeouts.current.delete(statusKey);
          }
        }
      });

    realtimeChannels.current.set(jobId, channel);
    subscribingJobs.current.delete(jobId);

    // Fallback: Start polling if no Realtime events for 10 seconds
    const fallbackTimeout = setTimeout(() => {
      if (isMounted.current) {
        startPolling(jobId, sectionId, momentId);
      }
    }, 10000);
    fallbackTimeouts.current.set(statusKey, fallbackTimeout);
  }, [checkExportHistory]);

  /**
   * Start polling as fallback for Realtime
   * @param momentId - Optional moment ID for multi-image sections
   */
  const startPolling = useCallback((jobId: string, sectionId: string, momentId?: string) => {
    const statusKey = momentId ? `${sectionId}:${momentId}` : sectionId;

    if (pollingIntervals.current.has(statusKey)) return;

    logger.debug('Starting polling fallback', {
      context: 'useSectionImages',
      metadata: { sectionId, momentId },
    });

    const maxRetries = 60; // 5 minutes at 5-second intervals (Pro model can take 3+ min)
    pollingRetryCounters.current.set(statusKey, 0);

    const interval = setInterval(async () => {
      if (!isMounted.current) return;

      const retryCount = pollingRetryCounters.current.get(statusKey) ?? 0;

      // Timeout after max retries
      if (retryCount > maxRetries) {
        logger.error('Image polling timed out', {
          context: 'useSectionImages',
          metadata: { jobId, sectionId, momentId, retryCount },
        });

        if (!isMounted.current) return;

        const errorMessage = 'Image generation timed out. Please try again.';
        setMomentErrors((prev) => ({ ...prev, [statusKey]: errorMessage }));

        clearInterval(interval);
        pollingIntervals.current.delete(statusKey);
        pollingRetryCounters.current.delete(statusKey);
        return;
      }

      pollingRetryCounters.current.set(statusKey, retryCount + 1);

      try {
        const response = await apiFetch(`/api/exports/${jobId}`);

        if (!response.ok) {
          logger.warn('Polling request failed', {
            context: 'useSectionImages',
            metadata: { status: response.status, retryCount, sectionId, momentId },
          });
          return;
        }

        if (!isMounted.current) return;

        const data = await response.json();

        if (data.success && data.job) {
          const job = data.job;
          const newJobStatus: ImageExportJob = {
            id: job.id,
            sectionId: job.sectionId || sectionId,
            bookId: job.bookId,
            userId: job.userId,
            status: job.status,
            fileUrl: job.fileUrl,
            fileSizeBytes: job.fileSizeBytes,
            processingDurationMs: job.processingDurationMs,
            errorMessage: job.errorMessage,
            creditsDeducted: job.creditsDeducted,
            costDollars: job.costDollars,
            createdAt: job.createdAt,
            completedAt: job.completedAt,
            startedAt: job.startedAt,
            momentId,
          };

          if (!isMounted.current) return;

          // Update moment job status
          setMomentJobStatuses((prev) => new Map(prev).set(statusKey, newJobStatus));

          // Stop polling if finished
          if (job.status === 'COMPLETED' || job.status === 'ERROR') {
            clearInterval(interval);
            pollingIntervals.current.delete(statusKey);
            pollingRetryCounters.current.delete(statusKey);

            // Clear fallback timeout
            const fallbackTimeout = fallbackTimeouts.current.get(statusKey);
            if (fallbackTimeout) {
              clearTimeout(fallbackTimeout);
              fallbackTimeouts.current.delete(statusKey);
            }

            if (isMounted.current) {
              checkExportHistory();
            }

            // Dispatch custom event and show toast
            if (job.status === 'COMPLETED') {
              window.dispatchEvent(
                new CustomEvent('section-image-completed', {
                  detail: { sectionId, momentId, bookId: job.bookId, jobId: job.id },
                })
              );
              const message = momentId
                ? t('illustration.momentImageGenerated', 'Moment image generated')
                : t('illustration.sectionImageGenerated', 'Section image generated');
              if (job.creditsDeducted) {
                toast.successWithQuota(message, {
                  creditsUsed: job.creditsDeducted,
                  creditsRemaining: 0,
                });
              } else {
                toast.success(message);
              }
            } else if (job.status === 'ERROR') {
              const errorMsg =
                job.errorMessage ||
                t('illustration.errors.sectionImageFailed', 'Image generation failed');
              toast.error(errorMsg);
            }
          }
        }
      } catch (err) {
        logger.error('Polling error', {
          context: 'useSectionImages',
          metadata: { error: String(err), retryCount, sectionId, momentId },
        });
      }
    }, 5000);

    pollingIntervals.current.set(statusKey, interval);
  }, [checkExportHistory, t, toast]);

  /**
   * Generate image for a specific moment (multi-image feature)
   */
  const handleGenerateMoment = useCallback(
    async (sectionId: string, momentId: string, momentDescription: string, options?: GenerateMomentOptions) => {
      const { characterIds, visualElements, mood, aspectRatio, dry, existingOptimizedPrompt, onOptimizedPromptGenerated, momentRefs: refs, momentStyleRef, momentMoodRef, targetLocation: explicitTargetLocation } = options || {};
      const momentKey = `${sectionId}:${momentId}`;

      // Deduplication
      if (momentJobStatuses.has(momentKey)) {
        const job = momentJobStatuses.get(momentKey);
        if (job?.status === 'PENDING' || job?.status === 'PROCESSING') {
          return;
        }
      }

      // Build character references (include proportion metadata for multi-character scenes)
      const characterReferences: Array<{
        id: string;
        name: string;
        description: string;
        storagePath: string;
        bodyType?: string;
        heightCategory?: string;
      }> = [];

      if (characterIds && characterIds.length > 0 && characters) {
        for (const charId of characterIds) {
          const char = characters.find((c) => c.id === charId);
          if (char?.image?.storagePath) {
            characterReferences.push({
              id: char.id,
              name: char.name,
              description: char.visualDescriptionEnglish || char.visualDescription || '',
              storagePath: char.image.storagePath,
              bodyType: char.details?.bodyType,
              heightCategory: char.details?.heightCategory,
            });
          }
        }
      }

      const sectionIndex = sections.findIndex((s) => s.id === sectionId);
      const section = sections[sectionIndex];
      if (!section) return;

      setMomentErrors((prev) => {
        const next = { ...prev };
        delete next[momentKey];
        return next;
      });

      const initialStatus: ImageExportJob = {
        id: 'preprocessing',
        sectionId,
        momentId,
        bookId,
        userId: '',
        status: 'PENDING',
        createdAt: new Date().toISOString(),
      };
      setMomentJobStatuses((prev) => new Map(prev).set(momentKey, initialStatus));

      try {
        const sectionContent = section.selectedDraft?.content || '';
        const sectionData = {
          chapterIndex: sectionIndex,
          title: section.name,
          content: sectionContent,
          wordCount: sectionContent.split(/\s+/).filter(Boolean).length,
        };

        const currentSection = illustration?.sections[sectionId];
        const currentMoment = currentSection && 'moments' in currentSection
          ? currentSection.moments.find((m) => m.id === momentId)
          : undefined;

        // Prefer explicitly passed targetLocation (avoids stale-closure issues with illustration?.locations)
        // over the closure-derived value. The call site (ChapterDetail) reads illustration data
        // from the live context, ensuring the latest persistentElements are always available.
        const resolvedTargetLocation = explicitTargetLocation ??
          (currentMoment ? getSceneLocation(currentMoment, illustration?.locations) : undefined);

        let optimizedPrompt: string;
        let momentRefDataList: MomentRefData[] | undefined;
        const composeCharacters = characterReferences.map((char) => ({
          name: char.name,
          visualDescription: char.description,
          ...(char.bodyType ? { bodyType: char.bodyType } : {}),
          ...(char.heightCategory ? { heightCategory: char.heightCategory } : {}),
        }));

        if (!refs || refs.length === 0) {
          // ── BRANCH A: No ref ──
          if (existingOptimizedPrompt) {
            optimizedPrompt = existingOptimizedPrompt;
          } else {
            const { data: preprocessing } = await postViaJobPipeline<{ prompt?: string }>(
              '/api/ai/illustration/generate-moment-prompt/initiate',
              {
                bookId, momentDescription, visualElements, mood,
                characters: composeCharacters, storyTitle,
                sceneElements: currentMoment?.sceneElements,
                sceneLocation: resolvedTargetLocation,
                cameraPerspective: currentMoment?.cameraPerspective,
              },
              { context: 'useSectionImages.handleGenerateMoment.preprocessing' }
            );
            if (!preprocessing?.prompt) throw new Error('Invalid optimization response');

            if (onOptimizedPromptGenerated) await onOptimizedPromptGenerated(preprocessing.prompt);
            optimizedPrompt = preprocessing.prompt;
          }
        } else if (existingOptimizedPrompt) {
          // ── BRANCH B: Reusing prompt with ref ──
          optimizedPrompt = existingOptimizedPrompt;
          momentRefDataList = refs.map((r) => ({ storagePath: r.storagePath, sourceMomentId: r.sourceMomentId }));
        } else {
          // ── BRANCH C: Auto mode (Force Regenerate or No Existing Prompt) ──
          const visionResults = await Promise.allSettled(
            refs.map((ref) =>
              postViaJobPipeline<{ allElements?: MomentRefVisualElement[] }>(
                '/api/ai/illustration/analyze-moment-ref/initiate',
                {
                  imageStoragePath: ref.storagePath,
                  sourceMomentId: ref.sourceMomentId,
                  bookId,
                  targetMomentDescription: momentDescription,
                  targetCharacters: composeCharacters,
                  targetLocation: resolvedTargetLocation,
                },
                { context: 'useSectionImages.handleGenerateMoment.analyze-moment-ref' }
              ).then((result) => ({
                allElements: (result.data?.allElements || []) as MomentRefVisualElement[],
                quotaInfo: result.quotaInfo,
              }))
            )
          );

          let totalSelectedElements: MomentRefVisualElement[] = [];
          let totalDeselectedElements: MomentRefVisualElement[] = [];
          const successfulRefData: MomentRefData[] = [];
          let anyVisionCredits = 0;

          visionResults.forEach((result, idx) => {
            if (result.status === 'fulfilled' && result.value.allElements.length > 0) {
              const allElements = result.value.allElements;
              const targetLoc = resolvedTargetLocation;

              allElements.forEach((el) => {
                const isEnvironmentOrLighting = el.category === 'environment' || el.category === 'lighting';

                // Skip STAGE LAYER elements — handled independently, must not appear in
                // TRANSFER or EXCLUDE to prevent compose-LLM conflicts
                if (el.isStageLayerElement) {
                  return;
                }

                if (el.isShared) {
                  totalSelectedElements.push(el);
                } else if (targetLoc && isEnvironmentOrLighting) {
                  totalSelectedElements.push({ ...el, isShared: true });
                } else {
                  totalDeselectedElements.push(el);
                }
              });

              successfulRefData.push({ storagePath: refs[idx].storagePath, sourceMomentId: refs[idx].sourceMomentId });
              if (result.value.quotaInfo?.creditsUsed) anyVisionCredits += result.value.quotaInfo.creditsUsed;
            }
          });

          const { data: compose } = await postViaJobPipeline<{ prompt: string }>(
            '/api/ai/illustration/compose-moment-ref-prompt/initiate',
            {
              bookId, sectionText: sectionContent, momentDescription,
              selectedElements: totalSelectedElements, deselectedElements: totalDeselectedElements,
              characters: composeCharacters, visualElements, mood, storyTitle,
              sceneLocation: resolvedTargetLocation,
              cameraPerspective: currentMoment?.cameraPerspective,
            },
            { context: 'useSectionImages.handleGenerateMoment.compose' }
          );
          optimizedPrompt = compose.prompt;
          momentRefDataList = successfulRefData;
        }

        const initiateResponse = await apiFetch('/api/exports/section-image/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookId,
            sectionId,
            section: sectionData,
            sectionIndex,
            totalSections: sections.length,
            storyTitle,
            momentId,
            momentDescription,
            optimizedPrompt,
            characterReferences,
            aspectRatio: aspectRatio || '1:1',
            dry,
            styleReferenceIds,
            momentRefDataList,
            momentStyleRefData: momentStyleRef
              ? { storagePath: momentStyleRef.storagePath, sourceMomentId: momentStyleRef.sourceMomentId }
              : undefined,
            momentMoodRefData: momentMoodRef
              ? { storagePath: momentMoodRef.storagePath, sourceMomentId: momentMoodRef.sourceMomentId }
              : undefined,
            ttiModel: options?.ttiModel,
          }),
        });

        const data = await initiateResponse.json();
        if (!initiateResponse.ok) throw new Error(data.error?.message || 'Initiate failed');

        if (data.success && data.jobId) {
          const jobStatus: ImageExportJob = {
            id: data.jobId,
            sectionId, momentId, bookId, userId: '', status: 'PENDING',
            createdAt: new Date().toISOString(),
          };
          setMomentJobStatuses((prev) => new Map(prev).set(momentKey, jobStatus));
          subscribeToJob(data.jobId, sectionId, momentId);
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        setMomentJobStatuses((prev) => { const next = new Map(prev); next.delete(momentKey); return next; });
        setMomentErrors((prev) => ({ ...prev, [momentKey]: errorMessage }));
      }
    },
    [bookId, sections, storyTitle, momentJobStatuses, subscribeToJob, characters, styleReferenceIds, illustration]
  );

  /**
   * Other methods (delete, swap, variant)
   */
  const deleteMomentImage = useCallback(async (sectionId: string, momentId: string): Promise<DeleteImageResult> => {
    try {
      const response = await apiFetch('/api/images/delete-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'moment', bookId, sectionId, momentId }),
      });
      if (!response.ok) throw new Error('Delete failed');
      window.dispatchEvent(new CustomEvent('moment-image-deleted', { detail: { sectionId, momentId } }));
      await checkExportHistory();
      return { success: true };
    } catch (error) {
      return { success: false };
    }
  }, [bookId, checkExportHistory]);

  const deleteVariant = useCallback(async (jobId: string): Promise<DeleteImageResult> => {
    try {
      const response = await apiFetch('/api/images/delete-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'variant', bookId, jobId }),
      });
      if (!response.ok) throw new Error('Delete failed');
      await checkExportHistory();
      return { success: true };
    } catch (error) {
      return { success: false };
    }
  }, [bookId, checkExportHistory]);

  const clearError = useCallback((_sectionId: string) => {}, []);
  const clearMomentError = useCallback((sectionId: string, momentId: string) => {
    const momentKey = `${sectionId}:${momentId}`;
    setMomentErrors((prev) => { const next = { ...prev }; delete next[momentKey]; return next; });
  }, []);

  const isMomentGenerating = useCallback((sectionId: string, momentId: string): boolean => {
    const momentKey = `${sectionId}:${momentId}`;
    const job = momentJobStatuses.get(momentKey);
    return job?.status === 'PENDING' || job?.status === 'PROCESSING';
  }, [momentJobStatuses]);

  const getMomentError = useCallback((sectionId: string, momentId: string): string | undefined => {
    return momentErrors[`${sectionId}:${momentId}`];
  }, [momentErrors]);

  const swapMomentImage = useCallback(async (sectionId: string, momentId: string, imageData: MomentImageSwapData) => {
    window.dispatchEvent(new CustomEvent('moment-image-swap', { detail: { sectionId, momentId, imageData } }));
  }, []);

  /**
   * Regenerate the optimized TTI prompt for a moment (no TTI call).
   * Used by the "Regenerate Prompt" / "Preview Prompt" buttons in the preview panel.
   */
  const regenerateMomentPrompt = useCallback(
    async (sectionId: string, momentId: string): Promise<{ success: boolean; prompt?: string }> => {
      if (!illustration || !updateIllustration) {
        toast.error(t('illustration.errors.momentNotFound', 'Moment not found'));
        return { success: false };
      }
      const section = illustration.sections?.[sectionId];
      const moment = section && 'moments' in section
        ? section.moments.find((m) => m.id === momentId)
        : undefined;
      if (!moment) {
        toast.error(t('illustration.errors.momentNotFound', 'Moment not found'));
        return { success: false };
      }

      const composeCharacters = (characters || [])
        .filter((c) => (moment.characterIds || []).includes(c.id))
        .map((c) => ({
          name: c.name,
          visualDescription: c.visualDescriptionEnglish || c.visualDescription,
          ...(c.details?.bodyType ? { bodyType: c.details.bodyType } : {}),
          ...(c.details?.heightCategory ? { heightCategory: c.details.heightCategory } : {}),
        }));

      const sceneLocation = moment.sceneLocationId
        ? illustration.locations?.[moment.sceneLocationId]
        : undefined;

      let newPrompt: string;
      let regenQuotaInfo: { creditsUsed?: number; costDollars?: number } | undefined;
      try {
        const result = await postViaJobPipeline<{ prompt?: string }>(
          '/api/ai/illustration/generate-moment-prompt/initiate',
          {
            bookId,
            momentDescription: moment.description,
            visualElements: moment.visualElements,
            mood: moment.mood,
            characters: composeCharacters,
            storyTitle,
            sceneElements: moment.sceneElements,
            sceneLocation,
            cameraPerspective: moment.cameraPerspective,
          },
          { context: 'useSectionImages.regenerateMomentPrompt' }
        );
        if (!result.data?.prompt) {
          throw new Error(t('illustration.promptOptimizationFailed', 'Prompt optimization failed'));
        }
        newPrompt = result.data.prompt;
        regenQuotaInfo = result.quotaInfo;

        // Persist to moment.optimizedPrompt
        const updatedSections: IllustrationData['sections'] = {
          ...illustration.sections,
          [sectionId]: {
            ...(section as SectionIllustration),
            moments: (section as SectionIllustration).moments.map((m) =>
              m.id === momentId ? { ...m, optimizedPrompt: newPrompt } : m
            ),
          },
        };
        await updateIllustration({ ...illustration, sections: updatedSections });

        if (regenQuotaInfo?.creditsUsed) {
          toast.successWithQuota(
            t('illustration.promptOptimized', 'Prompt optimized'),
            { creditsUsed: regenQuotaInfo.creditsUsed, creditsRemaining: 0 }
          );
        }

        return { success: true, prompt: newPrompt };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Prompt regeneration failed';
        toast.error(msg);
        return { success: false };
      }
    },
    [bookId, characters, illustration, storyTitle, updateIllustration, t, toast]
  );

  const generateVariant = useCallback(async (sectionId: string, momentId: string, options: GenerateVariantOptions): Promise<string | undefined> => {
    const { sourceImageStoragePath, variationPrompt, aspectRatio, ttiModel, contextRefStoragePath, contextRefPrompt } = options;
    const momentKey = `${sectionId}:${momentId}`;
    if (isMomentGenerating(sectionId, momentId)) return;

    setMomentJobStatuses((prev) => new Map(prev).set(momentKey, { id: 'variant-pending', sectionId, momentId, bookId, userId: '', status: 'PENDING', createdAt: new Date().toISOString() }));

    try {
      const response = await apiFetch('/api/exports/section-image-variant/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId, sectionId, momentId, variationPrompt, sourceImageStoragePath, aspectRatio, ttiModel,
          ...(contextRefStoragePath && contextRefPrompt ? { contextRefStoragePath, contextRefPrompt } : {}),
        }),
      });
      const data = await response.json();
      if (data.success && data.jobId) {
        setMomentJobStatuses((prev) => new Map(prev).set(momentKey, { id: data.jobId, sectionId, momentId, bookId, userId: '', status: 'PENDING', createdAt: new Date().toISOString() }));
        subscribeToJob(data.jobId, sectionId, momentId);
        return data.jobId;
      }
    } catch (err) {
      setMomentJobStatuses((prev) => { const next = new Map(prev); next.delete(momentKey); return next; });
    }
  }, [bookId, isMomentGenerating, subscribeToJob]);

  const generateMaskingVariant = useCallback(async (sectionId: string, momentId: string, options: GenerateMaskingOptions): Promise<string | undefined> => {
    const { sourceImageStoragePath, maskBase64, maskingPrompt, editMode, aspectRatio, ttiModel } = options;
    const momentKey = `${sectionId}:${momentId}`;
    if (isMomentGenerating(sectionId, momentId)) return;

    setMomentJobStatuses((prev) => new Map(prev).set(momentKey, { id: 'masking-pending', sectionId, momentId, bookId, userId: '', status: 'PENDING', createdAt: new Date().toISOString() }));

    try {
      const response = await apiFetch('/api/exports/section-image-masking/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId, sectionId, momentId,
          sourceImageStoragePath, maskBase64, maskingPrompt, editMode, aspectRatio, ttiModel,
        }),
      });
      const data = await response.json();
      if (data.success && data.jobId) {
        setMomentJobStatuses((prev) => new Map(prev).set(momentKey, { id: data.jobId, sectionId, momentId, bookId, userId: '', status: 'PENDING', createdAt: new Date().toISOString() }));
        subscribeToJob(data.jobId, sectionId, momentId);
        return data.jobId;
      }
    } catch (err) {
      setMomentJobStatuses((prev) => { const next = new Map(prev); next.delete(momentKey); return next; });
    }
  }, [bookId, isMomentGenerating, subscribeToJob]);

  const waitForJobCompletion = useCallback((jobId: string, sectionId: string, momentId: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const supabase = createClient();
      const interval = setInterval(async () => {
        const res = await apiFetch(`/api/exports/${jobId}`);
        const data = await res.json();
        if (data.job?.status === 'COMPLETED') {
          clearInterval(interval);
          resolve(data.job.metadata?.image?.storage_path || '');
        } else if (data.job?.status === 'ERROR') {
          clearInterval(interval);
          reject(new Error(data.job.errorMessage));
        }
      }, 3000);
    });
  }, []);

  const generateAnimationVariants = useCallback((sectionId: string, momentId: string, options: GenerateAnimationVariantsOptions) => {
    const { sourceImageStoragePath, prompts, aspectRatio, ttiModel } = options;
    const momentKey = `${sectionId}:${momentId}`;

    (async () => {
      let currentPath = sourceImageStoragePath;
      for (const prompt of prompts) {
        try {
          const response = await apiFetch('/api/exports/section-image-variant/initiate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bookId, sectionId, momentId, variationPrompt: prompt, sourceImageStoragePath: currentPath, aspectRatio, ttiModel }),
          });
          const data = await response.json();
          currentPath = await waitForJobCompletion(data.jobId, sectionId, momentId);
        } catch (err) { break; }
      }
      checkExportHistory();
    })();
  }, [bookId, waitForJobCompletion, checkExportHistory]);

  const generateSingleAnimationStep = useCallback(async (sectionId: string, momentId: string, options: GenerateSingleStepOptions): Promise<AnimationStepResult> => {
    const { sourceImageStoragePath, prompt, aspectRatio, ttiModel } = options;
    const response = await apiFetch('/api/exports/section-image-variant/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, sectionId, momentId, variationPrompt: prompt, sourceImageStoragePath, aspectRatio, ttiModel }),
    });
    const data = await response.json();
    const storagePath = await waitForJobCompletion(data.jobId, sectionId, momentId);
    return { storagePath, signedUrl: '', jobId: data.jobId };
  }, [bookId, waitForJobCompletion]);

  // Resolve every section + moment MediaRef to a blob URL via the shared
  // cache. `imageUrl` (consumed by UI components as a plain string) is then
  // populated from the blob URL — no Railway egress flows even though the
  // surface contract is unchanged for `<img src={imageUrl}>` consumers.
  const allImageRefs = useMemo<MediaRef[]>(() => {
    const refs: MediaRef[] = [];
    for (const h of sectionsHistory) {
      if (h.mediaRef) refs.push(h.mediaRef);
    }
    return refs;
  }, [sectionsHistory]);
  const { urlMap: imageBlobUrlMap } = useGDriveMediaBatch(allImageRefs);

  const sectionStatuses: SectionImageStatus[] = useMemo(() => {
    return sections.map((section, index) => {
      const history = sectionsHistory.find((s) => s.sectionId === section.id);
      const blobUrl = history?.mediaRef
        ? imageBlobUrlMap.get(history.mediaRef.fileId)
        : undefined;
      return {
        sectionId: section.id, sectionName: section.name,
        hasImage: history?.hasImage || false,
        lastExport: history?.lastExport || null,
        mediaRef: history?.mediaRef || null,
        activeJob: history?.activeJob || null,
        sectionIndex: index, sectionTitle: section.name,
        // `imageUrl` carries the blob URL (preferred). Existing
        // `<img src={imageUrl}>` consumers transparently get egress-free
        // playback. Components that prefer the typed reference can read
        // `mediaRef` instead and render via `<GDriveImage>`.
        imageUrl: blobUrl,
        prompt: history?.lastExport?.prompt || undefined,
        generatedAt: history?.lastExport?.completedAt,
        isGenerating: isMomentGenerating(section.id, ''),
        expiresAt: history?.lastExport?.expiresAt || undefined,
      };
    });
  }, [sections, sectionsHistory, isMomentGenerating, imageBlobUrlMap]);

  const summary = useMemo(() => ({
    totalSections: sectionStatuses.length,
    sectionsWithImages: sectionStatuses.filter((s) => s.hasImage).length,
    sectionsProcessing: sectionStatuses.filter((s) => s.activeJob !== null).length,
  }), [sectionStatuses]);

  return {
    sectionStatuses, handleGenerateMoment, swapMomentImage, regenerateMomentPrompt, deleteMomentImage, deleteVariant,
    generateVariant, generateMaskingVariant, generateAnimationVariants, generateSingleAnimationStep,
    clearError, clearMomentError, isMomentGenerating, getMomentError,
    hasProtagonistImage: !!protagonistImageStoragePath,
    isAnyGenerating: Array.from(momentJobStatuses.values()).some((j) => j.status === 'PENDING' || j.status === 'PROCESSING'),
    refreshHistory: checkExportHistory, summary,
    waitForJobCompletion,
  };
}
