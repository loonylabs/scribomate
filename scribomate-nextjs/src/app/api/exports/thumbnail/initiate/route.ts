/**
 * POST /api/exports/thumbnail/initiate
 *
 * Initiates an asynchronous thumbnail image export job.
 * Uses the ExportJobOrchestrator pattern for consistency with other image exports.
 * Creates a job record, spawns a worker, and returns immediately.
 *
 * 2-step pipeline:
 * 1. LLM generates an optimized TTI prompt from book data (skipped if optimizedPrompt provided)
 * 2. TTI (Google Cloud Imagen) generates the image
 *
 * Saves the generated thumbnail data to book_data.book.thumbnails[] (array append).
 *
 * @since Thumbnail ExportJobOrchestrator Migration v1.0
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
import { createThumbnailMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { generateImage } from '@/lib/tti/ttiService';
import { getTTICostDollars, effectiveTTIPerImageDollars } from '@/lib/tti/ttiQuota';
import { getTTIModelPricing, getDefaultTTIPricing, type TTIModelPricingInfo } from '@/lib/tti/ttiModelPricing';
import { estimateTTICredits } from '@/lib/quota/estimators';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import { loadThumbnailReferenceImages } from '@/lib/tti/thumbnailReferenceLoader';
import { buildStyleRefHeader } from '@/lib/tti/buildStyleRefHeader';
import { loadReferenceImage, buildCharacterRefHeader } from '@/lib/tti/referenceImageLoader';
import { generateThumbnailPromptUseCase, type ThumbnailPromptInput } from '@/usecases/ai-usecases/thumbnail';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { getThumbnailPreset, type ThumbnailPresetId, type ThumbnailMoodId } from '@/lib/config/thumbnail';
import { runStandaloneLLMJob } from '@/lib/services/jobs/jobHelpers';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import type { UseCase } from '@/shared/config/usecase.config';
import type { Locale } from '@/lib/ai/schemas/types';
import type { ScribomateBookData, SectionSummary } from '@/types/ScribomateBookData';
import type { ThumbnailData, ThumbnailTextConfig } from '@/types/series.types';
/**
 * Legacy Story-Spark concept shape — kept locally for the fallback path that
 * reads `book_data.concept` on old Story-Spark books.
 */
interface StoryConcept {
  premise?: string;
  chapters?: Array<{ index: number; outline?: string; title?: string }>;
  setting?: { name: string; description: string };
  mainCharacter?: { name?: string; description?: string; traits?: string[] };
}
import type { WhiteboardStoryConfig } from '@/shared/types/whiteboard-story.types';
import { createBookSectionRepository } from '@/repositories/book-section.repository';

// Set max duration for API route (2 minutes)
export const maxDuration = 120;

const USE_CASE: UseCase = 'generate-thumbnail-prompt';

// ============================================
// TYPES + SCHEMA
// ============================================

interface ThumbnailParams {
  bookId: string;
  aspectRatio: '16:9' | '1:1' | '9:16' | '3:4';
  optimizedPrompt?: string;
  thumbnailReferenceIds?: string[];
  userHint?: string;
  characterReferences?: Array<{ id: string; name: string; description: string; storagePath: string; type?: 'character' | 'moment' }>;
  /** Optional: TTI model name from cfg_models (e.g., 'gemini-3.1-flash-image') */
  ttiModel?: string;
  /** Preset ID for platform-aware prompt generation */
  presetId?: string;
  /** Title text for negative space reservation */
  titleText?: string;
  /** Subtitle text for negative space reservation */
  subtitleText?: string;
  /** Explicit text styling configuration (position, colors, size, background) */
  textConfig?: ThumbnailTextConfig;
  /** Mood/tone for the thumbnail (e.g. "cheerful", "adventurous") */
  mood?: ThumbnailMoodId;
  /** AI-generated title suggestions to persist */
  titleSuggestions?: string[];
  /** AI-generated subtitle suggestions to persist */
  subtitleSuggestions?: string[];
}

