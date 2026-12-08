/**
 * POST /api/exports/initiate
 *
 * Initiates an asynchronous PDF export job.
 * Creates a job record, spawns a worker, and returns immediately.
 *
 * @since PDF Export Feature v1.0
 * @updated ER02 - Added credit check and deduction for PDF exports
 * @updated Audio/Export Refactoring v1.0 - Uses ExportJobOrchestrator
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
  type ValidationResult,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { pdfExportService } from '@/lib/services/pdfExport.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import { logger } from '@/lib/logging';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import { createPDFMetadata } from '@/lib/services/exports/exportJobMetadata.types';

// Set max duration for API route (5 minutes)
export const maxDuration = 300;

// Request parameters type
interface PdfExportParams {
  bookId: string;
  exportType: 'pdf';
  language?: string;
}

// Context passed between validation and processing
interface PdfExportContext {
  book: { id: string; title: string };
}

// Request validation schema
const requestSchema = z.object({
  bookId: z.string().uuid('Invalid book ID format'),
  exportType: z.enum(['pdf']).default('pdf'),
  language: z.string().min(2).max(5).optional(),
});

// Export configuration for PDF
const pdfExportConfig: ExportConfig<PdfExportParams, PdfExportContext> = {
  exportType: 'pdf',
  requestSchema,
  logPrefix: 'Exports',

  // Fixed-cost PDF export.
  estimateCost: () => EXPORT_CONFIG.pricing.pdf.credits,

  // Pre-validation - check file size estimate
  preValidation: async (params, userId, supabase, context): Promise<ValidationResult> => {
    try {
      const estimatedSize = await pdfExportService.estimateBookPDFSize(params.bookId);
      const MAX_SIZE = 100 * 1024 * 1024; // 100MB

      if (estimatedSize > MAX_SIZE) {
        return {
          valid: false,
          error: 'Book size exceeds 100MB limit',
          details: {
            estimatedSize,
            maxSize: MAX_SIZE,
          },
        };
      }
    } catch (error) {
      // Estimation is not critical - continue anyway
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.warn('Failed to estimate file size', { context: 'Exports', error: errorMessage });
    }
    return { valid: true };
  },

  // Build job data
  jobPayload: (userId, params) => ({
    book_id: params.bookId,
  }),

  // Duplicate detection filters
  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
  }),

  // Background worker
  processJob: async (jobId, userId, params, context) => {
    await processPdfExportJob(jobId, userId, params.bookId, params.language);
  },

  // Build success response
  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING',
    creditsRequired: EXPORT_CONFIG.pricing.pdf.credits,
    estimatedWaitMs: 15000,
    message: 'Export job created. You will be notified when ready.',
  }),
};

// Create orchestrator instance
const orchestrator = new ExportJobOrchestrator(pdfExportConfig);

/**
 * POST handler - delegates to orchestrator
 */
export async function POST(request: NextRequest) {
  return orchestrator.handle(request);
}

/**
 * Background worker function
 * Processes PDF export job asynchronously
 */
async function processPdfExportJob(
  jobId: string,
  userId: string,
  bookId: string,
  language?: string
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();

  try {
    // 1. Update job status → PROCESSING
    await markJobProcessing(supabase, jobId);
    logger.debug('Job started processing', { context: 'Exports', metadata: { jobId } });

    // 2. Validate storage auth (Google Drive token check before expensive operation)
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processPdfExportJob');
    if (storageAuth.aborted) return;

    // 3. Generate PDF
    const pdfBuffer = await pdfExportService.generateBookPDF(bookId, userId, language);
    logger.debug('PDF generated', { context: 'Exports', metadata: { jobId, bytes: pdfBuffer.length } });

    // 4. Validate PDF
    const isValid = (pdfExportService as any).validatePDF(pdfBuffer);
    if (!isValid) {
      throw new Error('Generated PDF failed validation');
    }

    // 5. Upload to Storage via Adapter with retry (GDSA-06)
    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);

    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(pdfBuffer, {
          fileName: 'export.pdf',
          folder: `${userId}/${bookId}/pdf`,
          mimeType: 'application/pdf',
          authToken: currentAuthToken || undefined,
        }),
      'PDF Upload',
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

    // file_url is deprecated; consumer reads buildMediaRef(job)/buildDownloadUrl(job) at request time.
    const fileSize = pdfBuffer.length;

    logger.debug('PDF uploaded to storage', { context: 'Exports', metadata: { jobId, provider: storageRef.provider } });

    // 6. Deduct credits for PDF export
    const pdfCostCredits = EXPORT_CONFIG.pricing.pdf.credits;
    const pdfCostDollars = pdfCostCredits / 100000;

    const usageLogger = new UsageLoggerService(supabase);
    const usageResult = await usageLogger.logUsageAndDeductCredits({
      userId,
      bookId,
      operationType: 'pdf_export',
      modelName: undefined,
      provider: 'internal',
      costDollars: pdfCostDollars,
      endpoint: '/api/exports/initiate',
      module: 'System',
      action: 'PDF Export',
    });

    logger.debug('Credits deducted', { context: 'Exports', metadata: { jobId, creditsDeducted: usageResult.creditsDeducted } });

    // 7. Build metadata with storage reference (GDSA-04)
    const baseMetadata = createPDFMetadata({
      page_count: 0, // TODO: Extract page count from PDF buffer if needed
    });

    // Add storage reference to metadata
    const metadata = setStorageRef(baseMetadata, storageRef);

    // 8. Update job → COMPLETED
    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: fileSize,
      processing_duration_ms: processingDurationMs,
      credits_deducted: usageResult.creditsDeducted,
      cost_dollars: pdfCostDollars,
      metadata, // Includes storage reference — buildFileUrl uses this on read
    });

    logger.info('Job completed successfully', { context: 'Exports', metadata: { jobId, durationMs: processingDurationMs } });
  } catch (error) {
    // Handle storage errors with user-friendly messages (GDSA-06)
    let errorMessage: string;
    if (error instanceof StorageAdapterError) {
      errorMessage = getUserFriendlyErrorMessage(error);
      logger.error('Storage error in PDF export', {
        context: 'Exports',
        error: errorMessage,
        metadata: { jobId, errorCode: error.code, provider: error.provider },
      });
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Job failed', { context: 'Exports', error: errorMessage, metadata: { jobId } });
    }
    await markJobError(supabase, jobId, errorMessage);
  }
}
