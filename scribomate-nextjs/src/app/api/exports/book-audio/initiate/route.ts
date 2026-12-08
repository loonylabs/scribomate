/**
 * POST /api/exports/book-audio/initiate
 *
 * Initiates an asynchronous full-book audio export job.
 * Merges all section audios into a single MP3 with spoken section headers.
 *
 * Prerequisites:
 * - All sections must have completed audio exports
 *
 * @since Full Book Audio Feature v1.0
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
  type ValidationResult,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createAudioMetadata, type ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { bookAudioMergeService, type BookAudioHeaderMode } from '@/lib/services/bookAudioMerge.service';
import { initializeModelConfigService } from '@/services/quota/model-config.service';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { BookDataRepository } from '@/repositories/book-data.repository';

// Set max duration for API route (10 minutes - larger files need more time)
export const maxDuration = 600;

// Request parameters type
interface BookAudioParams {
  bookId: string;
  language: string;
  voice: string;
  headerMode: BookAudioHeaderMode;
}

// Context passed between validation and processing
interface BookAudioContext {
  book: { id: string; title: string };
  audioCheck: {
    allHaveAudio: boolean;
    totalSections: number;
    sectionsWithAudio: number;
    missingSections: string[];
  };
}

// Request validation schema. CRITICAL: any new field MUST be added here —
// Zod's z.object() strips unknown keys silently.
const requestSchema = z.object({
  bookId: z.string().uuid('Invalid book ID format'),
  language: z.string().min(2).max(5).optional().default('de'),
  voice: z.string().min(1).optional().default(EXPORT_CONFIG.bookAudio.defaultHeaderVoice),
  headerMode: z
    .enum(['with-section-headers', 'title-only'])
    .optional()
    .default('with-section-headers'),
});

// Export configuration for book audio
const bookAudioConfig: ExportConfig<BookAudioParams, BookAudioContext> = {
  exportType: 'book-audio',
  requestSchema,
  logPrefix: 'Book Audio',

  // Fixed-cost book-audio export — estimate is the per-job config value.
  estimateCost: () => EXPORT_CONFIG.pricing.bookAudio.fixedCredits,

  // Fetch audio availability check for context
  fetchContext: async (params, userId, supabase) => {
    // Get book title
    const { data: book } = await supabase
      .from('cnt_books')
      .select('id, title')
      .eq('id', params.bookId)
      .eq('user_id', userId)
      .single();

    // Check if all sections have audio
    const audioCheck = await bookAudioMergeService.checkAllSectionsHaveAudio(
      params.bookId,
      userId
    );

    return {
      book: book as { id: string; title: string },
      audioCheck,
    };
  },

  // Pre-validation - check all sections have audio + model access
  preValidation: async (params, userId, supabase, context): Promise<ValidationResult> => {
    // Validate model access for the header TTS model
    try {
      await validateModelAccess(EXPORT_CONFIG.bookAudio.headerTtsModel, userId);
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Model access denied' };
    }

    if (!context.audioCheck.allHaveAudio) {
      return {
        valid: false,
        error: 'Not all sections have audio',
        details: {
          code: 'MISSING_SECTION_AUDIO',
          totalSections: context.audioCheck.totalSections,
          sectionsWithAudio: context.audioCheck.sectionsWithAudio,
          missingSections: context.audioCheck.missingSections,
        },
      };
    }
    return { valid: true };
  },

  // Build job data
  jobPayload: (userId, params) => ({
    book_id: params.bookId,
    section_id: null, // null indicates full-book export
  }),

  // Duplicate detection filters
  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: null,
  }),

  // Background worker
  processJob: async (jobId, userId, params, context) => {
    await processBookAudioExportJob(jobId, userId, params);
  },

  // Build success response
  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING',
    bookId: params.bookId,
    sectionCount: context.audioCheck.totalSections,
    estimatedWaitMs: context.audioCheck.totalSections * 5000,
    message: 'Full book audio export started. You will be notified when ready.',
  }),
};

// Create orchestrator instance
const orchestrator = new ExportJobOrchestrator(bookAudioConfig);

/**
 * POST handler - delegates to orchestrator
 */
export async function POST(request: NextRequest) {
  return orchestrator.handle(request);
}

/**
 * Background worker function
 * Processes full book audio export job asynchronously
 */
