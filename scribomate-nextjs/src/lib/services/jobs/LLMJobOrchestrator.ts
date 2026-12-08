/**
 * LLM Job Orchestrator
 *
 * Generic orchestrator for atomic LLM-call routes. Job-based,
 * reservation-first flow:
 *
 *   1. Auth + Validate request
 *   2. Idempotency check (recent same-input call → return existing jobId)
 *   3. Atomic create_llm_job_with_reservation (single RPC: INSERT + reserve)
 *   4. Spawn background worker (fire-and-forget with safety-net)
 *   5. Return jobId immediately
 *
 *   Worker:
 *     a. Mark `running`
 *     b. executeLLMCall (Provider call)
 *     c. domainPersistence (write to domain table — e.g. cnt_book_sections)
 *     d. commit_credits (deducts actual + refunds unused reservation)
 *     e. Mark `completed` with result
 *
 * Failure modes:
 *   - Auth/Validation/Reservation: synchronous error (no job row exists)
 *   - LLM-call failure: worker calls markJobLLMFailed → refund_credits
 *   - Domain-persistence failure: same — the platform absorbs the provider
 *     cost (product decision: the user is never charged for a failed job)
 *   - Worker safety-net: catches anything that escaped → markJobLLMFailed
 *
 * See docs/architecture/llm-jobs.md for context.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errors, handleAPIError } from '@/lib/api';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';

import { createJobServiceClient } from './serviceClient';
import { calculateWorstCaseCredits } from './creditReservation';
import { extractBookId } from './extractBookId';
import { requireBookAccess } from '@/lib/api/book-access';
import type { Database } from '@/lib/supabase/database.types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hashJSON, findActiveSimilarLLMJob } from './idempotency';
import {
  markJobLLMFailed,
  runLLMJobLifecycleOnExistingJob,
} from './jobHelpers';
import type {
  LLMJobConfig,
  JobInitiateResponse,
} from './types';

const LOG_CTX = 'LLMJobOrchestrator';

/**
 * Generic orchestrator for `/api/<route>/initiate`-style endpoints.
 */
export class LLMJobOrchestrator<TInput, TResult> {
  constructor(private readonly config: LLMJobConfig<TInput, TResult>) {}

