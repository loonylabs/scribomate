/**
 * POST /api/exports/translated-section-audio/initiate
 *
 * Initiates TTS audio generation for a single translated section.
 * Uses ExportJobOrchestrator pattern with fire-and-forget background worker.
 *
 * Generates TTS audio for the section's translated content, uploads to storage,
 * and stores audio reference in cnt_book_sections.translations JSONB (ttsAudio field).
 *
 * @since Per-Language TTS (TR03)
 * @updated Batch-to-per-section refactoring (TR05)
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
import { createAudioMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { audioExportService } from '@/lib/services/audioExport.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import {
  initiateTranslatedSectionAudioRequestSchema,
  type InitiateTranslatedSectionAudioRequestBody,
} from '@/lib/api/schemas/translation.schemas';
import type { SectionTranslation } from '@/shared/types/translation.types';
import { initializeModelConfigService } from '@/services/quota/model-config.service';
import { estimateTTSCredits } from '@/lib/quota/estimators';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { getStorageProvider, withRetry, StorageAdapterError } from '@/lib/storage';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { LANGUAGE_MAP } from '@/lib/voice/constants';
import type { Locale } from '@/lib/ai/schemas/types';

// 2 minutes — single section
export const maxDuration = 120;

const LOG_PREFIX = '[Translated Section Audio]';

interface TranslatedSectionContext {
  section: {
    id: string;
    name: string;
    translatedName: string;
    translatedContent: string;
  };
}

/**
 * Background worker: generate TTS for a single translated section
 */
