/**
 * POST /api/exports/section-image-variant/initiate
 *
 * Initiates an asynchronous image variant generation job.
 * Takes an existing moment image as reference and applies a user-provided edit prompt
 * to create a variation (e.g., "make the boy look angry").
 *
 * The source image is sent as a reference image to the TTI model along with
 * the user's variation prompt. No LLM preprocessing needed.
 *
 * @since Image Variant Feature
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
import { getTTICostDollars, effectiveTTIPerImageDollars } from '@/lib/tti/ttiQuota';
import { getTTIModelPricing, getDefaultTTIPricing, type TTIModelPricingInfo } from '@/lib/tti/ttiModelPricing';
import { estimateTTICredits } from '@/lib/quota/estimators';
import { logger } from '@/lib/logging';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { readStorageConfig } from '@/lib/storage/config';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { createImageVariantRequestSchema, type CreateImageVariantRequestBody } from '@/lib/api/schemas/illustration.schemas';
import { buildMomentVariationPrompt } from '@/lib/services/exports/variantPromptBuilder';

// Set max duration for API route (2 minutes)
export const maxDuration = 120;

// Context for variant generation (fetched during orchestration)
interface VariantContext {
  sectionName: string;
}

/**
 * Load an image from storage as base64 (for use as reference image).
 * Google Drive only (Supabase storage was removed).
 */
