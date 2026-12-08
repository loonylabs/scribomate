/**
 * POST /api/exports/character-image-variant/initiate
 *
 * Initiates an asynchronous character image variant generation job.
 * Takes an existing character image as reference and applies a user-provided edit prompt
 * to create a variation (e.g., "change expression to angry").
 *
 * Mirrors the section-image-variant endpoint pattern but for character references.
 *
 * @since Character Variant Feature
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
import { createCharacterImageVariantRequestSchema, type CreateCharacterImageVariantRequestBody } from '@/lib/api/schemas/illustration.schemas';
import { buildCharacterVariationPrompt } from '@/lib/services/exports/variantPromptBuilder';

// Set max duration for API route (2 minutes)
export const maxDuration = 120;

// Context for variant generation
interface CharacterVariantContext {
  characterName: string;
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

    // Find the most recent COMPLETED character-image or character-image-variant job matching this storage path
    const { data: jobs, error: jobError } = await supabase
      .from('sys_jobs_export')
      .select('metadata')
      .in('export_type', ['character-image', 'character-image-variant'])
      .eq('book_id', bookId)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(200);

    if (jobError || !jobs?.length) {
      throw new Error('No completed image job found for source image');
    }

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
 * Background worker: Process character image variant generation job
 */
async function processCharacterVariantJob(
  jobId: string,
  userId: string,
  params: CreateCharacterImageVariantRequestBody,
  _context: CharacterVariantContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('[Character Image Variant] Job started', {
      context: 'processCharacterVariantJob',
      metadata: {
        jobId,
        characterId: params.characterId,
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

    // 2. Validate storage auth
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processCharacterVariantJob');
    if (storageAuth.aborted) return;

    // 3. Load source image as base64
    const sourceImage = await loadSourceImage(
      supabase,
      params.sourceImageStoragePath,
      params.bookId,
      userId,
      storageAuth.token
    );

    logger.info('[Character Image Variant] Source image loaded', {
      context: 'processCharacterVariantJob',
      metadata: { jobId, mimeType: sourceImage.mimeType },
    });

    // 4. Build variation prompt
    const fullPrompt = buildCharacterVariationPrompt(params.variationPrompt);

    // 5. Generate variant image
    const result = await generateImage(
      {
        prompt: fullPrompt,
        model: ttiPricing.middlewareModelId,
        referenceImages: [
          {
            base64: sourceImage.base64,
            mimeType: sourceImage.mimeType,
          },
        ],
        aspectRatio: params.aspectRatio || '1:1',
      },
      userId,
      params.bookId,
      `characters/${params.characterId}`,
      undefined,
      storageAuth.token || undefined,
      storageAuth.refreshCallback
    );

    // 6. Calculate cost and deduct credits
    // Variant generation always sends exactly 1 reference image (the source
    // image) — FLUX.2 charges its per-reference surcharge on that one ref.
    const fileSize = result.imageBase64 ? Buffer.from(result.imageBase64, 'base64').length : 0;
    const totalCostDollars = getTTICostDollars(
      effectiveTTIPerImageDollars(ttiPricing, 1),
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
      endpoint: '/api/exports/character-image-variant/initiate',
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
      character_id: params.characterId,
      aspect_ratio: params.aspectRatio || '1:1',
      variant_of: params.sourceImageStoragePath,
      variant_prompt: params.variationPrompt,
      ...(params.variantId ? { variant_id: params.variantId } : {}),
    } as any);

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

    logger.info('[Character Image Variant] Job completed', {
      context: 'processCharacterVariantJob',
      metadata: { jobId, processingDurationMs, creditsDeducted: usageResult.creditsDeducted },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Character Image Variant] Job failed', {
      context: 'processCharacterVariantJob',
      metadata: { jobId, error: errorMessage },
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}

/**
 * Export configuration for character image variants
 */
const characterVariantConfig: ExportConfig<CreateCharacterImageVariantRequestBody, CharacterVariantContext> = {
  exportType: 'character-image-variant',
  requestSchema: createCharacterImageVariantRequestSchema,
  logPrefix: '[Character Image Variant Export]',

  initialMetadata: (params) => ({
    image: {
      character_id: params.characterId,
      variant_of: params.sourceImageStoragePath,
      variant_prompt: params.variationPrompt,
      ...(params.variantId ? { variant_id: params.variantId } : {}),
    },
  }),

  // Canonical estimate path — shares the estimator with the worker.
  estimateCost: async (params, _context) =>
    estimateTTICredits({
      model: params.ttiModel ?? null,
      supabase: createExportServiceClient(),
      // Variant always sends exactly 1 reference image (the source).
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
    section_id: null, // Character images don't have a section
    export_type: 'character-image-variant',
  }),

  // Prevent concurrent variant generation for the same character
  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
  }),

  fetchContext: async (params, _userId, supabase) => {
    // Look up the character name from book_data
    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', params.bookId)
      .single();

    if (error || !book) {
      throw new Error('Book not found');
    }

    const bookData = book.book_data as any;
    const characters = bookData?.illustration?.characters || [];
    const character = characters.find((c: any) => c.id === params.characterId);

    return {
      characterName: character?.name || 'Unknown',
    };
  },

  processJob: async (jobId, userId, params, context) => {
    processCharacterVariantJob(jobId, userId, params, context).catch((err) => {
      logger.error('[Character Image Variant Export] Background worker error', {
        context: 'processJob',
        metadata: { jobId, error: err instanceof Error ? err.message : String(err) },
      });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    characterId: params.characterId,
    characterName: context.characterName,
    estimatedWaitMs: EXPORT_CONFIG.timeouts.characterImageVariant,
    message: 'Character image variant generation started',
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(characterVariantConfig);
  return orchestrator.handle(request);
}
