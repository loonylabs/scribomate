/**
 * POST /api/exports/epub/initiate
 *
 * Initiates an EPUB export job via ExportJobOrchestrator.
 * Generates a Fixed-Layout EPUB 3.0 from the book's EpubBookLayout.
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
import { createEPUBMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { generateEPUB, type GenerateEPUBInput } from '@/lib/services/epub/epubExport.service';
import type { EpubBookLayout } from '@/shared/types/tti.layout.types';
import { logger } from '@/lib/logging';

// Set max duration for API route (3 minutes)
export const maxDuration = 180;

// ── Request Schema ──────────────────────────────────────────────────────────

const EpubExportParamsSchema = z.object({
  bookId: z.string().uuid(),
});

interface EpubExportParams {
  bookId: string;
}

interface EpubExportContext {
  bookTitle: string;
  author: string;
  language: 'de' | 'en';
  layout: EpubBookLayout;
}

// ── Background Worker ───────────────────────────────────────────────────────

async function processEpubExportJob(
  jobId: string,
  userId: string,
  params: EpubExportParams,
  context: EpubExportContext
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    logger.info('[EPUB Export] Job started', {
      context: 'processEpubExportJob',
      metadata: { jobId, bookId: params.bookId, pageCount: context.layout.pages.length },
    });

    // 1. Mark PROCESSING
    await markJobProcessing(supabase, jobId);

    // 2. Validate storage auth (Google Drive token check before expensive operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processEpubExportJob');
    if (storageAuth.aborted) return;

    // 3. Generate EPUB
    const epubInput: GenerateEPUBInput = {
      bookId: params.bookId,
      userId,
      title: context.bookTitle,
      author: context.author,
      language: context.language,
      layout: context.layout,
    };

    const result = await generateEPUB(epubInput);

    // 4. Upload to storage via adapter with retry (supports Supabase + GDrive)
    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(result.buffer, {
          fileName: 'export.epub',
          folder: `${userId}/${params.bookId}/epub`,
          mimeType: 'application/epub+zip',
          authToken: currentAuthToken || undefined,
        }),
      'EPUB Upload',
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

    // 5. The legacy `sys_jobs_export.file_url` column is no longer the
    //    source of truth for asset URLs — read-time resolution uses
    //    `buildMediaRef(job)` / `buildDownloadUrl(job)` from the
    //    `metadata.storage` reference. Leaving `file_url` unset to avoid
    //    re-introducing a Railway-proxy URL that nothing reads anymore.

    logger.debug('[EPUB Export] Uploaded to storage', {
      context: 'processEpubExportJob',
      metadata: { jobId, provider: storageRef.provider },
    });

    // 6. Deduct credits
    const epubCostCredits = EXPORT_CONFIG.pricing.epub.credits;
    const epubCostDollars = epubCostCredits / 100000;

    const usageLogger = new UsageLoggerService(supabase);
    const usageResult = await usageLogger.logUsageAndDeductCredits({
      userId,
      bookId: params.bookId,
      operationType: 'pdf_export', // EPUB uses same billing category as PDF
      modelName: undefined,
      provider: 'internal',
      costDollars: epubCostDollars,
      endpoint: '/api/exports/epub/initiate',
      module: 'System',
      action: 'EPUB Export',
    });

    // 7. Build metadata with storage reference
    const baseMetadata = createEPUBMetadata({
      page_count: result.pageCount,
      format_version: '3.0',
      layout_type: 'fixed-layout',
      cover_included: result.hasCover,
    });

    const metadata = setStorageRef(baseMetadata, storageRef);

    // 8. Mark COMPLETED
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: result.buffer.length,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: epubCostDollars,
      metadata, // buildFileUrl uses storage reference here
    });

    logger.info('[EPUB Export] Job completed', {
      context: 'processEpubExportJob',
      metadata: {
        jobId,
        processingDurationMs,
        fileSize: result.buffer.length,
        pageCount: result.pageCount,
        imageCount: result.imageCount,
        storageProvider: storageRef.provider,
      },
    });
  } catch (error) {
    // Handle storage errors with user-friendly messages
    let errorMessage: string;
    if (error instanceof StorageAdapterError) {
      errorMessage = getUserFriendlyErrorMessage(error);
      logger.error('[EPUB Export] Storage error', {
        context: 'processEpubExportJob',
        error: errorMessage,
        metadata: { jobId, errorCode: error.code, provider: error.provider },
      });
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('[EPUB Export] Job failed', {
        context: 'processEpubExportJob',
        metadata: { jobId, error: errorMessage },
      });
    }
    await markJobError(supabase, jobId, errorMessage);
  }
}

// ── ExportJobOrchestrator Config ────────────────────────────────────────────

const epubExportConfig: ExportConfig<EpubExportParams, EpubExportContext> = {
  exportType: 'epub',
  requestSchema: EpubExportParamsSchema,
  logPrefix: '[EPUB Export]',

  initialMetadata: () => createEPUBMetadata({ format_version: '3.0', layout_type: 'fixed-layout' }),

  estimateCost: () => EXPORT_CONFIG.pricing.epub.credits,

  fetchContext: async (params, userId, supabase) => {
    // Fetch book data including epub layout
    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('title, book_data, user_id')
      .eq('id', params.bookId)
      .eq('user_id', userId)
      .single();

    if (error || !book) {
      throw new Error('Book not found or access denied');
    }

    const bookData = (book.book_data || {}) as Record<string, unknown>;
    const illustration = (bookData.illustration || {}) as Record<string, unknown>;
    const momentLayout = (illustration.momentLayout || {}) as Record<string, unknown>;
    const epubLayout = momentLayout.epubLayout as EpubBookLayout | undefined;

    if (!epubLayout || !epubLayout.pages || epubLayout.pages.length === 0) {
      throw new Error('No EPUB layout found. Generate pages first.');
    }

    // Get author from user profile
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('display_name')
      .eq('id', userId)
      .single();

    const author = profile?.display_name || 'Unknown Author';
    const bookBook = (bookData.book || {}) as Record<string, unknown>;
    const language = ((bookBook.language as string) || 'de') as 'de' | 'en';

    return {
      bookTitle: book.title || 'Untitled Book',
      author,
      language,
      layout: epubLayout,
    };
  },

  preValidation: async (_params, _userId, _supabase, context) => {
    if (!context) return { valid: false, error: 'Missing context' };
    if (context.layout.pages.length === 0) {
      return { valid: false, error: 'Book has no pages. Generate pages first.' };
    }
    return { valid: true };
  },

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'epub',
  }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    export_type: 'epub',
  }),

  processJob: async (jobId, userId, params, context) => {
    processEpubExportJob(jobId, userId, params, context!).catch((err) => {
      logger.error('[EPUB Export] Background worker error', {
        context: 'processJob',
        metadata: { jobId, error: err instanceof Error ? err.message : String(err) },
      });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    bookId: params.bookId,
    bookTitle: context?.bookTitle || 'Unknown',
    pageCount: context?.layout.pages.length || 0,
    estimatedWaitMs: EXPORT_CONFIG.timeouts.epub,
    message: 'EPUB generation started',
  }),
};

// ── POST Handler ────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(epubExportConfig);
  return orchestrator.handle(request);
}
