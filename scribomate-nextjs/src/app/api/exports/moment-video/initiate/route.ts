/**
 * POST /api/exports/moment-video/initiate
 *
 * Initiates an asynchronous video export job for a moment.
 * Uses Google Veo for video generation with optional reference image (image-to-video).
 *
 * Prerequisites:
 * - Optimized prompt must be provided (from generate-prompt endpoint)
 * - Optional reference image (moment image to animate)
 *
 * @since TTV Integration v1.0
 */

import { NextRequest } from 'next/server';
import {
  ExportJobOrchestrator,
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
  type ExportConfig,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createVideoMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { generateVideo, loadMomentImage } from '@/lib/ttv/ttvService';
import { getTTVCostDollars } from '@/lib/ttv/ttvQuota';
import { estimateTTVCredits } from '@/lib/quota/estimators';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import {
  initiateMomentVideoRequestSchema,
  type InitiateMomentVideoRequestBody,
} from '@/lib/api/schemas/video.schemas';
import {
  TTV_DEFAULT_MODEL,
  TTV_DEFAULT_DURATION,
  TTV_DEFAULT_ASPECT_RATIO,
  type VeoModel,
  type VideoDuration,
  type VideoAspectRatio,
} from '@/lib/ttv/types';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';

// Set max duration for API route (3 minutes for video generation)
export const maxDuration = 180;

// Context for moment video generation
interface MomentVideoContext {
  sectionName: string;
}

/**
 * Background worker: Process moment video export job
 */
async function processMomentVideoJob(
  jobId: string,
  userId: string,
  params: InitiateMomentVideoRequestBody,
  context: MomentVideoContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    const isDryRun = params.dry === true;
    const model = (params.model || TTV_DEFAULT_MODEL) as VeoModel;
    const duration = (params.duration || TTV_DEFAULT_DURATION) as VideoDuration;
    const aspectRatio = (params.aspectRatio || TTV_DEFAULT_ASPECT_RATIO) as VideoAspectRatio;

    logger.info(`[Video Exports] Job started${isDryRun ? ' (DRY RUN)' : ''}`, {
      context: 'processMomentVideoJob',
      metadata: {
        jobId,
        sectionId: params.sectionId,
        momentId: params.momentId,
        model,
        duration,
        hasReferenceImage: !!params.referenceImagePath,
        dryRun: isDryRun,
      },
    });

    // 1. Update job → PROCESSING
    await markJobProcessing(supabase, jobId);

    // 2. Fetch job metadata for auth token (GDSA-04)
    const { data: job } = await supabase
      .from('sys_jobs_export')
      .select('metadata')
      .eq('id', jobId)
      .single();

    // Validate storage auth (Google Drive token check before expensive AI operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processMomentVideoJob');
    if (storageAuth.aborted) return;

    // 3. Load reference image if provided (for image-to-video)
    let referenceImage: { base64: string; mimeType: string } | undefined;
    if (params.referenceImagePath) {
      try {
        referenceImage = await loadMomentImage(
          supabase,
          params.referenceImagePath,
          params.bookId,
          params.sectionId,
          params.momentId,
          storageAuth.token
        );
        logger.info('[Video Exports] Loaded reference image', {
          context: 'processMomentVideoJob',
          metadata: { jobId, referenceImagePath: params.referenceImagePath },
        });
      } catch (loadError) {
        logger.warn('[Video Exports] Failed to load reference image, continuing without', {
          context: 'processMomentVideoJob',
          metadata: {
            jobId,
            referenceImagePath: params.referenceImagePath,
            error: loadError instanceof Error ? loadError.message : 'Unknown',
          },
        });
        // Continue without reference image
      }
    }

    // 3. Generate video
    const result = await generateVideo(
      {
        prompt: params.prompt,
        model,
        duration,
        aspectRatio,
        referenceImage,
        generateAudio: params.generateAudio ?? false,
        dry: isDryRun,
      },
      userId,
      params.bookId,
      params.sectionId,
      params.momentId,
      storageAuth.token || undefined // Pass auth token for Google Drive storage (GDSA-04)
    );

    // 4. Handle dry run vs normal completion
    if (isDryRun) {
      logger.info('[Video Exports] Dry run completed - prompt validated', {
        context: 'processMomentVideoJob',
        metadata: {
          jobId,
          promptLength: params.prompt.length,
          prompt: params.prompt,
        },
      });

      const processingDurationMs = Date.now() - startTime;

      // Build metadata with storage reference (dry run)
      // Start with existing metadata (contains encrypted tokens from job creation)
      const existingMetadata = (job?.metadata as ExportJobMetadata) || {};

      const baseMetadata = createVideoMetadata({
        duration_seconds: duration,
        format: 'mp4',
        aspect_ratio: aspectRatio,
        model: model + ' (DRY RUN)',
        prompt: params.prompt,
        reference_image_path: params.referenceImagePath,
        storage_path: result.storagePath,
        moment_id: params.momentId,
        section_id: params.sectionId,
        has_audio: params.generateAudio ?? false,
      });

      // Merge with existing metadata (preserves tokens) and add storage reference (GDSA-04)
      let metadata: ExportJobMetadata = {
        ...existingMetadata,
        ...baseMetadata,
      };

      if (result.storageRef) {
        metadata = setStorageRef(metadata, result.storageRef);
      }

      await markJobCompleted(supabase, jobId, {
        file_size_bytes: 0,
        processing_duration_ms: processingDurationMs,
        credits_deducted: 0,
        cost_dollars: 0,
        metadata,
      });

      logger.info('[Video Exports] Dry run job completed', {
        context: 'processMomentVideoJob',
        metadata: { jobId, processingDurationMs, dryRun: true },
      });
      return;
    }

    // Normal mode: File size not needed (optional field)
    const fileSize = 0; // Video file size not tracked (optional)

    // 5. Calculate TTV cost and deduct credits — same estimator the route's
    //    pre-flight estimateCost used (drift-test enforces parity).
    const totalCostDollars = getTTVCostDollars(result.durationSeconds);
    const creditsToDeduct = estimateTTVCredits({
      durationSeconds: result.durationSeconds as VideoDuration,
    });

    const usageLogger = new UsageLoggerService(supabase);
    const usageResult = await usageLogger.logUsageAndDeductCredits({
      userId,
      bookId: params.bookId,
      operationType: 'video_gen',
      modelName: result.usage.modelId,
      inputTokens: 0,
      outputTokens: 0,
      costDollars: totalCostDollars,
      provider: 'vertex',
      endpoint: '/api/exports/moment-video/initiate',
      module: 'System',
      action: 'Video Generate',
    });

    logger.info('[Video Exports] Credits deducted', {
      context: 'processMomentVideoJob',
      metadata: {
        jobId,
        creditsDeducted: usageResult.creditsDeducted,
        expectedCredits: creditsToDeduct,
        durationSeconds: result.durationSeconds,
      },
    });

    // 6. Build metadata with storage reference (GDSA-04)
    // Start with existing metadata (contains encrypted tokens from job creation)
    const existingMetadata = (job?.metadata as ExportJobMetadata) || {};

    const baseMetadata = createVideoMetadata({
      duration_seconds: result.durationSeconds,
      format: 'mp4',
      aspect_ratio: aspectRatio,
      model: result.usage.modelId,
      prompt: params.prompt,
      reference_image_path: params.referenceImagePath,
      storage_path: result.storagePath,
      moment_id: params.momentId,
      section_id: params.sectionId,
      has_audio: params.generateAudio ?? false,
    });

    // Merge with existing metadata (preserves tokens) and add storage reference (GDSA-04)
    let metadata: ExportJobMetadata = {
      ...existingMetadata,
      ...baseMetadata,
    };

    if (result.storageRef) {
      metadata = setStorageRef(metadata, result.storageRef);
    }

    // 7. Update job → COMPLETED
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata,
    });

    logger.info('[Video Exports] Job completed', {
      context: 'processMomentVideoJob',
      metadata: {
        jobId,
        processingDurationMs,
        durationSeconds: result.durationSeconds,
        fileSize,
      },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Video Exports] Job failed', {
      context: 'processMomentVideoJob',
      metadata: { jobId, error: errorMessage },
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}

