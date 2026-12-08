/**
 * Worker + types for the section-image export job. Lives outside route.ts
 * because Next.js 16 rejects non-handler exports from route files.
 * Imported by the route's POST handler, by
 * IllustratedBookLitePipelineOrchestrator, and by the unit test.
 */

import {
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createImageMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { generateImage } from '@/lib/tti/ttiService';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { getTTICostDollars, effectiveTTIPerImageDollars } from '@/lib/tti/ttiQuota';
import { getTTIModelPricing, getDefaultTTIPricing, type TTIModelPricingInfo } from '@/lib/tti/ttiModelPricing';
import { logger } from '@/lib/logging';
import { loadStyleReferenceImages } from '@/lib/tti/styleReferenceLoader';
import {
  buildStyleRefHeader,
  getStyleRefTotalCount,
  type StyleRefHeaderOptions,
} from '@/lib/tti/buildStyleRefHeader';
import { loadReferenceImage, type CharacterReference } from '@/lib/tti/referenceImageLoader';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { createBookDataRepository } from '@/repositories/book-data.repository';

/** Minimal section shape consumed by this worker. */
interface StorySection {
  id?: string;
  title: string;
  content: string;
}

export interface SectionImageParams {
  bookId: string;
  sectionId: string;
  section: StorySection;
  sectionIndex: number;
  totalSections: number;
  storyTitle: string;
  momentId: string;
  momentDescription: string;
  /** Character references for multi-character Raw Mode */
  characterReferences: CharacterReference[];
  /**
   * Optimized prompt from preprocessing (GenerateMomentImagePromptUseCase).
   * Narrative TTI-optimized prompt WITHOUT character references.
   * Required - preprocessing must run before image generation.
   */
  optimizedPrompt: string;
  /** Dry mode - validate request + log prompt without API calls. */
  dry?: boolean;
  /** Optional style reference image IDs (max 1) */
  styleReferenceIds?: string[];
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  ttiModel?: string;
  momentRefDataList?: Array<{
    storagePath: string;
    sourceMomentId: string;
  }>;
  momentStyleRefData?: {
    storagePath: string;
    sourceMomentId: string;
  };
  momentMoodRefData?: {
    storagePath: string;
    sourceMomentId: string;
  };
}

export interface SectionImageContext {
  sectionName: string;
}

/**
 * Build Raw Mode prompt with index-based character and moment references.
 */
function buildRawModePrompt(
  characterReferences: CharacterReference[],
  optimizedPrompt: string,
  styleRefOptions: StyleRefHeaderOptions,
  momentRefCount: number = 0,
): string {
  const indexWords = ['FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH'];
  const styleOffset = getStyleRefTotalCount(styleRefOptions);
  const parts: string[] = [];

  if (styleOffset > 0) {
    parts.push(buildStyleRefHeader(styleRefOptions));
  }

  const characterMapping = characterReferences
    .map((char, index) => {
      const adjustedIndex = index + styleOffset;
      const indexWord = indexWords[adjustedIndex] || `reference image ${adjustedIndex + 1}`;
      return `- "${char.name}" = ${indexWord} reference image`;
    })
    .join('\n');

  if (characterMapping) {
    parts.push(`CHARACTER REFERENCE IMAGES:\n${characterMapping}`);
  }

  if (momentRefCount > 0) {
    const momentOffset = styleOffset + characterReferences.length;
    const momentMapping = Array.from({ length: momentRefCount })
      .map((_, index) => {
        const adjustedIndex = index + momentOffset;
        const indexWord = indexWords[adjustedIndex] || `reference image ${adjustedIndex + 1}`;
        return `- ${indexWord} reference image = Absolute Background Truth. CRITICAL: Copy the entire room layout, relative distances, object proportions, and fine visual details exactly as shown. Use this image to construct 100% of the environment. Only alter the characters and their immediate interactions as described in the text prompt.`;
      })
      .join('\n');

    if (momentMapping) {
      parts.push(`MOMENT REFERENCE IMAGES:\n${momentMapping}`);
    }
  }

  parts.push(optimizedPrompt);

  if (characterMapping) {
    parts.push(
      `[CHARACTER STYLE CONSISTENCY]: Render all named characters strictly in the art style defined by the reference image(s). Match the same rendering medium, line work, art style and texture — do NOT let the scene description language influence the rendering and art style. The reference image(s) are the sole authority for how characters look. Reproduce all character details as accurately as possible from the reference image(s): eye color, hair/fur color and texture, body proportions, facial features, and any distinctive markings.`,
    );
  }

  const globalConstraint = momentRefCount > 0
    ? '[GLOBAL CONSTRAINT]: Keep the scene clean. DO NOT hallucinate, invent, or add new background objects, clutter, wall decorations, furniture, or architectural elements that are not explicitly mentioned in the text prompt OR present in the MOMENT REFERENCE IMAGE.'
    : '[GLOBAL CONSTRAINT]: Keep the scene clean. DO NOT hallucinate, invent, or add new background objects, clutter, wall decorations, furniture, or architectural elements that are not explicitly mentioned in the text prompt.';
  parts.push(globalConstraint);

  return parts.join('\n\n').trim();
}

export async function processSectionImageJob(
  jobId: string,
  userId: string,
  params: SectionImageParams,
  context: SectionImageContext,
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    const isDryRun = params.dry === true;

    logger.info(`[Image Exports] Job started${isDryRun ? ' (DRY RUN)' : ''}`, {
      context: 'processSectionImageJob',
      metadata: {
        jobId,
        sectionId: params.sectionId,
        momentId: params.momentId,
        characterCount: params.characterReferences.length,
        characterNames: params.characterReferences.map((c) => c.name),
        dryRun: isDryRun,
      },
    });

    let ttiPricing: TTIModelPricingInfo;
    if (params.ttiModel) {
      ttiPricing = await getTTIModelPricing(supabase, params.ttiModel);
    } else {
      ttiPricing = await getDefaultTTIPricing(supabase);
    }

    await markJobProcessing(supabase, jobId);

    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processSectionImageJob');
    if (storageAuth.aborted) return;

    const displayPrompt = params.optimizedPrompt;

    let styleRefImages: Array<{ base64: string; mimeType: string }> = [];
    if (params.styleReferenceIds?.length) {
      styleRefImages = await loadStyleReferenceImages(params.styleReferenceIds);
      if (styleRefImages.length > 0) {
        logger.info('[Image Exports] Loaded style reference images', {
          context: 'processSectionImageJob',
          metadata: { jobId, styleReferenceIds: params.styleReferenceIds, count: styleRefImages.length },
        });
      }
    }

    const globalStyleRefCount = styleRefImages.length;

    let momentStyleRefImages: Array<{ base64: string; mimeType: string }> = [];
    if (params.momentStyleRefData) {
      try {
        const styleRefImg = await loadReferenceImage(
          supabase,
          params.momentStyleRefData.storagePath,
          params.bookId,
          params.momentStyleRefData.storagePath,
          storageAuth.token || undefined,
          'moment',
          userId,
        );
        momentStyleRefImages = [styleRefImg];
        logger.info('[Image Exports] Loaded moment style reference image', {
          context: 'processSectionImageJob',
          metadata: { jobId, sourceMomentId: params.momentStyleRefData.sourceMomentId },
        });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        logger.warn('[Image Exports] Failed to load moment style ref image, skipping', {
          context: 'processSectionImageJob',
          metadata: { jobId, error: errorMsg },
        });
      }
    }

    let momentMoodRefImages: Array<{ base64: string; mimeType: string }> = [];
    if (params.momentMoodRefData) {
      try {
        const moodRefImg = await loadReferenceImage(
          supabase,
          params.momentMoodRefData.storagePath,
          params.bookId,
          params.momentMoodRefData.storagePath,
          storageAuth.token || undefined,
          'moment',
          userId,
        );
        momentMoodRefImages = [moodRefImg];
        logger.info('[Image Exports] Loaded moment mood reference image', {
          context: 'processSectionImageJob',
          metadata: { jobId, sourceMomentId: params.momentMoodRefData.sourceMomentId },
        });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        logger.warn('[Image Exports] Failed to load moment mood ref image, skipping', {
          context: 'processSectionImageJob',
          metadata: { jobId, error: errorMsg },
        });
      }
    }

    const momentStyleRefCount = momentStyleRefImages.length;
    const momentMoodRefCount = momentMoodRefImages.length;
    const styleRefOptions: StyleRefHeaderOptions = { globalStyleRefCount, momentStyleRefCount, momentMoodRefCount };

    const characterImages = await Promise.all(
      params.characterReferences.map(async (char) => {
        const { base64, mimeType } = await loadReferenceImage(
          supabase,
          char.id,
          params.bookId,
          char.storagePath,
          storageAuth.token || undefined,
          'character',
          userId,
        );
        return { base64, mimeType };
      }),
    );

    const normalizedRefList = params.momentRefDataList || [];
    const momentRefImages: Array<{ base64: string; mimeType: string }> = [];

    if (normalizedRefList.length > 0) {
      logger.info('[Image Exports] Loading moment reference images', {
        context: 'processSectionImageJob',
        metadata: { jobId, refCount: normalizedRefList.length },
      });

      const refResults = await Promise.allSettled(
        normalizedRefList.map((refData) =>
          loadReferenceImage(
            supabase,
            refData.storagePath,
            params.bookId,
            refData.storagePath,
            storageAuth.token || undefined,
            'moment',
            userId,
          ),
        ),
      );

      for (const result of refResults) {
        if (result.status === 'fulfilled') {
          momentRefImages.push(result.value);
        } else {
          const errorMsg = result.reason instanceof Error ? result.reason.message : 'Unknown error';
          logger.warn('[Image Exports] Failed to load one moment ref image, skipping', {
            context: 'processSectionImageJob',
            metadata: { jobId, error: errorMsg },
          });
        }
      }
    }

    const imagePrompt = buildRawModePrompt(
      params.characterReferences,
      params.optimizedPrompt,
      styleRefOptions,
      momentRefImages.length,
    );

    const referenceImages = [...styleRefImages, ...momentMoodRefImages, ...momentStyleRefImages, ...characterImages, ...momentRefImages];

    logger.info('[Image Exports] Prepared prompt and reference images', {
      context: 'processSectionImageJob',
      metadata: {
        jobId,
        promptLength: imagePrompt.length,
        globalStyleCount: styleRefImages.length,
        momentMoodRefCount: momentMoodRefImages.length,
        momentStyleRefCount: momentStyleRefImages.length,
        characterCount: characterImages.length,
        momentRefCount: momentRefImages.length,
        totalRefs: referenceImages.length,
      },
    });

    const result = await generateImage(
      {
        prompt: imagePrompt,
        model: ttiPricing.middlewareModelId,
        referenceImages: referenceImages.length > 0
          ? referenceImages.map((img) => ({
              base64: img.base64,
              mimeType: img.mimeType,
            }))
          : [],
        aspectRatio: params.aspectRatio || '1:1',
        dry: isDryRun,
      },
      userId,
      params.bookId,
      `moments/${params.momentId}`,
      undefined,
      storageAuth.token || undefined,
      storageAuth.refreshCallback,
    );

    if (isDryRun) {
      logger.info('[Image Exports] Dry run completed - prompt validated', {
        context: 'processSectionImageJob',
        metadata: {
          jobId,
          promptLength: imagePrompt.length,
          prompt: imagePrompt,
          displayPrompt,
          characterCount: params.characterReferences.length,
        },
      });

      const processingDurationMs = Date.now() - startTime;

      let metadata: ExportJobMetadata = createImageMetadata({
        width: 1024,
        height: 1024,
        format: 'png',
        prompt: displayPrompt,
        model: ttiPricing.dbModelName + ' (DRY RUN)',
        reference_image_paths: params.characterReferences.map((c) => c.storagePath),
        storage_path: result.storagePath,
        moment_id: params.momentId,
        character_ids: params.characterReferences.map((c) => c.id),
      });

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

      logger.info('[Image Exports] Dry run job completed', {
        context: 'processSectionImageJob',
        metadata: { jobId, processingDurationMs, dryRun: true },
      });
      return;
    }

    const fileSize = result.imageBase64 ? Buffer.from(result.imageBase64, 'base64').length : 0;
    // Exact deduction: FLUX.2 charges per reference image — referenceImages
    // is the fully-assembled set (style + moment + character refs) sent to the
    // provider, so this is the precise reference count for billing.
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
      endpoint: '/api/exports/section-image/initiate',
      module: 'Export Studio',
      action: 'Image Generate',
    });

    logger.info('[Image Exports] Credits deducted', {
      context: 'processSectionImageJob',
      metadata: { jobId, creditsDeducted: usageResult.creditsDeducted },
    });

    let metadata: ExportJobMetadata = createImageMetadata({
      width: 1024,
      height: 1024,
      format: 'png',
      prompt: displayPrompt,
      model: ttiPricing.dbModelName,
      reference_image_paths: params.characterReferences.map((c) => c.storagePath),
      storage_path: result.storagePath,
      moment_id: params.momentId,
      character_ids: params.characterReferences.map((c) => c.id),
      aspect_ratio: params.aspectRatio || '1:1',
    });

    if (result.storageRef) {
      metadata = setStorageRef(metadata, result.storageRef);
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
      await bookDataRepo.updateMomentImage(params.bookId, params.sectionId, params.momentId, {
        storagePath: result.storagePath,
        imageUrl: result.signedUrl,
        prompt: displayPrompt,
        generatedAt: new Date().toISOString(),
        aspectRatio: params.aspectRatio || '1:1',
      });

      logger.info('[Image Exports] book_data moment image updated', {
        context: 'processSectionImageJob',
        metadata: { jobId, sectionId: params.sectionId, momentId: params.momentId },
      });
    } catch (bookDataError) {
      logger.error('[Image Exports] Failed to update book_data moment image', {
        context: 'processSectionImageJob',
        metadata: { jobId, error: bookDataError instanceof Error ? bookDataError.message : 'Unknown' },
      });
    }

    logger.info('[Image Exports] Job completed', {
      context: 'processSectionImageJob',
      metadata: { jobId, processingDurationMs },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Image Exports] Job failed', {
      context: 'processSectionImageJob',
      metadata: { jobId, error: errorMessage },
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}