async function loadSourceImage(
  supabase: ReturnType<typeof createExportServiceClient>,
  storagePath: string,
  bookId: string,
  userId: string,
  authToken?: string | null
): Promise<{ base64: string; mimeType: string }> {
  const { provider: storageProvider } = readStorageConfig();

  let imageData: Blob;

  if (storageProvider === 'google_drive') {
    if (!authToken) {
      throw new Error('Google Drive storage requires auth token');
    }

    // Find the most recent COMPLETED section-image or section-image-variant job matching this storage path
    const { data: jobs, error: jobError } = await supabase
      .from('sys_jobs_export')
      .select('metadata')
      // Source is always a moment image; context ref (loaded via same helper) may be a moment OR character image.
      .in('export_type', ['section-image', 'section-image-variant', 'section-image-masking', 'character-image', 'character-image-variant'])
      .eq('book_id', bookId)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(200);

    if (jobError || !jobs?.length) {
      throw new Error('No completed image job found for source image');
    }

    // Find job with matching storage_path in metadata
    const matchingJob = jobs.find((j) => {
      const meta = j.metadata as any;
      return meta?.image?.storage_path === storagePath;
    });

    if (!matchingJob) {
      throw new Error(`No completed job found for source image path: ${storagePath}`);
    }

    const storageMeta = (matchingJob.metadata as ExportJobMetadata)?.storage;
    if (!storageMeta || !storageMeta.id) {
      throw new Error('Source image job has no storage reference');
    }

    // Download from Google Drive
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
 * Background worker: Process image variant generation job
 */
async function processVariantJob(
  jobId: string,
  userId: string,
  params: CreateImageVariantRequestBody,
  _context: VariantContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('[Image Variant] Job started', {
      context: 'processVariantJob',
      metadata: {
        jobId,
        momentId: params.momentId,
        sourceImage: params.sourceImageStoragePath,
        variationPrompt: params.variationPrompt.substring(0, 100),
      },
    });

    // 0. Resolve TTI model pricing
    let ttiPricing: TTIModelPricingInfo;
    if (params.ttiModel) {
      ttiPricing = await getTTIModelPricing(supabase, params.ttiModel);
    } else {
      ttiPricing = await getDefaultTTIPricing(supabase);
    }

    // 1. Mark job as processing
    await markJobProcessing(supabase, jobId);

    // 2. Validate storage auth (Google Drive token check before expensive AI operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processVariantJob');
    if (storageAuth.aborted) return;

    // 3. Load source image as base64
    const sourceImage = await loadSourceImage(
      supabase,
      params.sourceImageStoragePath,
      params.bookId,
      userId,
      storageAuth.token
    );

    logger.info('[Image Variant] Source image loaded', {
      context: 'processVariantJob',
      metadata: { jobId, mimeType: sourceImage.mimeType },
    });

    // 3b. Load context reference image if provided
    let contextRefImage: { base64: string; mimeType: string } | null = null;
    if (params.contextRefStoragePath && params.contextRefPrompt) {
      contextRefImage = await loadSourceImage(
        supabase,
        params.contextRefStoragePath,
        params.bookId,
        userId,
        storageAuth.token
      );
      logger.info('[Image Variant] Context reference image loaded', {
        context: 'processVariantJob',
        metadata: { jobId, mimeType: contextRefImage.mimeType },
      });
    }

    // 4. Build variation prompt (with optional context ref)
    const fullPrompt = buildMomentVariationPrompt(params.variationPrompt, !!params.contextRefPrompt);

    // 5. Generate variant image — source image is FIRST, context ref is SECOND (if present)
    const referenceImages: Array<{ base64: string; mimeType: string }> = [
      { base64: sourceImage.base64, mimeType: sourceImage.mimeType },
    ];
    if (contextRefImage) {
      referenceImages.push({ base64: contextRefImage.base64, mimeType: contextRefImage.mimeType });
    }

    const result = await generateImage(
      {
        prompt: fullPrompt,
        model: ttiPricing.middlewareModelId,
        referenceImages,
        aspectRatio: params.aspectRatio || '1:1',
      },
      userId,
      params.bookId,
      `moments/${params.momentId}`, // Same subfolder as regular moment images
      undefined,
      storageAuth.token || undefined,
      storageAuth.refreshCallback
    );

    // 6. Calculate cost and deduct credits (model + reference-aware pricing)
    // referenceImages = source image (+ optional context ref) — the exact set
    // sent to the provider, so FLUX.2's per-reference surcharge is precise.
    const fileSize = result.imageBase64 ? Buffer.from(result.imageBase64, 'base64').length : 0;
    const totalCostDollars = getTTICostDollars(
      effectiveTTIPerImageDollars(ttiPricing, referenceImages.length),
    );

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
      endpoint: '/api/exports/section-image-variant/initiate',
      module: 'Export Studio',
      action: 'Image Generate',
    });

    // 7. Build metadata with variant tracking
    let metadata: ExportJobMetadata = createImageMetadata({
      width: 1024,
      height: 1024,
      format: 'png',
      prompt: params.variationPrompt,
      model: ttiPricing.dbModelName,
      storage_path: result.storagePath,
      moment_id: params.momentId,
      aspect_ratio: params.aspectRatio || '1:1',
      variant_of: params.sourceImageStoragePath,
      variant_prompt: params.variationPrompt,
    });

    if (result.storageRef) {
      metadata = setStorageRef(metadata, result.storageRef);
    }

    // 8. Complete job
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata,
    });

    logger.info('[Image Variant] Job completed', {
      context: 'processVariantJob',
      metadata: { jobId, processingDurationMs, creditsDeducted: usageResult.creditsDeducted },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Image Variant] Job failed', {
      context: 'processVariantJob',
      metadata: { jobId, error: errorMessage },
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}

/**
 * Export configuration for image variants
 */
const variantConfig: ExportConfig<CreateImageVariantRequestBody, VariantContext> = {
  exportType: 'section-image-variant',
  requestSchema: createImageVariantRequestSchema,
  logPrefix: '[Image Variant Export]',

  initialMetadata: (params) => ({
    image: {
      moment_id: params.momentId,
      section_id: params.sectionId,
      variant_of: params.sourceImageStoragePath,
      variant_prompt: params.variationPrompt,
    },
  }),

  estimateCost: async (params, _context) =>
    estimateTTICredits({
      model: params.ttiModel ?? null,
      supabase: createExportServiceClient(),
      // Floor: source image (1). A context ref may add a 2nd in the worker,
      // which performs the exact FLUX.2 reference-aware deduction.
      referenceImageCount: 1,
    }),

  // Model access validation (before job creation)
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
    export_type: 'section-image-variant',
  }),

  // Prevent concurrent variant generation for the same moment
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
    processVariantJob(jobId, userId, params, context).catch((err) => {
      logger.error('[Image Variant Export] Background worker error', {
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
    estimatedWaitMs: EXPORT_CONFIG.timeouts.sectionImageVariant,
    message: 'Image variant generation started',
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(variantConfig);
  return orchestrator.handle(request);
}