/**
 * Export configuration for moment videos
 */
const momentVideoConfig: ExportConfig<InitiateMomentVideoRequestBody, MomentVideoContext> = {
  exportType: 'moment-video',
  requestSchema: initiateMomentVideoRequestSchema,
  logPrefix: '[Moment Video Export]',

  // Model access validation (before job creation)
  preValidation: async (params, userId) => {
    const model = params.model || TTV_DEFAULT_MODEL;
    try {
      await validateModelAccess(model, userId);
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Model access denied' };
    }
    return { valid: true };
  },

  estimateCost: (params) =>
    estimateTTVCredits({
      durationSeconds: (params.duration || TTV_DEFAULT_DURATION) as VideoDuration,
    }),

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
    export_type: 'moment-video',
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
    export_type: 'moment-video',
    // Note: We use metadata for moment_id, but can't filter by JSONB in duplicateFilters
    // We allow one video job per section at a time
  }),

  fetchContext: async (params, userId, supabase) => {
    const { data: section, error } = await supabase
      .from('cnt_book_sections')
      .select('name')
      .eq('id', params.sectionId)
      .single();

    if (error || !section) {
      throw new Error('Section not found');
    }

    return {
      sectionName: section.name,
    };
  },

  processJob: async (jobId, userId, params, context) => {
    processMomentVideoJob(jobId, userId, params, context).catch((err) => {
      logger.error('[Moment Video Export] Background worker error', {
        context: 'processJob',
        metadata: { jobId, error: err instanceof Error ? err.message : String(err) },
      });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    sectionId: params.sectionId,
    sectionName: context.sectionName,
    momentId: params.momentId,
    estimatedWaitMs: params.dry ? 1000 : EXPORT_CONFIG.timeouts.momentVideo,
    message: params.dry
      ? 'Dry run - validating prompt (no API call)'
      : 'Moment video generation started',
    dryRun: params.dry === true,
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  const orchestrator = new ExportJobOrchestrator(momentVideoConfig);
  return orchestrator.handle(request);
}
