/**
 * Worker + types for the character-image export job. Lives outside route.ts
 * because Next.js 16 rejects non-handler exports from route files. Imported
 * by:
 *   - the route's own processJob callback (in route.ts)
 *   - IllustratedBookLitePipelineOrchestrator
 *   - unit test fixture
 */

import {
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createImageMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { generateImage } from '@/lib/tti/ttiService';
import { getTTICostDollars, effectiveTTIPerImageDollars } from '@/lib/tti/ttiQuota';
import { getTTIModelPricing, getDefaultTTIPricing, type TTIModelPricingInfo } from '@/lib/tti/ttiModelPricing';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import { loadStyleReferenceImages } from '@/lib/tti/styleReferenceLoader';
import { buildStyleRefHeader } from '@/lib/tti/buildStyleRefHeader';
import { buildCharacterIdentityPrompt } from '@/lib/services/exports/variantPromptBuilder';
import { loadReferenceImage } from '@/lib/tti/referenceImageLoader';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { createBookDataRepository } from '@/repositories/book-data.repository';

export interface CharacterImageParams {
  bookId: string;
  characterId: string;
  /** Optional outfit ID for multi-outfit support */
  variantId?: string;
  characterName: string;
  visualDescription: string;
  /** Optional style reference image IDs for visual style guidance (max 1) */
  styleReferenceIds?: string[];
  /** Optional character identity reference image storage path (for outfits/consistency) */
  characterReferenceStoragePath?: string;
  /**
   * Optimized prompt from /api/ai/illustration/generate-character-prompt.
   * Required — the LLM preprocessing step (with quota tracking) must happen
   * before initiating image generation.
   */
  optimizedPrompt: string;
  /** Optional: world ID for shared entity-level storage (series characters) */
  worldId?: string;
  /** Optional: entity ID for saving to cnt_entities.image_data (series characters) */
  entityId?: string;
  /** Optional: TTI model name from cfg_models (e.g., 'gemini-3.1-flash-image') */
  ttiModel?: string;
}

export interface CharacterImageContext {
  bookTitle: string;
}

/**
 * Background worker: Process character image export job.
 *
 * Used by the route's POST handler via ExportJobOrchestrator AND by the
 * IllustratedBookLitePipelineOrchestrator to spawn an in-process job
 * after `spawn_pipeline_child_export_job`.
 */
export async function processCharacterImageJob(
  jobId: string,
  userId: string,
  params: CharacterImageParams,
  context: CharacterImageContext,
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('Job started for character', { context: 'Image Exports', metadata: { jobId, characterName: params.characterName } });

    // 0. Resolve TTI model pricing
    let ttiPricing: TTIModelPricingInfo;
    if (params.ttiModel) {
      ttiPricing = await getTTIModelPricing(supabase, params.ttiModel);
    } else {
      ttiPricing = await getDefaultTTIPricing(supabase);
    }

    await markJobProcessing(supabase, jobId);

    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processCharacterImageJob');
    if (storageAuth.aborted) return;

    if (!params.optimizedPrompt) {
      throw new Error('optimizedPrompt is required — call /api/ai/illustration/generate-character-prompt first');
    }
    const optimizedPrompt = params.optimizedPrompt;
    logger.info('[Image Exports] Using optimized prompt', {
      context: 'processCharacterImageJob',
      metadata: { jobId, promptLength: optimizedPrompt.length },
    });

    let prompt = optimizedPrompt;

    let characterRefImage: { base64: string; mimeType: string } | null = null;
    if (params.characterReferenceStoragePath) {
      characterRefImage = await loadReferenceImage(
        supabase,
        params.characterId,
        params.bookId,
        params.characterReferenceStoragePath,
        storageAuth.token || undefined,
        'character',
        userId,
      );
      logger.info('[Image Exports] Loaded character identity reference', {
        context: 'processCharacterImageJob',
        metadata: { jobId, storagePath: params.characterReferenceStoragePath },
      });
      if (characterRefImage) {
        prompt = buildCharacterIdentityPrompt(prompt);
      }
    }

    let styleRefImages: Array<{ base64: string; mimeType: string }> = [];
    if (params.styleReferenceIds?.length) {
      styleRefImages = await loadStyleReferenceImages(params.styleReferenceIds);
      if (styleRefImages.length > 0) {
        const styleHeader = buildStyleRefHeader(styleRefImages.length);
        prompt = `${styleHeader}\n\n${prompt}`;
        logger.info('[Image Exports] Loaded style references for character', {
          context: 'processCharacterImageJob',
          metadata: { jobId, styleReferenceIds: params.styleReferenceIds, count: styleRefImages.length },
        });
      }
    }

    logger.info('[Image Exports] Generating character image', {
      context: 'processCharacterImageJob',
      metadata: {
        jobId,
        userId,
        bookId: params.bookId,
        characterId: params.characterId,
        characterName: params.characterName,
        styleRefCount: styleRefImages.length,
        hasIdentityRef: !!characterRefImage,
      },
    });

    const isWorldLevel = !!(params.worldId && params.entityId);
    const storageBasePathOverride = isWorldLevel
      ? `${userId}/worlds/${params.worldId}/characters/${params.entityId}`
      : undefined;

    const referenceImages: Array<{ base64: string; mimeType: string; subjectDescription?: string }> = [];

    if (characterRefImage) {
      referenceImages.push({
        base64: characterRefImage.base64,
        mimeType: characterRefImage.mimeType,
      });
    }

    if (styleRefImages.length > 0) {
      styleRefImages.forEach((img) => {
        referenceImages.push({
          base64: img.base64,
          mimeType: img.mimeType,
        });
      });
    }

    const result = await generateImage(
      {
        prompt,
        model: ttiPricing.middlewareModelId,
        ...(referenceImages.length > 0 && { referenceImages }),
      },
      userId,
      params.bookId,
      `characters/${params.characterId}`,
      storageBasePathOverride,
      storageAuth.token || undefined,
      storageAuth.refreshCallback,
    );

    const fileSize = result.imageBase64 ? Buffer.from(result.imageBase64, 'base64').length : 0;

    // Exact deduction: FLUX.2 charges per reference image (referenceImages is
    // the set actually sent to the provider; 0 for ref-less generations).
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
      endpoint: '/api/exports/character-image/initiate',
      module: 'Export Studio',
      action: 'Image Generate',
    });

    logger.info('Job credits deducted', { context: 'Image Exports', metadata: { jobId, creditsDeducted: usageResult.creditsDeducted } });

    let metadata: ExportJobMetadata = createImageMetadata({
      width: 1024,
      height: 1024,
      format: 'png',
      prompt,
      optimized_prompt: optimizedPrompt,
      model: ttiPricing.dbModelName,
      storage_path: result.storagePath,
      character_id: params.characterId,
      character_name: params.characterName,
      ...(params.variantId ? { variant_id: params.variantId } : {}),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    if (result.storageRef) {
      metadata = setStorageRef(metadata, result.storageRef);
    }

    if (isWorldLevel && params.entityId) {
      try {
        const { data: entityRow } = await supabase
          .from('cnt_entities')
          .select('image_data')
          .eq('id', params.entityId)
          .single();

        const currentImageData = (entityRow?.image_data as { images?: unknown[]; activeImageIndex?: number } | null) || { images: [], activeImageIndex: 0 };
        const images = Array.isArray(currentImageData.images) ? [...currentImageData.images] : [];

        const newImage = {
          storagePath: result.storagePath,
          imageUrl: result.signedUrl,
          prompt,
          optimizedPrompt,
          generatedAt: new Date().toISOString(),
        };
        images.push(newImage);

        await supabase
          .from('cnt_entities')
          .update({
            image_data: { images, activeImageIndex: images.length - 1 } as unknown as Json,
            updated_at: new Date().toISOString(),
          })
          .eq('id', params.entityId);

        logger.info('Entity image_data updated', {
          context: 'Image Exports',
          metadata: { jobId, entityId: params.entityId, imageCount: images.length },
        });
      } catch (entityError) {
        logger.error('Failed to update entity image_data', {
          context: 'Image Exports',
          metadata: { jobId, entityId: params.entityId, error: entityError instanceof Error ? entityError.message : 'Unknown' },
        });
      }
    }

    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata,
    });

    try {
      const bookDataRepo = createBookDataRepository(supabase);
      await bookDataRepo.updateCharacterImage(
        params.bookId,
        params.characterId,
        {
          storagePath: result.storagePath,
          imageUrl: result.signedUrl,
          prompt: prompt,
          generatedAt: new Date().toISOString(),
        },
        { optimizedPrompt },
        params.variantId,
      );

      logger.info('[Image Exports] book_data character image updated', {
        context: 'processCharacterImageJob',
        metadata: { jobId, characterId: params.characterId, variantId: params.variantId },
      });
    } catch (bookDataError) {
      logger.error('[Image Exports] Failed to update book_data character image', {
        context: 'processCharacterImageJob',
        metadata: { jobId, error: bookDataError instanceof Error ? bookDataError.message : 'Unknown' },
      });
    }

    logger.info('Job completed successfully', { context: 'Image Exports', metadata: { jobId, processingDurationMs } });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Job failed', { context: 'Image Exports', metadata: { jobId }, error: errorMessage });
    await markJobError(supabase, jobId, errorMessage);
  }
}