const ThumbnailParamsSchema = z.object({
  bookId: z.string().uuid(),
  aspectRatio: z.enum(['16:9', '1:1', '9:16', '3:4']).default('16:9'),
  optimizedPrompt: z.string().min(1).optional(),
  thumbnailReferenceIds: z.array(z.string()).max(2).optional(),
  userHint: z.string().max(500).optional(),
  characterReferences: z.array(z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    storagePath: z.string(),
    type: z.enum(['character', 'moment']).optional(),
  })).max(2).optional(),
  ttiModel: z.string().optional(),
  presetId: z.string().optional(),
  titleText: z.string().max(200).optional(),
  subtitleText: z.string().max(200).optional(),
  textConfig: z.object({
    position: z.enum([
      'top-left', 'top-center', 'top-right',
      'middle-left', 'middle-center', 'middle-right',
      'bottom-left', 'bottom-center', 'bottom-right',
    ]),
    titleColor: z.string(),
    subtitleColor: z.string(),
    size: z.number().min(32).max(300),
    background: z.object({
      enabled: z.boolean(),
      color: z.string(),
    }),
    fontFamily: z.string().optional(),
  }).optional(),
  mood: z.enum([
    'cheerful', 'adventurous', 'cozy', 'exciting', 'magical', 'dramatic', 'mysterious', 'funny',
  ]).optional(),
  titleSuggestions: z.array(z.string().max(200)).max(10).optional(),
  subtitleSuggestions: z.array(z.string().max(200)).max(10).optional(),
});

interface ThumbnailContext {
  bookTitle: string;
}

// ============================================
// BACKGROUND WORKER
// ============================================

