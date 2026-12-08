/**
 * POST /api/exports/section-image-masking/initiate
 *
 * Initiates an asynchronous image masking/inpainting job.
 * Takes an existing moment image as the base, a user-drawn mask, and a prompt
 * describing what should be generated in the masked area.
 *
 * Uses the imagen-capability model exclusively (only model supporting mask-based
 * inpainting via Vertex AI). The editMode defaults to 'inpainting-insert'
 * (fill masked area with new content described by the prompt).
 *
 * Mask semantics: white pixels = regenerate, black pixels = preserve.
 *
 * @since Masking Feature (tti-middleware v1.10.0)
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
import { createImageMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { generateImage } from '@/lib/tti/ttiService';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { getTTICostDollars } from '@/lib/tti/ttiQuota';
import { getTTIModelPricing, type TTIModelPricingInfo } from '@/lib/tti/ttiModelPricing';
import { estimateTTICredits } from '@/lib/quota/estimators';
import { logger } from '@/lib/logging';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { readStorageConfig } from '@/lib/storage/config';
import { createImageMaskingRequestSchema, type CreateImageMaskingRequestBody } from '@/lib/api/schemas/illustration.schemas';
import { validateModelAccess } from '@/lib/api/validateModelAccess';

// Set max duration for API route (2 minutes)
export const maxDuration = 120;

/** Fallback model when no ttiModel is specified in the request */
const DEFAULT_MASKING_MODEL = 'imagen-capability';

interface MaskingContext {
  sectionName: string;
}

/**
 * Load an image from storage as base64.
 * Mirrors the same logic as section-image-variant/initiate.
 */
async function loadSourceImage(
  supabase: ReturnType<typeof createExportServiceClient>,
  storagePath: string,
  bookId: string,
  _userId: string,
  authToken?: string | null
): Promise<{ base64: string; mimeType: string }> {
  const { provider: storageProvider } = readStorageConfig();

  let imageData: Blob;

  if (storageProvider === 'google_drive') {
    if (!authToken) {
      throw new Error('Google Drive storage requires auth token');
    }

    const { data: jobs, error: jobError } = await supabase
      .from('sys_jobs_export')
      .select('metadata')
      .in('export_type', ['section-image', 'section-image-variant', 'section-image-masking', 'character-image', 'character-image-variant'])
      .eq('book_id', bookId)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(200);

    if (jobError || !jobs?.length) {
      throw new Error('No completed image job found for source image');
    }

    const matchingJob = jobs.find((j) => {
      const meta = j.metadata as Record<string, unknown>;
      return (meta?.image as Record<string, unknown>)?.storage_path === storagePath;
    });

    if (!matchingJob) {
      throw new Error(`No completed job found for source image path: ${storagePath}`);
    }

    const storageMeta = (matchingJob.metadata as ExportJobMetadata)?.storage;
    if (!storageMeta || !storageMeta.id) {
      throw new Error('Source image job has no storage reference');
    }

    const { google } = await import('googleapis');
    const oauth2Client = new google.auth.OAuth2();
    oauth2Client.setCredentials({ access_token: authToken });

    const drive = google.drive({ version: 'v3', auth: oauth2Client });
    const response = await drive.files.get(
      { fileId: storageMeta.id, alt: 'media' },
      { responseType: 'arraybuffer' }
    );

    if (!response.data) {
      throw new Error('No data returned from Google Drive');
    }

    imageData = new Blob([response.data as ArrayBuffer]);
  } else {
    throw new Error(`Unsupported storage provider: ${storageProvider}. Only google_drive is supported.`);
  }

  const arrayBuffer = await imageData.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');

  const extension = storagePath.split('.').pop()?.toLowerCase();
  const mimeType = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : 'image/png';

  return { base64, mimeType };
}

/**
 * Background worker: process image masking/inpainting job
 */
