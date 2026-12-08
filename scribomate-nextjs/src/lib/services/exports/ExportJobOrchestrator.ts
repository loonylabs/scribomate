/**
 * Export Job Orchestrator
 *
 * Generic orchestrator for export job initiation routes.
 * Consolidates common logic across PDF, Section Audio, and Book Audio exports:
 * - Authentication
 * - Request validation
 * - Ownership verification
 * - Quota checking
 * - Duplicate detection
 * - Job creation
 * - Background worker spawning
 *
 * @since Audio/Export Refactoring v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createServiceClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/supabase/database.types';
import { z } from 'zod';
import { checkUserQuota } from '@/lib/quota';
import { errors } from '@/lib/api';
import type { ExportType } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import type { ExportJobMetadata } from './exportJobMetadata.types';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import { readStorageConfig } from '@/lib/storage/config';

/**
 * If a PENDING/PROCESSING job is older than this threshold, it is considered
 * stuck (e.g. server restart killed the worker) and will be auto-recovered
 * to ERROR status so a new job can be created.
 */
const STALE_JOB_THRESHOLD_MS = 3 * 60 * 1000; // 3 minutes

/**
 * Validation result from pre-validation hook
 */
export interface ValidationResult {
  valid: boolean;
  error?: string;
  details?: Record<string, unknown>;
}

/**
 * Export initiate response structure
 */
export interface ExportInitiateResponse {
  success: boolean;
  jobId: string;
  status: 'PENDING';
  message: string;
  [key: string]: unknown;
}

/**
 * Export job data for insert
 */
export interface ExportJobData {
  user_id: string;
  book_id: string;
  section_id?: string | null;
  export_type: ExportType;
  status: 'PENDING';
}

/**
 * Configuration for an export type
 */
export interface ExportConfig<TParams, TContext = Record<string, unknown>> {
  /** Export type identifier */
  exportType: ExportType;

  /** Zod schema for request validation */
  requestSchema: z.ZodSchema<TParams>;

  /**
   * Compute the credit cost of this export job. Runs AFTER `fetchContext` so
   * implementations have access to context-derived state (character count,
   * model pricing). Returns the credits required (>= 0; 0 → free export, no
   * quota gate).
   *
   * Implementations MUST call one of the shared estimators in
   * `src/lib/quota/estimators/` (estimateTTSCredits, estimateTTICredits,
   * estimateTTVCredits, estimateLLMCredits). The worker calls the same
   * estimator for actual billing — the drift-test (Layer 4 test suite)
   * enforces this invariant for N random inputs.
   *
   * If omitted, the export is treated as free (no quota gate). Use sparingly
   * — most exports cost credits and should explicitly declare an estimator.
   */
  estimateCost?: (
    params: TParams,
    context: TContext
  ) => number | Promise<number>;

  /**
   * Optional pre-validation hook.
   * Called before job creation to perform export-specific validation.
   *
   * Examples:
   * - File size limits
   * - Required dependencies (e.g., all sections must have audio)
   * - Business rules
   *
   * @returns ValidationResult with valid flag and optional error
   */
  preValidation?: (
    params: TParams,
    userId: string,
    supabase: SupabaseClient<Database>,
    context: TContext
  ) => Promise<ValidationResult>;

  /**
   * Build job data for insertion
   */
  jobPayload: (userId: string, params: TParams) => Partial<ExportJobData>;

  /**
   * Optional initial metadata to store with the job.
   * Useful for storing custom identifiers like character_id.
   */
  initialMetadata?: (params: TParams) => ExportJobMetadata;

  /**
   * Build filters for duplicate detection query
   */
  duplicateFilters: (
    userId: string,
    params: TParams
  ) => Record<string, unknown>;

  /**
   * Optional JSONB metadata filter for duplicate detection.
   * Applied as `.contains('metadata', value)` alongside duplicateFilters.
   * Use when locale or other sub-fields need to differentiate otherwise identical jobs.
   */
  duplicateMetadataContains?: (
    userId: string,
    params: TParams
  ) => Record<string, unknown>;

  /**
   * Process the export job (called in background)
   */
  processJob: (
    jobId: string,
    userId: string,
    params: TParams,
    context: TContext
  ) => Promise<void>;

  /**
   * Build the success response
   */
  buildResponse: (
    jobId: string,
    params: TParams,
    context: TContext
  ) => ExportInitiateResponse;

  /**
   * Optional: Fetch additional context before validation (e.g., book title)
   */
  fetchContext?: (
    params: TParams,
    userId: string,
    supabase: SupabaseClient<Database>
  ) => Promise<TContext>;

  /** Log prefix for this export type */
  logPrefix: string;
}

/**
 * Export Job Orchestrator Class
 *
 * Generic handler for export job initiation with configurable behavior.
 */
export class ExportJobOrchestrator<TParams extends { bookId: string }, TContext = Record<string, unknown>> {
  private config: ExportConfig<TParams, TContext>;

  constructor(config: ExportConfig<TParams, TContext>) {
    this.config = config;
  }

