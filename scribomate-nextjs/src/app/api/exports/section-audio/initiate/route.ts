/**
 * POST /api/exports/section-audio/initiate
 *
 * Initiates an asynchronous audio export job for a single section.
 * Creates a job record, spawns a worker, and returns immediately.
 *
 * @since Audio Export Feature v1.0
 * @updated Audio/Export Refactoring v1.0 - Uses ExportJobOrchestrator
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { logger } from '@/lib/logging';
import {
  ExportJobOrchestrator,
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
  type ExportConfig,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createAudioMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { audioExportService } from '@/lib/services/audioExport.service';
import { initializeModelConfigService } from '@/services/quota/model-config.service';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import type { StorageReference } from '@/lib/storage/types';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import type { SectionTranslation, SectionTranslationTTS, SectionTranslations } from '@/shared/types/translation.types';
import { GEMINI_TTS_MODEL, SINGLE_VOICE_SOURCE, LANGUAGE_MAP, canonicalTtsModel, isGeminiTtsModel } from '@/lib/voice/constants';
import { resolveEffectiveNarratorStyle } from '@/lib/voice/stylePromptPresets';
import { isValidBookType } from '@/shared/config/book-types.config';
import { defaultProfileForSource } from '@/lib/services/audio-mastering';
import { runMasteringPostStep, type MasteringPostStepResult } from '@/lib/services/audio-mastering/postProcess';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import { estimateTTSCredits } from '@/lib/quota/estimators';

// Default TTS model — Gemini 3.8 Flash TTS (EU multi-region), single-voice path via
// `synthesize()` (1 speaker). The multi-voice dialog runs on ElevenLabs (separate route).
const DEFAULT_TTS_MODEL = GEMINI_TTS_MODEL;
const DEFAULT_TTS_VOICE = 'Aoede';

// Set max duration for API route (5 minutes)
export const maxDuration = 300;

// Request parameters type
interface SectionAudioParams {
  bookId: string;
  sectionId: string;
  ttsModel: string;
  ttsVoice: string;
  language?: 'de' | 'en';
}

// Context passed between validation and processing
interface SectionAudioContext {
  book: { id: string; title: string };
  section: { id: string; name: string };
  /** The exact text the worker will synthesise — pulled via
   *  getPrioritizedSectionContent (rewrite > selected_draft). Reused by
   *  estimateCost so the credit estimate is computed from the same text the
   *  worker actually bills against. */
  synthesisText: string;
}

// Request validation schema
const requestSchema = z.object({
  bookId: z.string().uuid('Invalid book ID format'),
  sectionId: z.string().uuid('Invalid section ID format'),
  ttsModel: z.string().optional().default(DEFAULT_TTS_MODEL).transform(canonicalTtsModel),
  ttsVoice: z.string().optional().default(DEFAULT_TTS_VOICE),
  language: z.enum(['de', 'en']).optional(),
});