async function processMaskingJob(
  jobId: string,
  userId: string,
  params: CreateImageMaskingRequestBody,
  _context: MaskingContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('[Image Masking] Job started', {
      context: 'processMaskingJob',
      metadata: {
        jobId,
        momentId: params.momentId,
        sourceImage: params.sourceImageStoragePath,
        promptPreview: params.maskingPrompt.substring(0, 100),
      },
    });

    // 0. Resolve pricing from cfg_models (ttiModel from request or default)
    const modelName = params.ttiModel || DEFAULT_MASKING_MODEL;
    let ttiPricing: TTIModelPricingInfo;
    try {
      ttiPricing = await getTTIModelPricing(supabase, modelName);
    } catch {
      // Fallback if model not yet in cfg_models
      ttiPricing = { middlewareModelId: DEFAULT_MASKING_MODEL, perImageDollars: 0.04, dbModelName: modelName };
    }

    // 1. Mark job as processing
    await markJobProcessing(supabase, jobId);

    // 2. Validate storage auth
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processMaskingJob');
    if (storageAuth.aborted) return;

    // 3. Load source image as base64 (becomes the baseImage for inpainting)
    const sourceImage = await loadSourceImage(
      supabase,
      params.sourceImageStoragePath,
      params.bookId,
      userId,
      storageAuth.token
    );

    logger.info('[Image Masking] Source image loaded', {
      context: 'processMaskingJob',
      metadata: { jobId, mimeType: sourceImage.mimeType },
    });

    // 4. Generate inpainted image
    // baseImage = source to edit, maskImage = user-drawn mask from frontend
    const result = await generateImage(
      {
        prompt: params.maskingPrompt,
        model: ttiPricing.middlewareModelId,
        aspectRatio: params.aspectRatio || '1:1',
        baseImage: { base64: sourceImage.base64, mimeType: sourceImage.mimeType },
        maskImage: { base64: params.maskBase64, mimeType: params.maskMimeType },
        editMode: params.editMode,
        ...(params.maskDilation !== undefined ? { maskDilation: params.maskDilation } : {}),
      },
      userId,
      params.bookId,
      `moments/${params.momentId}`,
      undefined,
      storageAuth.token || undefined,
      storageAuth.refreshCallback
    );

    // 5. Calculate cost and deduct credits
    const fileSize = result.imageBase64 ? Buffer.from(result.imageBase64, 'base64').length : 0;
    const totalCostDollars = getTTICostDollars(ttiPricing.perImageDollars);

    const usageLogger = new UsageLoggerService(supabase);
    const usageResult = await usageLogger.logUsageAndDeductCredits({
      userId,
      bookId: params.bookId,
      operationType: 'image_gen',
      modelName: ttiPricing.dbModelName,
      inputTokens: 0,
      outputTokens: 0,
      costDollars: totalCostDollars,
      provider: 'vertex',
      endpoint: '/api/exports/section-image-masking/initiate',
      module: 'Export Studio',
      action: 'Image Generate',
    });

    // 6. Build metadata
    let metadata: ExportJobMetadata = createImageMetadata({
      width: 1024,
      height: 1024,
      format: 'png',
      prompt: params.maskingPrompt,
      model: ttiPricing.dbModelName,
      storage_path: result.storagePath,
      moment_id: params.momentId,
      aspect_ratio: params.aspectRatio || '1:1',
      variant_of: params.sourceImageStoragePath,
      variant_prompt: params.maskingPrompt,
    });

    if (result.storageRef) {
      metadata = setStorageRef(metadata, result.storageRef);
    }

    // 7. Complete job
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata,
    });

    logger.info('[Image Masking] Job completed', {
      context: 'processMaskingJob',
      metadata: { jobId, processingDurationMs, creditsDeducted: usageResult.creditsDeducted },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Image Masking] Job failed', {
      context: 'processMaskingJob',
      metadata: { jobId, error: errorMessage },
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}

const maskingConfig: ExportConfig<CreateImageMaskingRequestBody, MaskingContext> = {
  exportType: 'section-image-masking',
  requestSchema: createImageMaskingRequestSchema,
  logPrefix: '[Image Masking Export]',

  initialMetadata: (params) => ({
    image: {
      moment_id: params.momentId,
      section_id: params.sectionId,
      variant_of: params.sourceImageStoragePath,
      variant_prompt: params.maskingPrompt,
    },
  }),

  estimateCost: async (params, _context) =>
    estimateTTICredits({
      model: params.ttiModel ?? null,
      supabase: createExportServiceClient(),
    }),

  preValidation: async (params, userId) => {
    if (params.ttiModel) {
      try {
        await validateModelAccess(params.ttiModel, userId);
      } catch (error) {
        return { valid: false, error: error instanceof Error ? error.message : 'Model access denied' };
      }
    }
    return { valid: true };
  },

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
    export_type: 'section-image-masking',
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
  }),

  fetchContext: async (params, _userId, supabase) => {
    const { data: section, error } = await supabase
      .from('cnt_book_sections')
      .select('name')
      .eq('id', params.sectionId)
      .single();

    if (error || !section) {
      throw new Error('Section not found');
    }

    return { sectionName: section.name };
  },

  processJob: async (jobId, userId, params, context) => {
    processMaskingJob(jobId, userId, params, context).catch((err) => {
      logger.error('[Image Masking Export] Background worker error', {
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
    estimatedWaitMs: EXPORT_CONFIG.timeouts.sectionImageMasking,
    message: 'Image masking generation started',
  }),
};

export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(maskingConfig);
  return orchestrator.handle(request);
}