async function processSingleTTSJob(
  jobId: string,
  userId: string,
  params: InitiateTranslatedSectionAudioRequestBody,
  context: TranslatedSectionContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();
  const { section } = context;

  try {
    logger.info(`${LOG_PREFIX} Job started`, {
      context: 'processSingleTTSJob',
      metadata: { jobId, sectionId: section.id, targetLocale: params.targetLocale },
    });

    await markJobProcessing(supabase, jobId);

    // Validate storage auth (Google Drive token check before expensive operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processSingleTTSJob');
    if (storageAuth.aborted) return;

    // 1. Generate TTS audio from translated content
    const result = await audioExportService.generateSectionAudio(
      section.id,
      userId,
      params.bookId,
      {
        voice: params.ttsVoice,
        modelName: params.ttsModel,
        languageCode: LANGUAGE_MAP[params.targetLocale as Locale],
      },
      {
        contentOverride: section.translatedContent,
        nameOverride: section.translatedName,
        storageSubfolder: `audio/${params.targetLocale}`,
      }
    );

    // 2. Upload to storage with locale subfolder
    let currentAuthToken = storageAuth.token;
    const storageSubfolder = `audio/${params.targetLocale}`;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(result.audioBuffer, {
          fileName: `section_${section.id}.mp3`,
          folder: `${userId}/${params.bookId}/${storageSubfolder}`,
          mimeType: 'audio/mpeg',
          authToken: currentAuthToken || undefined,
        }),
      'Translated Section Audio Upload',
      {},
      storageAuth.refreshCallback
        ? async (error) => {
            if (error instanceof StorageAdapterError && error.code === 'AUTH_EXPIRED') {
              const newToken = await storageAuth.refreshCallback!();
              if (newToken) currentAuthToken = newToken;
            }
          }
        : undefined
    );

    // 3. Persist ttsAudio reference in translations JSONB
    const { data: currentSection } = await supabase
      .from('cnt_book_sections')
      .select('translations')
      .eq('id', section.id)
      .single();

    const existingTranslations = (currentSection?.translations as unknown as Record<string, SectionTranslation>) || {};
    const existingLocaleTranslation = existingTranslations[params.targetLocale];

    if (existingLocaleTranslation) {
      const updatedTranslations = {
        ...existingTranslations,
        [params.targetLocale]: {
          ...existingLocaleTranslation,
          ttsAudio: {
            storagePath: storageRef.provider === 'google_drive' ? storageRef.fileId : storageRef.path,
            audioDurationMs: result.audioDurationMs,
            ttsModel: params.ttsModel,
            ttsVoice: params.ttsVoice,
            generatedAt: new Date().toISOString(),
          },
        },
      };

      await supabase
        .from('cnt_book_sections')
        .update({ translations: updatedTranslations as any })
        .eq('id', section.id);
    }

    // 4. Calculate cost and deduct credits
    const modelConfigService = initializeModelConfigService(supabase);
    const usageLogger = new UsageLoggerService(supabase);

    const baseCostDollars = await modelConfigService.calculateTTSCost(
      params.ttsModel,
      result.characterCount
    );
    const storageMultiplier = EXPORT_CONFIG.pricing.mp3.storageMultiplier;
    const totalCostDollars = baseCostDollars * storageMultiplier;

    const usageResult = await usageLogger.logUsageAndDeductCredits({
      userId,
      bookId: params.bookId,
      operationType: 'tts',
      modelName: params.ttsModel,
      provider: params.ttsModel.split('/')[0] || 'google',
      costDollars: totalCostDollars,
      endpoint: '/api/exports/translated-section-audio',
      module: 'Export Studio',
      action: 'TTS Audio Generate',
    });

    // 5. Build metadata and complete job
    const metadata = setStorageRef(
      createAudioMetadata({
        audio_duration_ms: result.audioDurationMs,
        format: 'mp3',
        tts_model: params.ttsModel,
        tts_voice: params.ttsVoice,
        character_count: result.characterCount,
      }),
      storageRef
    );

    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: result.audioBuffer.length,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata, // buildFileUrl uses storage reference here
    });

    logger.info(`${LOG_PREFIX} Job completed`, {
      context: 'processSingleTTSJob',
      metadata: { jobId, sectionId: section.id, processingDurationMs, characterCount: result.characterCount },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`${LOG_PREFIX} Job failed`, {
      context: 'processSingleTTSJob',
      metadata: { jobId, sectionId: section.id, error: errorMessage },
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}

// ============================================
// ORCHESTRATOR CONFIG
// ============================================

const singleTTSConfig: ExportConfig<InitiateTranslatedSectionAudioRequestBody, TranslatedSectionContext> = {
  exportType: 'translated-section-audio',
  requestSchema: initiateTranslatedSectionAudioRequestSchema,
  logPrefix: LOG_PREFIX,

  // Canonical estimate path — uses the same TTS estimator the worker bills
  // against, computed against the translated content length.
  estimateCost: async (params, context) =>
    estimateTTSCredits({
      text: context.section.translatedContent,
      model: params.ttsModel,
      modelConfigService: initializeModelConfigService(createExportServiceClient()),
    }),

  // Model access validation (before job creation)
  preValidation: async (params, userId) => {
    try {
      await validateModelAccess(params.ttsModel, userId);
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Model access denied' };
    }
    return { valid: true };
  },

  // @ts-expect-error TS2719: dual SupabaseClient type conflict (two incompatible module instances)
  fetchContext: async (params, userId, supabase) => {
    // Fetch the single section by required sectionId
    const { data: sectionData, error: sectionError } = await supabase
      .from('cnt_book_sections')
      .select('id, name, translations')
      .eq('id', params.sectionId)
      .eq('book_id', params.bookId)
      .single();

    if (sectionError || !sectionData) {
      throw new Error('Section not found');
    }

    const translations = (sectionData.translations as unknown as Record<string, SectionTranslation>) || {};
    const t = translations[params.targetLocale];

    if (!t?.content) {
      throw new Error('No translation exists for this section and locale');
    }

    if (t?.ttsAudio?.storagePath) {
      throw new Error('This section already has TTS audio for this locale');
    }

    return {
      section: {
        id: sectionData.id,
        name: sectionData.name,
        translatedName: t.name,
        translatedContent: t.content,
      },
    };
  },

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
    export_type: 'translated-section-audio',
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
    export_type: 'translated-section-audio',
  }),

  processJob: async (jobId, userId, params, context) => {
    processSingleTTSJob(jobId, userId, params, context!).catch((err) => {
      logger.error(`${LOG_PREFIX} Background worker error`, {
        context: 'processJob',
        metadata: { jobId, error: err instanceof Error ? err.message : String(err) },
      });
    });
  },

  buildResponse: (jobId, params) => ({
    success: true,
    jobId,
    sectionId: params.sectionId,
    status: 'PENDING' as const,
    message: 'TTS generation started',
  }),
};

// ============================================
// HANDLER
// ============================================

export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(singleTTSConfig);
  return orchestrator.handle(request);
}