// Export configuration for section audio
const sectionAudioConfig: ExportConfig<SectionAudioParams, SectionAudioContext> = {
  exportType: 'section-audio',
  requestSchema,
  logPrefix: 'Audio Exports',

  // Canonical estimate path — shares the estimator with the worker.
  // The Layer-4 drift-test asserts route-estimate === worker-deduction.
  estimateCost: async (params, context) => {
    const modelConfigService = initializeModelConfigService(
      // service-role read is needed for the cfg_models pricing lookup.
      // ModelConfigService caches the result so the worker's subsequent
      // initializeModelConfigService call is a cache hit, not a re-read.
      createExportServiceClient()
    );
    return estimateTTSCredits({
      text: context.synthesisText,
      model: params.ttsModel,
      modelConfigService,
    });
  },

  // Fetch section info + the canonical synthesis text. The worker calls
  // audioExportService.generateSectionAudio without language plumbing →
  // synthesises canonical content via getPrioritizedSectionContent. The
  // estimate uses the same text so estimate and billing stay in sync.
  fetchContext: async (params, userId, supabase) => {
    const { data: section, error: sectionError } = await supabase
      .from('cnt_book_sections')
      .select('id, name, rewrite, selected_draft')
      .eq('id', params.sectionId)
      .eq('book_id', params.bookId)
      .single();

    if (sectionError || !section) {
      throw new Error('Section not found');
    }

    const { data: book } = await supabase
      .from('cnt_books')
      .select('id, title')
      .eq('id', params.bookId)
      .eq('user_id', userId)
      .single();

    const synthesisText = getPrioritizedSectionContent({
      rewrite: section.rewrite as { content?: string } | null,
      selected_draft: section.selected_draft as { content?: string } | null,
    });

    return {
      book: book as { id: string; title: string },
      section: { id: section.id, name: section.name },
      synthesisText,
    };
  },

  // Model access validation (before job creation)
  preValidation: async (params, userId) => {
    try {
      await validateModelAccess(params.ttsModel, userId);
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Model access denied' };
    }
    return { valid: true };
  },

  // Build job data
  jobPayload: (userId, params) => ({
    book_id: params.bookId,
    section_id: params.sectionId,
  }),

  // Duplicate detection filters
  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
  }),

  // Background worker
  processJob: async (jobId, userId, params, context) => {
    await processAudioExportJob(jobId, userId, params);
  },

  // Build success response
  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING',
    sectionId: params.sectionId,
    sectionName: context.section.name,
    estimatedWaitMs: 10000,
    message: 'Audio export job created. You will be notified when ready.',
  }),
};

// Create orchestrator instance
const orchestrator = new ExportJobOrchestrator(sectionAudioConfig);

/**
 * POST handler - delegates to orchestrator
 */
export async function POST(request: NextRequest) {
  return orchestrator.handle(request);
}

/**
 * Background worker function
 * Processes audio export job asynchronously
 */