  /**
   * Handle POST request for export initiation
   *
   * Flow:
   * 1. Authenticate user
   * 2. Parse and validate request
   * 3. Verify book ownership
   * 4. Fetch additional context (optional)
   * 5. Check quota
   * 6. Run pre-validation (optional)
   * 7. Check for duplicate jobs
   * 8. Create job record
   * 9. Spawn background worker
   * 10. Return response
   *
   * @param request - Next.js request object
   * @returns NextResponse with job info or error
   */
  async handle(request: NextRequest): Promise<NextResponse> {
    try {
      // 1. Authenticate user
      const supabase = await createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        return errors.unauthorized();
      }

      // Every export writes its file to the user's Google Drive. readStorageConfig()
      // defaults to google_drive and throws StorageConfigError on a removed/unknown
      // NEXT_PUBLIC_STORAGE_PROVIDER — caught below, logged with the fix, 500.
      const { provider: storageProvider } = readStorageConfig();

      if (storageProvider === 'google_drive') {
        // Verify the user's Google Drive token is usable RIGHT NOW: live-checked
        // against Google, carries the `drive.file` scope, and refreshed if near
        // expiry. A mere existence check (getUserTokens) let expired, revoked, or
        // scope-less tokens through — those only fail later in the worker, after
        // the user already saw a "started" export. This runs BEFORE the quota gate
        // and job insert, so blocking costs zero credits. The coded 403 +
        // `X-GDrive-Reconnect` header drive the central reconnect modal via apiFetch.
        const validToken = await getValidTokenWithLiveCheck(supabase, user.id, 'google');

        if (!validToken) {
          logger.warn('[ExportJobOrchestrator] GDrive token missing/expired/scope-less — blocking export', {
            context: this.config.logPrefix,
            metadata: { userId: user.id },
          });

          return errors.gdriveReconnectRequired();
        }

        logger.debug('[ExportJobOrchestrator] GDrive token verified (live + drive.file scope)', {
          context: this.config.logPrefix,
        });
      }

      // 2. Parse and validate request body
      const body = await request.json();
      const validation = this.config.requestSchema.safeParse(body);

      if (!validation.success) {
        return errors.validation('Invalid request data', {
          details: validation.error.issues,
        });
      }

      const params = validation.data;

      // 3. Verify book exists and belongs to user
      const bookId = params.bookId;
      const { data: book, error: bookError } = await supabase
        .from('cnt_books')
        .select('id, title')
        .eq('id', bookId)
        .eq('user_id', user.id)
        .single();

      if (bookError || !book) {
        return errors.notFound('Book');
      }

      // 4. Fetch additional context (optional)
      let context: TContext = { book } as TContext;
      if (this.config.fetchContext) {
        context = await this.config.fetchContext(params, user.id, supabase);
      }

      // 5. Quota gate. estimateCost returns the credits required; if the
      //    user is short, emit a 402 with concrete numbers. If the config
      //    omits estimateCost, the export is treated as free (no gate).
      if (this.config.estimateCost) {
        const quota = await checkUserQuota(user.id);
        const estimatedCredits = await this.config.estimateCost(params, context);
        if (estimatedCredits > 0 && quota.creditsRemaining < estimatedCredits) {
          return errors.insufficientCredits(
            quota.creditsRemaining,
            estimatedCredits
          );
        }
      }

      // 6. Pre-validation (optional)
      if (this.config.preValidation) {
        const preValidResult = await this.config.preValidation(
          params,
          user.id,
          supabase,
          context
        );

        if (!preValidResult.valid) {
          return errors.validation(
            preValidResult.error || 'Pre-validation failed',
            preValidResult.details
          );
        }
      }

      // 7. Check for duplicate PENDING/PROCESSING jobs
      const duplicateFilters = this.config.duplicateFilters(user.id, params);
      const duplicateQuery = supabase
        .from('sys_jobs_export')
        .select('id, status, started_at, created_at')
        .eq('export_type', this.config.exportType)
        .in('status', ['PENDING', 'PROCESSING'])
        .limit(1);

      // Apply additional filters (dynamic column names from export config)
      type ExportColumn = keyof Database['public']['Tables']['sys_jobs_export']['Row'];
      for (const [key, value] of Object.entries(duplicateFilters)) {
        if (value === null) {
          duplicateQuery.is(key as ExportColumn, null);
        } else {
          duplicateQuery.eq(key as ExportColumn, value as string);
        }
      }

      if (this.config.duplicateMetadataContains) {
        const metadataFilter = this.config.duplicateMetadataContains(user.id, params);
        // Only apply when non-empty — an empty object would match every row (JSONB @> '{}' is always true)
        if (Object.keys(metadataFilter).length > 0) {
          duplicateQuery.contains('metadata', metadataFilter as Record<string, unknown>);
        }
      }

      const { data: existingJobs } = await duplicateQuery;

      if (existingJobs && existingJobs.length > 0) {
        const existingJob = existingJobs[0];
        const jobTime = existingJob.started_at || existingJob.created_at;
        const elapsedMs = jobTime ? Date.now() - new Date(jobTime).getTime() : 0;

        if (elapsedMs > STALE_JOB_THRESHOLD_MS) {
          // Auto-recover: stale job is stuck (e.g. server restart killed the worker)
          logger.warn('Auto-recovering stale export job', {
            context: this.config.logPrefix,
            metadata: { jobId: existingJob.id, status: existingJob.status, elapsedMs },
          });

          // Use service role client to bypass RLS for recovery
          const serviceClient = createExportServiceClient();
          const { error: recoveryError } = await serviceClient
            .from('sys_jobs_export')
            .update({
              status: 'ERROR',
              error_message: `Auto-recovered: job stuck in ${existingJob.status} for ${Math.round(elapsedMs / 1000)}s`,
              completed_at: new Date().toISOString(),
            })
            .eq('id', existingJob.id);

          if (recoveryError) {
            logger.error('Failed to auto-recover stale job', {
              context: this.config.logPrefix,
              metadata: { jobId: existingJob.id },
              error: String(recoveryError),
            });
            return errors.conflict(
              `${this.config.exportType} export already in progress (recovery failed).`
            );
          }
          // Fall through to create a new job
        } else {
          return errors.conflict(
            `${this.config.exportType} export already in progress.`
          );
        }
      }

      // 8. Create new export job
      const jobPayload = this.config.jobPayload(user.id, params);
      const initialMetadata = this.config.initialMetadata?.(params) || {};

      // Note: Tokens are now stored in user_profiles, not in job metadata
      // Note: expires_at is NULL — GDrive exports don't expire (GDS01)

      const { data: newJob, error: jobError } = await supabase
        .from('sys_jobs_export')
        .insert({
          user_id: user.id,
          book_id: bookId,
          export_type: this.config.exportType,
          status: 'PENDING',
          ...jobPayload,
          ...(initialMetadata && Object.keys(initialMetadata).length > 0 && {
            metadata: initialMetadata as unknown as Json,
          }),
        })
        .select('id')
        .single();

      if (jobError || !newJob) {
        logger.error('Failed to create job', { context: this.config.logPrefix, error: jobError ? JSON.stringify(jobError) : 'No job data returned' });
        return errors.internal('Failed to create export job');
      }

      const jobId = newJob.id;

      // 9. Spawn background worker (non-blocking)
      this.config
        .processJob(jobId, user.id, params, context)
        .catch(async (error) => {
          logger.error('Worker error', { context: this.config.logPrefix, error: String(error) });
          // Safety net: mark job as ERROR if the worker crashes without handling it
          try {
            const serviceClient = createExportServiceClient();
            await markJobError(serviceClient, jobId, `Unhandled worker error: ${String(error)}`);
          } catch (markError) {
            logger.error('Failed to mark crashed job as ERROR', {
              context: this.config.logPrefix,
              error: String(markError),
            });
          }
        });

      // 10. Return response
      const response = this.config.buildResponse(jobId, params, context);
      return NextResponse.json(response, { status: 200 });
    } catch (error) {
      logger.error('Initiate error', { context: this.config.logPrefix, error: String(error) });
      return errors.internal();
    }
  }
}