async function processBookAudioExportJob(
  jobId: string,
  userId: string,
  params: BookAudioParams
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    // 1. Update job status → PROCESSING
    await markJobProcessing(supabase, jobId);
    logger.info('Job started processing', { context: 'Book Audio', metadata: { jobId } });

    // 1a. Persist the user's voice + mode picks per book so the UI can
    // pre-select them on next visit. Skipped when nothing changed (avoids
    // bumping `_meta.saveCount` for compact-widget regenerates that don't
    // touch the picks). Non-fatal: persistence failure must not block the job.
    try {
      const repo = new BookDataRepository(supabase);
      const { bookData } = await repo.readBookData(params.bookId);
      const stored = bookData.bookAudio as { voice?: string; headerMode?: string } | undefined;
      const changed = stored?.voice !== params.voice || stored?.headerMode !== params.headerMode;
      if (changed) {
        await repo.updateBookData(params.bookId, (current) => ({
          ...current,
          bookAudio: {
            voice: params.voice,
            headerMode: params.headerMode,
          },
        }));
      }
    } catch (persistError) {
      logger.error('Failed to persist book_data.bookAudio (non-fatal)', {
        context: 'Book Audio',
        metadata: { jobId, bookId: params.bookId },
        error: persistError instanceof Error ? persistError.message : String(persistError),
      });
    }

    // 2. Validate storage auth (Google Drive token check before expensive operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processBookAudioExportJob');
    if (storageAuth.aborted) return;

    // 3. Merge all section audios with headers
    const result = await bookAudioMergeService.mergeBookAudio(
      params.bookId,
      userId,
      params.language,
      params.voice,
      params.headerMode
    );

    logger.info('Audio merged', { context: 'Book Audio', metadata: { jobId, sectionCount: result.sectionCount, totalSizeBytes: result.totalSizeBytes } });

    // 4. Upload to Storage via Adapter with retry (GDSA-06)
    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(result.audioBuffer, {
          fileName: 'book_full.mp3',
          folder: `${userId}/${params.bookId}/audio`,
          mimeType: 'audio/mpeg',
          authToken: currentAuthToken || undefined,
        }),
      'Book Audio Upload',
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

    // file_url is deprecated; consumer reads buildDownloadUrl(job) at request time.
    const fileSize = result.audioBuffer.length;

    logger.info('Audio uploaded to storage', { context: 'Book Audio', metadata: { jobId, provider: storageRef.provider } });

    // 5. Calculate costs
    const fixedCredits = EXPORT_CONFIG.pricing.bookAudio.fixedCredits;
    const modelConfigService = initializeModelConfigService(supabase);
    const headerTtsModel = EXPORT_CONFIG.bookAudio.headerTtsModel;
    const headerTtsCostDollars = await modelConfigService.calculateTTSCost(
      headerTtsModel,
      result.headerCharacterCount
    );

    const storageMultiplier = EXPORT_CONFIG.pricing.mp3.storageMultiplier;
    const totalHeaderTtsCost = headerTtsCostDollars * storageMultiplier;
    const fixedCostDollars = fixedCredits / 100000;
    const totalCostDollars = fixedCostDollars + totalHeaderTtsCost;

    logger.info('Job cost calculated', { context: 'Book Audio', metadata: { jobId, fixedCostDollars, totalHeaderTtsCost, totalCostDollars } });

    // 6. Deduct credits
    const usageLogger = new UsageLoggerService(supabase);
    const usageResult = await usageLogger.logUsageAndDeductCredits({
      userId,
      bookId: params.bookId,
      operationType: 'book-audio',
      modelName: headerTtsModel,
      provider: 'google',
      costDollars: totalCostDollars,
      endpoint: '/api/exports/book-audio',
      module: 'System',
      action: 'Book Audio Merge',
    });

    logger.info('Credits deducted', { context: 'Book Audio', metadata: { jobId, creditsDeducted: usageResult.creditsDeducted } });

    // 7. Build metadata with storage reference
    const baseMetadata = createAudioMetadata({
      duration_ms: result.totalDurationMs,
      audio_duration_ms: result.totalAudioDurationMs,
      format: 'mp3',
      tts_model: headerTtsModel,
      tts_voice: params.voice,
      character_count: result.headerCharacterCount,
      header_mode: params.headerMode,
    });

    const metadata = setStorageRef(baseMetadata, storageRef);

    // 8. Update job → COMPLETED
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: totalCostDollars,
      metadata, // Includes storage reference — buildFileUrl uses this on read
    });

    logger.info('Job completed successfully', { context: 'Book Audio', metadata: { jobId, processingDurationMs } });
  } catch (error) {
    // Handle storage errors with user-friendly messages (GDSA-06)
    let errorMessage: string;
    if (error instanceof StorageAdapterError) {
      errorMessage = getUserFriendlyErrorMessage(error);
      logger.error('Storage error in book audio export', {
        context: 'Book Audio',
        error: errorMessage,
        metadata: { jobId, errorCode: error.code, provider: error.provider },
      });
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Job failed', { context: 'Book Audio', metadata: { jobId }, error: errorMessage });
    }
    await markJobError(supabase, jobId, errorMessage);
  }
}