  /**
   * Handle a POST request to initiate an LLM job.
   * Returns immediately with the jobId; the worker runs in the background.
   */
  async handle(request: NextRequest): Promise<NextResponse> {
    try {
      // 1. Auth (cookie-bound user client — RLS-enforced)
      const userClient = await createClient();
      const {
        data: { user },
        error: authError,
      } = await userClient.auth.getUser();

      if (authError || !user) {
        return errors.unauthorized();
      }

      // 2. Parse + validate body
      const body = await request.json().catch(() => null);
      if (body === null) {
        return errors.validation('Invalid JSON body');
      }
      const validation = this.config.requestSchema.safeParse(body);
      if (!validation.success) {
        return errors.validation('Invalid input', {
          details: validation.error.issues,
        });
      }
      const input = validation.data;

      const serviceClient = createJobServiceClient();

      // 3a. Ownership gate (Defense-in-Depth).
      //
      // Runs BEFORE the user-supplied preValidate hook. If the input carries
      // a bookId, the caller MUST own it. Uses the user-scoped client; the
      // helper's explicit user_id check catches the `is_public=true` edge
      // case that RLS alone would let pass.
      //
      // Most createLLMJobRoute routes have an optional bookId — when absent,
      // `extractBookId` returns null and the gate is skipped, preserving the
      // existing behavior for bookId-less operations (e.g. genre suggestions).
      //
      // Cast rationale: see PipelineJobOrchestrator.handle() — same SSR
      // generic-erasure bridge to `SupabaseClient<Database>`.
      const ownershipBookId = extractBookId(input);
      if (ownershipBookId !== null) {
        const access = await requireBookAccess(
          userClient as SupabaseClient<Database>,
          user.id,
          ownershipBookId,
        );
        if (!access.ok) return access.response;
      }

      // 3b. Optional pre-validation hook — short-circuits the request with
      //     a clean HTTP error before any reservation / job creation. Used
      //     by routes whose business-logic gates (e.g. "no characters cast"
      //     → 409) are easier to surface synchronously than via job-failed.
      if (this.config.preValidate) {
        const outcome = await this.config.preValidate(input, user.id, serviceClient);
        if (outcome.kind === 'short-circuit') {
          return NextResponse.json(outcome.body, { status: outcome.status });
        }
      }

      // 3. Idempotency — same input within 60s? Return the existing jobId.
      const promptHash = hashJSON(input);
      const existingJob = await findActiveSimilarLLMJob(
        serviceClient,
        user.id,
        this.config.useCase,
        promptHash
      );
      if (existingJob) {
        logger.info('Idempotency hit — returning existing job', {
          context: LOG_CTX,
          metadata: {
            userId: user.id,
            useCase: this.config.useCase,
            jobId: existingJob.id,
            status: existingJob.status,
          },
        });
        return NextResponse.json({
          success: true,
          jobId: existingJob.id,
          status: existingJob.status as 'pending' | 'running',
          estimatedCredits: existingJob.credits_reserved ?? 0,
          alreadyRunning: true,
        } satisfies JobInitiateResponse);
      }

      // 4. Calculate worst-case reservation
      const requestedModel = (input as { model?: string }).model;
      const estimatedCredits = await calculateWorstCaseCredits(
        this.config.useCase,
        requestedModel ?? this.config.defaultModel
      );

      // 5. Atomic create_llm_job_with_reservation (single transaction:
      //    INSERT row + reserve_credits — race-safe, no orphan rows on fail)
      // NOTE: generated types declare p_book_id as required string, but the
      //       SQL function accepts NULL — we pass null when the input has no
      //       bookId (e.g. transient operations like generate-genre).
      const bookId = extractBookId(input);
      const { data: createResult, error: createError } = await serviceClient.rpc(
        'create_llm_job_with_reservation',
        {
          p_user_id: user.id,
          p_book_id: bookId as unknown as string,
          p_use_case: this.config.useCase,
          p_endpoint: this.config.endpoint,
          p_module: this.config.module,
          p_action: this.config.action,
          p_prompt_input: input as Json,
          p_prompt_hash: promptHash,
          p_estimated_credits: estimatedCredits,
        }
      );

      if (createError) {
        logger.error('create_llm_job_with_reservation RPC failed', {
          context: LOG_CTX,
          metadata: { userId: user.id, useCase: this.config.useCase },
          error: createError.message,
        });
        return errors.internal('Failed to create LLM job');
      }

      const result = createResult?.[0];
      if (!result?.success) {
        // Insufficient credits or unregistered tier — both surface as 402
        return errors.insufficientCredits(
          result?.credits_remaining ?? 0,
          estimatedCredits
        );
      }

      const jobId = result.job_id as string;

      // RPC's race-loser path: another concurrent request inserted
      // the same prompt_hash between our fast-path SELECT and our INSERT.
      // Return the existing jobId — no duplicate worker spawn.
      if (result.already_existed) {
        logger.info('LLM idempotency hit (RPC race-loser) — returning existing job', {
          context: LOG_CTX,
          metadata: {
            userId: user.id,
            useCase: this.config.useCase,
            jobId,
          },
        });
        return NextResponse.json({
          success: true,
          jobId,
          status: 'pending',
          estimatedCredits: 0,
          alreadyRunning: true,
        } satisfies JobInitiateResponse);
      }

      // 6. Spawn worker (fire-and-forget). Pure Node.js promise — works on
      //    Railway long-running containers. Container-restart kills it →
      //    the stuck-job cron recovers it within 5 min.
      void this.runWorker(jobId, input, user.id).catch(async (error) => {
        logger.error('Worker safety-net caught error', {
          context: LOG_CTX,
          metadata: { jobId },
          error: error instanceof Error ? error.message : String(error),
        });
        const sc = createJobServiceClient();
        await markJobLLMFailed(
          sc,
          user.id,
          jobId,
          `Unhandled worker error: ${error instanceof Error ? error.message : String(error)}`
        );
      });

      // 7. Return jobId immediately — frontend subscribes via Realtime
      return NextResponse.json({
        success: true,
        jobId,
        status: 'pending',
        estimatedCredits,
      } satisfies JobInitiateResponse);
    } catch (error) {
      return handleAPIError(error, {
        routeName: 'jobs/llm',
        apiPath: this.config.endpoint,
      });
    }
  }

  /**
   * Background worker — runs the LLM lifecycle on the just-created job row.
   * Errors raised by the lifecycle helper are caught here and absorbed;
   * the helper has already called `markJobLLMFailed` (which refunds the
   * reservation), so this is just the "don't escalate to the safety-net"
   * layer for the fire-and-forget caller.
   */
  private async runWorker(jobId: string, input: TInput, userId: string): Promise<void> {
    const serviceClient = createJobServiceClient();
    const bookId = extractBookId(input);

    try {
      await runLLMJobLifecycleOnExistingJob(
        {
          jobId,
          userId,
          serviceClient,
          useCase: this.config.useCase,
          module: this.config.module,
          action: this.config.action,
          endpoint: this.config.endpoint,
          bookId,
          executeLLMCall: (i) => this.config.executeLLMCall(i, jobId, userId),
          domainPersistence: this.config.domainPersistence,
          logContext: LOG_CTX,
        },
        input,
      );
    } catch {
      // Lifecycle helper already called markJobLLMFailed + logged. The safety-net
      // in handle() covers anything that escapes (e.g. supabase outage during
      // markFailed itself). Returning normally here prevents the safety-net
      // from logging a duplicate error.
    }
  }
}