async function processThumbnailJob(
  jobId: string,
  userId: string,
  params: ThumbnailParams,
  context: ThumbnailContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('Thumbnail job started', { context: 'Thumbnail Export', metadata: { jobId, bookId: params.bookId } });

    // 0. Resolve TTI model pricing
    let ttiPricing: TTIModelPricingInfo;
    if (params.ttiModel) {
      ttiPricing = await getTTIModelPricing(supabase, params.ttiModel);
    } else {
      ttiPricing = await getDefaultTTIPricing(supabase);
    }

    // 1. Update job → PROCESSING
    await markJobProcessing(supabase, jobId);

    // 2. Validate storage auth (Google Drive token check before expensive AI operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processThumbnailJob');
    if (storageAuth.aborted) return;

    // 3. Load book data (for LLM prompt generation)
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', params.bookId)
      .single() as { data: { title: string; book_data: ScribomateBookData | null } | null; error: unknown };

    if (bookError || !book) {
      await markJobError(supabase, jobId, 'Book not found');
      return;
    }

    const bookDataFull = book.book_data || {} as Record<string, unknown>;
    const bookData = (bookDataFull as ScribomateBookData)?.book || {};
    const locale: Locale = (bookData.language as Locale) || 'de';

    // 3a. Read concept data from all creation flows (Story Spark, Whiteboard)
    const storySparkConcept = (bookDataFull as Record<string, unknown>).concept as StoryConcept | undefined;
    const whiteboardConfig = (bookData as Record<string, unknown>).whiteboardStoryConfig as WhiteboardStoryConfig | undefined;
    const whiteboardConcept = whiteboardConfig?.concept;

    // 3b. Load sections for context
    const sectionRepo = createBookSectionRepository();
    const sections = await sectionRepo.loadByBookId(params.bookId);
    const sortedSections = sections.sort((a, b) => a.sectionOrder - b.sectionOrder);

    // 3c. Build section context: prefer summaries, fall back to concept outlines
    const sectionContext = sortedSections.map((s, i) => {
      const summary = s.summary as SectionSummary | undefined;
      if (summary?.plotProgression || summary?.endState) {
        return { title: s.name, summary: summary.plotProgression || summary.endState };
      }
      const sparkOutline = storySparkConcept?.chapters?.find((c) => c.index === i)?.outline;
      if (sparkOutline) return { title: s.name, summary: sparkOutline };
      const wbOutline = whiteboardConcept?.sections?.find((c) => c.index === i)?.outline;
      if (wbOutline) return { title: s.name, summary: wbOutline };
      if (s.description) return { title: s.name, summary: s.description };
      return { title: s.name, summary: undefined };
    });

    // 3d. Build rich fields with fallback chains (mirrors SEO route pattern)
    const genreStr = [bookData.genre?.name, bookData.genre?.description].filter(Boolean).join(' — ')
      || undefined;
    const settingStr = [bookData.setting?.name, bookData.setting?.description].filter(Boolean).join(' — ')
      || whiteboardConcept?.setting?.description
      || (storySparkConcept?.setting ? `${storySparkConcept.setting.name} — ${storySparkConcept.setting.description}` : undefined)
      || undefined;
    const plotStr = bookData.plot?.description
      || storySparkConcept?.premise
      || whiteboardConcept?.plot?.premise
      || undefined;
    const audienceStr = [bookData.audience?.name, bookData.audience?.description].filter(Boolean).join(' — ')
      || undefined;

    // 3e. Extract story premise, key moments, and narrative
    const storyPremise = storySparkConcept?.premise
      || whiteboardConcept?.plot?.premise
      || bookData.plot?.description
      || undefined;
    const keyMoments = bookData.plot?.keyMoments?.length ? bookData.plot.keyMoments : undefined;
    const narrativeStr = bookData.narrative?.description || undefined;

    // 4. Load characters — Priority 1: client-sent characterReferences, Priority 2: illustration, Priority 3: concept data
    let characters: Array<{ name: string; appearance?: string }> = [];
    if (params.characterReferences?.length) {
      // Client sends visualDescription in the description field
      characters = params.characterReferences.map((c) => ({
        name: c.name,
        appearance: c.description,
      }));
    } else {
      // Fallback: read from illustration data (works for ALL modes: Book Creator, Story Spark, Whiteboard)
      const illustrationChars = (book.book_data as Record<string, any>)?.illustration?.characters as
        Array<{ name: string; visualDescription?: string }> | undefined;
      if (illustrationChars?.length) {
        characters = illustrationChars.slice(0, 5).map((c) => ({
          name: c.name,
          appearance: c.visualDescription,
        }));
      }
      // R39 fallback (prio 3): canonical cnt_entities via loader.
      // Concept-field fallback removed — after the R37 backfill every book
      // that had characters in concept now has them as entities.
      if (characters.length === 0) {
        const details = await loadBookCharacterDetails(params.bookId, supabase);
        for (const c of details) {
          characters.push({ name: c.name, appearance: c.appearance ?? c.description });
        }
        // Legacy concept fallback kept as a last resort in case a book slips
        // through both prior layers AND has no entities (should not happen
        // post-backfill, but log if it does so the edge can be audited).
        if (characters.length === 0) {
          const mainChar = storySparkConcept?.mainCharacter || whiteboardConcept?.mainCharacter;
          if (mainChar?.name) {
            characters.push({ name: mainChar.name, appearance: mainChar.description });
          }
          if (whiteboardConcept?.supportingCharacters?.length) {
            for (const sc of whiteboardConcept.supportingCharacters) {
              characters.push({ name: sc.name, appearance: sc.role });
            }
          }
          if (characters.length > 0) {
            logger.warn('[Thumbnail Export] Used legacy concept fallback', {
              context: 'processThumbnailJob',
              metadata: { bookId: params.bookId, count: characters.length },
            });
          }
        }
      }
    }

    // 5. LLM step: Generate optimized TTI prompt (or reuse existing)
    let ttiPrompt: string;
    let thumbnailConcept: string;
    let llmModel: string;

    if (params.optimizedPrompt) {
      ttiPrompt = params.optimizedPrompt;
      thumbnailConcept = 'Regenerated thumbnail';
      llmModel = 'skipped';
      logger.info('[Thumbnail Export] Reusing existing optimized prompt', {
        context: 'processThumbnailJob',
        metadata: { jobId, promptLength: params.optimizedPrompt.length },
      });
    } else {
      const model = (await resolveModelForUseCase(USE_CASE, undefined));

      // Resolve preset for style rules + text position
      const preset = params.presetId
        ? getThumbnailPreset(params.presetId as ThumbnailPresetId)
        : undefined;

      const promptInput: ThumbnailPromptInput = {
        bookTitle: book.title,
        genre: genreStr,
        setting: settingStr,
        characters,
        plot: plotStr,
        audience: audienceStr,
        storyPremise,
        keyMoments,
        sections: sectionContext,
        narrative: narrativeStr,
        targetAgeGroup: bookData.targetAgeGroup,
        mood: params.mood,
        userHint: params.userHint,
        presetStyleRules: preset?.promptStyleRules,
        titleText: params.titleText,
        subtitleText: params.subtitleText,
        defaultTextPosition: preset?.defaultTextPosition,
        textConfig: params.textConfig,
      };

      // R42 Phase 4 — Pre-Deduction LLM sub-call. The thumbnail worker is a
      // long-running background job (sys_jobs_export); the LLM-prompt sub-call
      // inside it gets its own sys_jobs_llm row with atomic reserve→commit.
      // Connection-Kill / Container-Crash mid-call leaves a clean state:
      // either the user is refunded (worker safety-net + stuck-job cron) or
      // credits are debited and the result persisted — never a "user paid
      // for nothing" or "we ate provider cost without billing" gap.
      const { result: llmResult } = await runStandaloneLLMJob(
        {
          useCase: USE_CASE,
          module: 'System',
          action: 'Thumbnail Generate',
          endpoint: '/api/exports/thumbnail/initiate:generate-prompt',
          bookId: params.bookId,
          reservationModel: model,
          executeLLMCall: async (promptArg: ThumbnailPromptInput) => {
            const aiResult = await generateThumbnailPromptUseCase.execute({
              prompt: promptArg,
              bookLanguage: locale,
              model,
            });
            const r = aiResult as typeof aiResult & {
              provider?: string;
              reasoningTokens?: number;
              cacheReadTokens?: number;
              costDollars?: number;
            };
            return {
              data: {
                ttiPrompt: aiResult.ttiPrompt,
                thumbnailConcept: aiResult.thumbnailConcept,
              },
              model: aiResult.model || model,
              provider: r.provider ?? 'unknown',
              inputTokens: aiResult.inputTokens ?? 0,
              outputTokens: aiResult.outputTokens ?? 0,
              reasoningTokens: r.reasoningTokens,
              cacheReadTokens: r.cacheReadTokens,
              costDollars: r.costDollars ?? 0,
            };
          },
        },
        promptInput,
        userId,
      );

      ttiPrompt = llmResult.data.ttiPrompt;
      thumbnailConcept = llmResult.data.thumbnailConcept;
      llmModel = llmResult.model;
    }

    // 6. Load reference images (thumbnail style refs + character refs)
    let styleRefImages: Array<{ base64: string; mimeType: string }> = [];
    let charRefImages: Array<{ base64: string; mimeType: string }> = [];

    if (params.thumbnailReferenceIds?.length) {
      styleRefImages = await loadThumbnailReferenceImages(params.thumbnailReferenceIds);
      if (styleRefImages.length > 0) {
        logger.info('[Thumbnail Export] Loaded thumbnail references', {
          context: 'processThumbnailJob',
          metadata: { jobId, refIds: params.thumbnailReferenceIds, loadedCount: styleRefImages.length },
        });
      }
    }

    if (params.characterReferences?.length) {
      for (const charRef of params.characterReferences) {
        const charImage = await loadReferenceImage(supabase, charRef.id, params.bookId, charRef.storagePath, storageAuth.token, charRef.type || 'character', userId);
        charRefImages.push(charImage);
      }
      logger.info('[Thumbnail Export] Loaded image references', {
        context: 'processThumbnailJob',
        metadata: { jobId, refNames: params.characterReferences.map((c) => c.name), types: params.characterReferences.map((c) => c.type || 'character'), loadedCount: charRefImages.length },
      });
    }

    // 7. Build final prompt with headers
    const promptParts: string[] = [];

    if (styleRefImages.length > 0) {
      promptParts.push(buildStyleRefHeader(styleRefImages.length));
    }

    if (params.characterReferences?.length && charRefImages.length > 0) {
      promptParts.push(buildCharacterRefHeader(params.characterReferences, styleRefImages.length));
    }

    promptParts.push(ttiPrompt);
    const finalPrompt = promptParts.join('\n\n').trim();

    const allRefImages = [...styleRefImages, ...charRefImages];

    // 8. TTI step: Generate image
    const ttiResult = await generateImage(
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
      'thumbnails',
      undefined,
      storageAuth.token || undefined,
      storageAuth.refreshCallback
    );

    // 9. TTI credit deduction (model + reference-aware pricing)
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
      endpoint: '/api/exports/thumbnail/initiate',
      module: 'System',
      action: 'Thumbnail Generate',
    });

    logger.info('Thumbnail job credits deducted', { context: 'Thumbnail Export', metadata: { jobId, creditsDeducted: usageResult.creditsDeducted } });

    // 10. Save thumbnail data to book_data.book.thumbnails[] (array append)
    const newThumbnail: ThumbnailData = {
      imageUrl: ttiResult.signedUrl,
      storageRef: ttiResult.storageRef || undefined,
      prompt: ttiPrompt,
      thumbnailConcept,
      aspectRatio: params.aspectRatio,
      thumbnailReferenceIds: params.thumbnailReferenceIds?.length ? params.thumbnailReferenceIds : undefined,
      characterReferenceIds: params.characterReferences?.length ? params.characterReferences.map((c) => c.id) : undefined,
      llmModel,
      ttiModel: ttiPricing.dbModelName,
      generatedAt: new Date().toISOString(),
      presetId: params.presetId,
      titleText: params.titleText,
      subtitleText: params.subtitleText,
      textConfig: params.textConfig,
      mood: params.mood,
      userHint: params.userHint,
      titleSuggestions: params.titleSuggestions?.length ? params.titleSuggestions : undefined,
      subtitleSuggestions: params.subtitleSuggestions?.length ? params.subtitleSuggestions : undefined,
    };

    // Atomic merge: read fresh book_data, merge ONLY book_data.book.thumbnails
    // This prevents overwriting illustration, concept, _agent, etc.
    const { data: freshBook } = await supabase
      .from('cnt_books')
      .select('book_data, version')
      .eq('id', params.bookId)
      .single() as { data: { book_data: Record<string, unknown> | null; version: number } | null; error: unknown };

    const freshBookData = freshBook?.book_data || {};
    const freshBookObj = (freshBookData as Record<string, unknown>).book as Record<string, unknown> || {};

    // Backward compat: migrate old single thumbnail into array
    let existingThumbnails: ThumbnailData[] = [];
    if (Array.isArray(freshBookObj.thumbnails)) {
      existingThumbnails = freshBookObj.thumbnails as ThumbnailData[];
    } else if (freshBookObj.thumbnail && typeof freshBookObj.thumbnail === 'object') {
      existingThumbnails = [freshBookObj.thumbnail as ThumbnailData];
    }

    // Append new thumbnail and set as active
    const updatedThumbnails = [...existingThumbnails, newThumbnail];
    const newActiveIndex = updatedThumbnails.length - 1;

    // Merge only book_data.book sub-fields — all other top-level keys untouched
    const { thumbnail: _legacyThumb, ...restBookObj } = freshBookObj;
    const updatedBookData = {
      ...freshBookData,
      book: {
        ...restBookObj,
        thumbnails: updatedThumbnails,
        activeThumbnailIndex: newActiveIndex,
      },
    };

    const { error: updateError } = await supabase
      .from('cnt_books')
      .update({
        book_data: updatedBookData as unknown as Json,
        version: (freshBook?.version || 0) + 1,
        last_modified_at: new Date().toISOString(),
      })
      .eq('id', params.bookId);

    if (updateError) {
      logger.error('Failed to save thumbnail data to book_data', {
        context: 'processThumbnailJob',
        error: updateError.message,
        metadata: { jobId, bookId: params.bookId },
      });
    }

    // 11. Build metadata + mark completed
    const fileSize = ttiResult.imageBase64 ? Buffer.from(ttiResult.imageBase64, 'base64').length : 0;

    let metadata: ExportJobMetadata = createThumbnailMetadata({
      prompt: ttiPrompt,
      thumbnail_concept: thumbnailConcept,
      aspect_ratio: params.aspectRatio,
      thumbnail_reference_ids: params.thumbnailReferenceIds,
      character_reference_ids: params.characterReferences?.map((c) => c.id),
      llm_model: llmModel,
      tti_model: ttiPricing.dbModelName,
      user_hint: params.userHint,
      preset_id: params.presetId,
      title_text: params.titleText,
      subtitle_text: params.subtitleText,
      text_config: params.textConfig as Record<string, unknown> | undefined,
    });

    if (ttiResult.storageRef) {
      metadata = setStorageRef(metadata, ttiResult.storageRef);
    }

    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata, // buildFileUrl uses storage reference here
    });

    logger.info('Thumbnail job completed', { context: 'Thumbnail Export', metadata: { jobId, processingDurationMs } });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Thumbnail job failed', { context: 'Thumbnail Export', metadata: { jobId }, error: errorMessage });
    await markJobError(supabase, jobId, errorMessage);
  }
}