async function processAudioExportJob(
  jobId: string,
  userId: string,
  params: SectionAudioParams
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    // 1. Update job status → PROCESSING
    await markJobProcessing(supabase, jobId);
    logger.info('Job started processing', { context: 'Audio Exports', metadata: { jobId } });

    // 2. Validate storage auth (Google Drive token check before expensive operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processAudioExportJob');
    if (storageAuth.aborted) return;

    // 3. Generate audio with selected TTS model and voice
    // Load model capabilities to get provider-specific options (e.g., edenaiProvider for EdenAI models)
    const modelConfigService = initializeModelConfigService(supabase);
    const modelCost = await modelConfigService.getModelCost(params.ttsModel);
    const capabilities = modelCost?.capabilities as Record<string, unknown> | undefined;

    // For EdenAI voices, extract voice_id from the voice string (e.g., 'de_Aria' → voice_id: 'Aria', voice: 'de')
    // The voice_id field is used by EdenAI to select specific provider voices (e.g., ElevenLabs)
    const edenaiVoiceId = capabilities?.edenaiVoiceIdFromVoice
      ? extractEdenAIVoiceId(params.ttsVoice)
      : undefined;

    // Derive style prompt for Gemini single-voice path: per-book custom prompt takes precedence,
    // fallback is a gender-based default derived from the selected voice.
    const { data: bookDataForStyle } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', params.bookId)
      .single();

    const bookDataBook = (bookDataForStyle as { book_data?: Record<string, any> } | null)
      ?.book_data?.book as Record<string, any> | undefined;
    const bookLangForStyle = (bookDataBook?.language ?? 'de') as 'de' | 'en';
    const bookTypeRaw = bookDataBook?.bookType;
    const bookTypeForStyle = typeof bookTypeRaw === 'string' && isValidBookType(bookTypeRaw) ? bookTypeRaw : null;
    // Gender-free: the voice fixes the gender. Same resolution the voice picker uses to
    // choose its preview (custom text > book-type default preset > generic narrator).
    const effectiveStylePrompt = resolveEffectiveNarratorStyle(
      typeof bookDataBook?.audioNarratorStylePrompt === 'string' ? bookDataBook.audioNarratorStylePrompt : null,
      bookTypeForStyle,
      bookLangForStyle,
    );

    const result = await audioExportService.generateSectionAudio(
      params.sectionId,
      userId,
      params.bookId,
      {
        voice: params.ttsVoice,
        modelName: params.ttsModel,
        edenaiProvider: capabilities?.edenaiProvider as string | undefined,
        edenaiSettings: capabilities?.edenaiSettings as Record<string, string> | undefined,
        edenaiVoiceId,
        fishAudioModel: capabilities?.fishAudioModel as string | undefined,
        geminiStylePrompt: effectiveStylePrompt,
        geminiModel: capabilities?.geminiModel as string | undefined,
        languageCode: LANGUAGE_MAP[bookLangForStyle],
        providerOptions: capabilities?.providerOptions as Record<string, unknown> | undefined,
      }
    );

    logger.info('Audio generated', { context: 'Audio Exports', metadata: { jobId, bytes: result.audioBuffer.length, durationMs: result.durationMs, voice: params.ttsVoice } });

    // 4. Upload to Storage via Adapter with retry (GDSA-06)
    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(result.audioBuffer, {
          fileName: `section_${params.sectionId}.mp3`,
          folder: `${userId}/${params.bookId}/audio`,
          mimeType: 'audio/mpeg',
          authToken: currentAuthToken || undefined,
        }),
      'Section Audio Upload',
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

    // `file_url` column is deprecated; UI plays section audio via
    // `<GDriveAudio mediaRef={…}>` which resolves the GDrive fileId to a
    // blob URL. Persist the bare fileId to keep server-internal callers
    // happy without re-introducing a Railway-proxy URL.
    const fileUrl = storageRef.provider === 'google_drive' ? storageRef.fileId : '';
    const fileSize = result.audioBuffer.length;

    logger.info('Audio uploaded to storage', { context: 'Audio Exports', metadata: { jobId, provider: storageRef.provider } });

    // 5. Calculate TTS cost WITH storage multiplier (reuse modelConfigService from step 3)
    const baseCostDollars = await modelConfigService.calculateTTSCost(
      params.ttsModel,
      result.characterCount
    );
    const storageMultiplier = EXPORT_CONFIG.pricing.mp3.storageMultiplier;
    const totalCostDollars = baseCostDollars * storageMultiplier;

    logger.info('Job cost calculated', { context: 'Audio Exports', metadata: { jobId, baseCostDollars, storageMultiplier, totalCostDollars } });

    const usageLogger = new UsageLoggerService(supabase);
    const usageResult = await usageLogger.logUsageAndDeductCredits({
      userId,
      bookId: params.bookId,
      operationType: 'tts',
      modelName: params.ttsModel,
      provider: params.ttsModel.split('/')[0] || 'google',
      costDollars: totalCostDollars,
      endpoint: '/api/exports/section-audio',
      module: 'Export Studio',
      // Same UsageAction for new and legacy paths — model field distinguishes.
      // SINGLE_VOICE_TTS_ACTION_NAME is reserved for response payloads
      // (mirrors DIALOG_TTS_ACTION_NAME semantics), not for UsageAction.
      action: 'TTS Audio Generate',
    });

    logger.info('Credits deducted', { context: 'Audio Exports', metadata: { jobId, creditsDeducted: usageResult.creditsDeducted } });

    // 6. Build metadata with storage reference
    const baseMetadata = createAudioMetadata({
      duration_ms: result.durationMs,
      audio_duration_ms: result.audioDurationMs,
      format: result.format,
      tts_model: params.ttsModel,
      tts_voice: params.ttsVoice,
      character_count: result.characterCount,
    });

    const metadata = setStorageRef(baseMetadata, storageRef);

    // Source marker for new-pipeline audios — `single-v2-gemini-3.1` for
    // Gemini 3.1 single-voice, `undefined` for legacy models. Used both for
    // mastering profile selection (6b) and the persisted ttsAudio.source
    // field (step 8).
    const ttsSource: SectionTranslationTTS['source'] | undefined =
      isGeminiTtsModel(params.ttsModel) ? SINGLE_VOICE_SOURCE : undefined;

    // 6b. Auto-mastering as post-processing step.
    //
    // Runs synchronously inside the same job — the job stays in PROCESSING
    // until both TTS and mastering have completed, so the user sees a single
    // unified progress indicator. Mastering is FREE for the user; the
    // standalone audio-master endpoint stays in place as a manual fallback
    // (the MasterButton becomes visible automatically when masteredStoragePath
    // is missing — i.e. mastering failed or this is a legacy audio).
    //
    // Failure model: on any pipeline / storage error, swallow and continue.
    // The TTS result has already been uploaded + paid for; we never want a
    // mastering hiccup to lose the TTS audio. The user can retry mastering
    // manually via the MasterButton fallback.
    const masteringProfile = defaultProfileForSource(ttsSource);
    const masteredFolder = `${userId}/${params.bookId}/audio`;
    const masteredFileName = `section_${params.sectionId}_mastered.mp3`;
    const originalRef: StorageReference =
      storageRef.provider === 'google_drive'
        ? {
            provider: 'google_drive',
            fileId: storageRef.fileId,
            mimeType: 'audio/mpeg',
            uploadedAt: new Date().toISOString(),
          }
        : {
            provider: 'supabase',
            bucket: storageRef.bucket,
            path: storageRef.path,
            mimeType: 'audio/mpeg',
            uploadedAt: new Date().toISOString(),
          };

    let masteringResult: MasteringPostStepResult | null = null;
    try {
      masteringResult = await runMasteringPostStep({
        originalRef,
        destFolder: masteredFolder,
        destFileName: masteredFileName,
        profile: masteringProfile,
        adminClient: supabase,
        userId,
        authToken: currentAuthToken ?? undefined,
        // Wrap the refresh callback so the outer `currentAuthToken` is
        // updated when mastering's upload triggers a refresh — the
        // post-mastering stale-cleanup `adapter.deleteFile` below uses
        // `currentAuthToken` and would otherwise see a stale value.
        refreshAuthToken: storageAuth.refreshCallback
          ? async () => {
              const newToken = await storageAuth.refreshCallback!();
              if (newToken) currentAuthToken = newToken;
              return newToken;
            }
          : undefined,
      });
      logger.info('Auto-mastering completed', {
        context: 'Audio Exports',
        metadata: {
          jobId,
          masteredStoragePath: masteringResult.masteredStoragePath,
          masteringVersion: masteringResult.masteringVersion,
          inputLufs: masteringResult.measurement.inputLufs,
          outputLufs: masteringResult.measurement.outputLufs,
        },
      });
    } catch (masteringError) {
      logger.warn('Auto-mastering failed (non-fatal — TTS result preserved)', {
        context: 'Audio Exports',
        metadata: { jobId, sectionId: params.sectionId },
        error: masteringError instanceof Error ? masteringError.message : String(masteringError),
      });
    }

    // 7. Update job → COMPLETED
    // Include masteredFileId when auto-mastering succeeded so the internal
    // proxy can resolve the mastered file's userId without relying on the
    // (non-fatal) translations write-back.
    const completedMetadata = masteringResult
      ? { ...metadata, masteredFileId: masteringResult.masteredStoragePath }
      : metadata;

    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata: completedMetadata,
    });

    // 8. Write-back canonical ttsAudio state to cnt_book_sections (AUD01)
    // Non-fatal: job is already COMPLETED, write-back failure only affects canonical state
    try {
      // Fetch book language (Option B: separate select in worker)
      const { data: bookData } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', params.bookId)
        .single();

      const bookLanguage: string =
        (bookData as { book_data?: Record<string, any> } | null)?.book_data?.book?.language ?? 'de';

      // Read-Merge-Write: preserve existing translations
      const { data: sectionData } = await supabase
        .from('cnt_book_sections')
        .select('translations')
        .eq('id', params.sectionId)
        .single();

      const existingTranslations = (sectionData?.translations as unknown as SectionTranslations) ?? {};
      const existingLocaleEntry: SectionTranslation = existingTranslations[bookLanguage] ?? {};

      // AM03 → AM04: a fresh TTS render invalidates any pre-existing mastered
      // file. Auto-mastering above produces a new mastered file (when
      // `masteringResult` is non-null), so we delete the stale one and rely
      // on the new mastered* fields below. When auto-mastering failed, we
      // still delete the stale file so the player doesn't pair the new
      // original with an outdated master — the MasterButton will then
      // surface as the manual retry path.
      const oldMasteredFileId = existingLocaleEntry.ttsAudio?.masteredStoragePath;
      if (oldMasteredFileId && storageRef.provider === 'google_drive') {
        try {
          await adapter.deleteFile(
            {
              provider: 'google_drive',
              fileId: oldMasteredFileId,
              mimeType: 'audio/mpeg',
              uploadedAt: new Date().toISOString(),
            },
            currentAuthToken || undefined,
          );
          logger.info('Deleted stale mastered file after TTS regeneration', {
            context: 'Audio Exports',
            metadata: { jobId, sectionId: params.sectionId, oldMasteredFileId },
          });
        } catch (delErr) {
          logger.warn('Failed to delete stale mastered file (non-fatal)', {
            context: 'Audio Exports',
            metadata: { jobId, sectionId: params.sectionId, oldMasteredFileId },
            error: delErr instanceof Error ? delErr.message : String(delErr),
          });
        }
      }

      // For Supabase: storageRef.path is the bucket path.
      // For Google Drive: storageRef has no path — use fileId or fileUrl as stable reference.
      const resolvedStoragePath =
        storageRef.provider === 'supabase'
          ? storageRef.path
          : storageRef.provider === 'google_drive'
            ? storageRef.fileId
            : fileUrl;

      const ttsAudioEntry: SectionTranslationTTS = {
        storagePath: resolvedStoragePath,
        audioDurationMs: result.audioDurationMs ?? result.durationMs ?? 0,
        ttsModel: params.ttsModel,
        ttsVoice: params.ttsVoice,
        ttsStylePrompt: effectiveStylePrompt ?? undefined,
        generatedAt: new Date().toISOString(),
        ...(ttsSource ? { source: ttsSource } : {}),
        // AM04: include mastered* fields when auto-mastering succeeded above.
        // When mastering failed, these are intentionally omitted so the
        // MasterButton surfaces as the manual retry path.
        ...(masteringResult
          ? {
              masteredStoragePath: masteringResult.masteredStoragePath,
              masteringVersion: masteringResult.masteringVersion,
              masteredAt: masteringResult.masteredAt,
            }
          : {}),
      };

      const updatedTranslations: SectionTranslations = {
        ...existingTranslations,
        [bookLanguage]: {
          ...existingLocaleEntry,
          ttsAudio: ttsAudioEntry,
        },
      };

      await supabase
        .from('cnt_book_sections')
        .update({ translations: updatedTranslations as any })
        .eq('id', params.sectionId);

      logger.info('ttsAudio written to section translations', {
        context: 'Audio Exports',
        metadata: { jobId, sectionId: params.sectionId, bookLanguage },
      });
    } catch (writeBackError) {
      logger.warn('Failed to write ttsAudio back to section (non-fatal)', {
        context: 'Audio Exports',
        metadata: { jobId, sectionId: params.sectionId },
        error: writeBackError instanceof Error ? writeBackError.message : String(writeBackError),
      });
    }

    logger.info('Job completed successfully', { context: 'Audio Exports', metadata: { jobId, processingDurationMs } });
  } catch (error) {
    // Handle storage errors with user-friendly messages (GDSA-06)
    let errorMessage: string;
    if (error instanceof StorageAdapterError) {
      errorMessage = getUserFriendlyErrorMessage(error);
      logger.error('Storage error in section audio export', {
        context: 'Audio Exports',
        error: errorMessage,
        metadata: { jobId, errorCode: error.code, provider: error.provider },
      });
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Job failed', { context: 'Audio Exports', metadata: { jobId }, error: errorMessage });
    }
    await markJobError(supabase, jobId, errorMessage);
  }
}

/**
 * Extract EdenAI voice_id from a compound voice string.
 * E.g., 'de_Aria' → 'Aria', 'en_George' → 'George'
 * Used for ElevenLabs voices where the voice name must be passed via voice_id parameter.
 */
function extractEdenAIVoiceId(voice: string): string | undefined {
  const parts = voice.split('_');
  if (parts.length >= 2) {
    return parts.slice(1).join('_'); // Everything after the language prefix
  }
  return undefined;
}