/**
 * Create a Supabase service client for background workers
 *
 * @returns Supabase client with service role key
 * @throws Error if credentials are missing
 */
export function createExportServiceClient(): SupabaseClient<Database> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing Supabase credentials');
  }

  return createServiceClient<Database>(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Update export job status to PROCESSING
 */
export async function markJobProcessing(
  supabase: SupabaseClient<Database>,
  jobId: string
): Promise<void> {
  await supabase
    .from('sys_jobs_export')
    .update({
      status: 'PROCESSING',
      started_at: new Date().toISOString(),
    })
    .eq('id', jobId);
}

/**
 * Update export job status to COMPLETED
 *
 * `file_url` is deprecated — URL generation belongs to `buildMediaRef(job)` /
 * `buildDownloadUrl(job)` which read `metadata.storage` on demand. Callers
 * should omit `file_url`; the param is accepted for backward-compat but
 * will be removed in a future story.
 */
export async function markJobCompleted(
  supabase: SupabaseClient<Database>,
  jobId: string,
  data: {
    file_url?: string | null;
    file_size_bytes: number;
    processing_duration_ms: number;
    credits_deducted?: number;
    cost_dollars?: number;
    /** Type-specific metadata (replaces old audio_*, image_* columns) */
    metadata?: ExportJobMetadata;
  }
): Promise<void> {
  await supabase
    .from('sys_jobs_export')
    .update({
      status: 'COMPLETED',
      completed_at: new Date().toISOString(),
      file_url: data.file_url ?? null,
      file_size_bytes: data.file_size_bytes,
      processing_duration_ms: data.processing_duration_ms,
      credits_deducted: data.credits_deducted,
      cost_dollars: data.cost_dollars,
      ...(data.metadata && { metadata: data.metadata as unknown as Json }),
    })
    .eq('id', jobId);
}

/**
 * Update export job status to ERROR
 */
export async function markJobError(
  supabase: SupabaseClient<Database>,
  jobId: string,
  errorMessage: string
): Promise<void> {
  await supabase
    .from('sys_jobs_export')
    .update({
      status: 'ERROR',
      error_message: errorMessage,
      completed_at: new Date().toISOString(),
    })
    .eq('id', jobId);
}