// ============================================
// ORCHESTRATOR CONFIG
// ============================================

const thumbnailConfig: ExportConfig<ThumbnailParams, ThumbnailContext> = {
  exportType: 'thumbnail',
  requestSchema: ThumbnailParamsSchema,
  logPrefix: '[Thumbnail Export]',

  // Canonical estimate path — single TTI image at resolved model's per-image cost.
  estimateCost: async (params, _context) =>
    estimateTTICredits({
      model: params.ttiModel ?? null,
      supabase: createExportServiceClient(),
      // Floor for FLUX.2 reference pricing — worker deducts the exact count
      // (style refs are resolved server-side; only char refs are in params).
      referenceImageCount: params.characterReferences?.length ?? 0,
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
    section_id: null,
    export_type: 'thumbnail',
  }),

  initialMetadata: (params) => ({
    thumbnail: {
      aspect_ratio: params.aspectRatio,
      thumbnail_reference_ids: params.thumbnailReferenceIds,
      user_hint: params.userHint,
    },
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
  }),

  fetchContext: async (params, userId, supabase) => {
    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('title')
      .eq('id', params.bookId)
      .single();

    if (error || !book) {
      throw new Error('Book not found');
    }

    return {
      bookTitle: book.title || 'Untitled',
    };
  },

  processJob: async (jobId, userId, params, context) => {
    processThumbnailJob(jobId, userId, params, context).catch((err) => {
      logger.error('Background worker error', { context: 'Thumbnail Export', error: String(err) });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    bookId: params.bookId,
    bookTitle: context.bookTitle,
    estimatedWaitMs: EXPORT_CONFIG.timeouts.thumbnail,
    message: 'Thumbnail generation started',
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(thumbnailConfig);
  return orchestrator.handle(request);
}
