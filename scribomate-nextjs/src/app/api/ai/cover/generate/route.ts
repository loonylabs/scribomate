/**
 * POST /api/ai/cover/generate
 *
 * Generates a cover image via TTI using the ExportJobOrchestrator pattern.
 * Uses the cover prompt from GenerateCoverConceptUseCase.
 *
 * Flow:
 * 1. Validate request (bookId, coverPrompt)
 * 2. Create export job (PENDING)
 * 3. Fire-and-forget: TTI generation + storage upload
 * 4. Return jobId for polling
 *
 * The cover image is stored in Google Drive (via StorageAdapter) under the images folder.
 * and the cover data (URL, storagePath) is persisted in book_data.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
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
import { getTTICostDollars, effectiveTTIPerImageDollars } from '@/lib/tti/ttiQuota';
import { getDefaultTTIPricing, getTTIModelPricing, type TTIModelPricingInfo } from '@/lib/tti/ttiModelPricing';
import { estimateTTICredits } from '@/lib/quota/estimators';
import { logger } from '@/lib/logging';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { createBookDataRepository } from '@/repositories/book-data.repository';
import { loadThumbnailReferenceImages } from '@/lib/tti/thumbnailReferenceLoader';
import { buildStyleRefHeader } from '@/lib/tti/buildStyleRefHeader';
import { loadReferenceImage, buildCharacterRefHeader } from '@/lib/tti/referenceImageLoader';

// Set max duration for API route (3 minutes for TTI generation)
export const maxDuration = 180;

// Request parameters
interface CoverImageParams {
  bookId: string;
  coverPrompt: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  ttiModel?: string;
  styleReferenceIds?: string[];
  characterReferences?: Array<{ id: string; name: string; description: string; storagePath: string; type?: 'character' | 'moment' }>;
}

// Request validation schema
const CoverImageParamsSchema = z.object({
  bookId: z.string().uuid(),
  coverPrompt: z.string().min(10).max(2000),
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional().default('3:4'),
  ttiModel: z.string().optional(),
  styleReferenceIds: z.array(z.string()).max(1).optional(),
  characterReferences: z.array(z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    storagePath: z.string(),
    type: z.enum(['character', 'moment']).optional(),
  })).max(2).optional(),
});

/**
 * Background worker: Process cover image generation job
 */
async function processCoverImageJob(
  jobId: string,
  userId: string,
  params: CoverImageParams
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('[Cover Image] Job started', {
      context: 'processCoverImageJob',
      metadata: { jobId, bookId: params.bookId, promptLength: params.coverPrompt.length },
    });

    // 0. Resolve TTI model pricing
    let ttiPricing: TTIModelPricingInfo;
    if (params.ttiModel) {
      ttiPricing = await getTTIModelPricing(supabase, params.ttiModel);
    } else {
      ttiPricing = await getDefaultTTIPricing(supabase);
    }

    // 1. Mark PROCESSING
    await markJobProcessing(supabase, jobId);

    // 2. Validate storage auth
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processCoverImageJob');
    if (storageAuth.aborted) return;

    // 3. Load reference images (style refs + character refs) — same pattern as thumbnail
    let styleRefImages: Array<{ base64: string; mimeType: string }> = [];
    let charRefImages: Array<{ base64: string; mimeType: string }> = [];

    if (params.styleReferenceIds?.length) {
      styleRefImages = await loadThumbnailReferenceImages(params.styleReferenceIds);
      if (styleRefImages.length > 0) {
        logger.info('[Cover Image] Loaded style references', {
          context: 'processCoverImageJob',
          metadata: { jobId, refIds: params.styleReferenceIds, loadedCount: styleRefImages.length },
        });
      }
    }

    if (params.characterReferences?.length) {
      for (const charRef of params.characterReferences) {
        const charImage = await loadReferenceImage(supabase, charRef.id, params.bookId, charRef.storagePath, storageAuth.token, charRef.type || 'character', userId);
        charRefImages.push(charImage);
      }
      logger.info('[Cover Image] Loaded character references', {
        context: 'processCoverImageJob',
        metadata: { jobId, refNames: params.characterReferences.map((c) => c.name), loadedCount: charRefImages.length },
      });
    }

    // 4. Build final prompt with headers
    const promptParts: string[] = [];

    if (styleRefImages.length > 0) {
      promptParts.push(buildStyleRefHeader(styleRefImages.length));
    }

    if (params.characterReferences?.length && charRefImages.length > 0) {
      promptParts.push(buildCharacterRefHeader(params.characterReferences, styleRefImages.length));
    }

    promptParts.push(params.coverPrompt);
    const finalPrompt = promptParts.join('\n\n').trim();

    const allRefImages = [...styleRefImages, ...charRefImages];

    // 5. Generate cover image via TTI
    const result = await generateImage(
      {
        prompt: finalPrompt,
        model: ttiPricing.middlewareModelId,
        aspectRatio: params.aspectRatio,
        ...(allRefImages.length > 0 && {
          referenceImages: allRefImages.map((img) => ({ base64: img.base64, mimeType: img.mimeType })),
        }),
      },
      userId,
      params.bookId,
      'covers', // Subfolder for cover images
      undefined,
      storageAuth.token || undefined,
      storageAuth.refreshCallback
    );

    const fileSize = result.imageBase64 ? Buffer.from(result.imageBase64, 'base64').length : 0;

    // 6. Calculate cost and deduct credits (model + reference-aware pricing)
    // allRefImages = style + character refs actually sent — exact count for
    // FLUX.2's per-reference surcharge.
    const totalCostDollars = getTTICostDollars(
      effectiveTTIPerImageDollars(ttiPricing, allRefImages.length),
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
      endpoint: '/api/ai/cover/generate',
      module: 'Export Studio',
      action: 'Image Generate',
    });

    logger.info('[Cover Image] Credits deducted', {
      context: 'processCoverImageJob',
      metadata: { jobId, creditsDeducted: usageResult.creditsDeducted },
    });

    // 7. Build metadata
    let metadata: ExportJobMetadata = createImageMetadata({
      width: 2560,
      height: 1600,
      format: 'png',
      prompt: params.coverPrompt,
      model: ttiPricing.dbModelName,
      storage_path: result.storagePath,
      aspect_ratio: params.aspectRatio,
    });

    if (result.storageRef) {
      metadata = setStorageRef(metadata, result.storageRef);
    }

    // 8. Mark COMPLETED
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata,
    });

    // 9. Persist cover data in book_data.illustration.momentLayout.epubLayout
    try {
      const bookDataRepo = createBookDataRepository(supabase);
      await bookDataRepo.updateBookData(params.bookId, (current) => {
        const illustration = (current.illustration || {}) as Record<string, unknown>;
        const momentLayout = (illustration.momentLayout || {}) as Record<string, unknown>;
        const epubLayout = (momentLayout.epubLayout || {}) as Record<string, unknown>;

        return {
          ...current,
          illustration: {
            ...illustration,
            momentLayout: {
              ...momentLayout,
              epubLayout: {
                ...epubLayout,
                coverImageUrl: result.signedUrl,
                coverImageStoragePath: result.storagePath,
                coverImageProvider: result.storageRef?.provider,
                updatedAt: new Date().toISOString(),
              },
            },
          },
        };
      });

      logger.info('[Cover Image] book_data cover updated', {
        context: 'processCoverImageJob',
        metadata: { jobId, bookId: params.bookId },
      });
    } catch (bookDataError) {
      // Non-fatal: job is COMPLETED, frontend can still sync via polling
      logger.error('[Cover Image] Failed to update book_data cover', {
        context: 'processCoverImageJob',
        metadata: { jobId, error: bookDataError instanceof Error ? bookDataError.message : 'Unknown' },
      });
    }

    logger.info('[Cover Image] Job completed', {
      context: 'processCoverImageJob',
      metadata: { jobId, processingDurationMs },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Cover Image] Job failed', {
      context: 'processCoverImageJob',
      metadata: { jobId, error: errorMessage },
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}

/**
 * Export configuration for cover images
 */
const coverImageConfig: ExportConfig<CoverImageParams> = {
  exportType: 'cover-image' as 'section-image', // Reuse section-image type (both are image exports)
  requestSchema: CoverImageParamsSchema,
  logPrefix: '[Cover Image Export]',

  initialMetadata: () => createImageMetadata({ format: 'png' }),

  estimateCost: async (params, _context) =>
    estimateTTICredits({
      model: params.ttiModel ?? null,
      supabase: createExportServiceClient(),
      // Floor for FLUX.2 reference pricing — worker deducts the exact count.
      referenceImageCount:
        (params.styleReferenceIds?.length ?? 0) + (params.characterReferences?.length ?? 0),
    }),

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'section-image', // Reuse existing export type for image generation
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'section-image',
    // Cover images: filter by metadata.image.is_cover = true
    // For simplicity, we don't enforce duplicate prevention for covers
    // (users should be able to regenerate freely)
  }),

  processJob: async (jobId, userId, params) => {
    processCoverImageJob(jobId, userId, params).catch((err) => {
      logger.error('[Cover Image Export] Background worker error', {
        context: 'processJob',
        metadata: { jobId, error: err instanceof Error ? err.message : String(err) },
      });
    });
  },

  buildResponse: (jobId, params) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    bookId: params.bookId,
    estimatedWaitMs: 30000, // ~30s for TTI generation
    message: 'Cover image generation started',
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(coverImageConfig);
  return orchestrator.handle(request);
}
