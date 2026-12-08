/**
 * Pipeline Job Orchestrator (R42 / lj02)
 *
 * Generic orchestrator for multi-step LLM operations (Story Spark,
 * Whiteboard Auto-Pilot, Agent Pipelines). Differs from LLMJobOrchestrator:
 *
 *   - One pre-flight reservation covers ALL expected child LLM calls
 *     (worst-case-sum). Avoids mid-pipeline aborts due to quota.
 *   - Children draw from the pipeline's reservation (book-keeping handled
 *     by `spawnLLMJob` — full implementation lands in Story 8).
 *   - At pipeline-end the unused reservation is refunded.
 *
 * Story 2 ships the orchestrator scaffold (handle, runPipeline, helpers).
 * Story 8 (Story Spark) implements the concrete `spawnLLMJob` that draws
 * from the parent pipeline's reservation pool.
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
import { hashJSON, findActiveSimilarPipelineJob } from './idempotency';
import {
  markJobPipelineRunning,
  markJobPipelineCompleted,
  markJobPipelineFailed,
  updatePipelinePhase,
  runLLMJobLifecycleOnExistingJob,
} from './jobHelpers';
import type {
  PipelineJobConfig,
  PipelineExecutionHelpers,
  JobInitiateResponse,
  LLMJobConfig,
  LLMCallResult,
  ExportJobSpawnConfig,
  ExportJobSpawnResult,
} from './types';

const LOG_CTX = 'PipelineJobOrchestrator';

export class PipelineJobOrchestrator<TInput> {
  constructor(private readonly config: PipelineJobConfig<TInput>) {}

  async handle(request: NextRequest): Promise<NextResponse> {
    try {
      // 1. Auth
      const userClient = await createClient();
      const {
        data: { user },
        error: authError,
      } = await userClient.auth.getUser();
      if (authError || !user) {
        return errors.unauthorized();
      }

      // 2. Parse + validate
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

      // 3. Idempotency fast-path: same input within 60s? Return existing.
      //    The DB-level partial unique index is the authoritative race-safety
      //    layer (R104/R73); this SELECT just saves a roundtrip on the
      //    common double-click case where there's no actual race.
      const inputHash = hashJSON(input);
      const serviceClient = createJobServiceClient();
      const existingPipeline = await findActiveSimilarPipelineJob(
        serviceClient,
        user.id,
        this.config.kind,
        inputHash
      );
      if (existingPipeline) {
        logger.info('Pipeline idempotency hit (fast-path) — returning existing pipeline', {
          context: LOG_CTX,
          metadata: {
            userId: user.id,
            kind: this.config.kind,
            pipelineId: existingPipeline.id,
            status: existingPipeline.status,
          },
        });
        return NextResponse.json({
          success: true,
          jobId: existingPipeline.id,
          status: existingPipeline.status as 'pending' | 'running',
          estimatedCredits: existingPipeline.credits_reserved ?? 0,
          alreadyRunning: true,
        } satisfies JobInitiateResponse);
      }

      // 4. Pre-flight: estimate worst-case credits for the entire pipeline
      const estimatedCredits = await this.config.estimateCredits(input);
      const bookId = extractBookId(input);

      // 4a. Ownership gate (Defense-in-Depth).
      //
      // If the input carries a bookId, the caller MUST own it. Uses the
      // user-scoped client (RLS-bound); the helper's explicit user_id check
      // catches the `is_public=true` edge case that RLS alone would let pass.
      //
      // This gate makes route-level checks redundant for ownership-only
      // semantics — but routes that do additional pre-pipeline reads (e.g.
      // adventure/prep/initiate's cache-check) still need their own
      // requireBookAccess call so the route's service-role read is safe.
      //
      // Cast rationale: `createClient()` (SSR wrapper) returns a generic
      // SupabaseClient without the Database type-arg; requireBookAccess
      // declares `SupabaseClient<Database>` for typed-row narrowing. The
      // cast bridges the SSR-helper signature gap — no runtime semantics
      // change.
      if (bookId !== null) {
        const access = await requireBookAccess(
          userClient as SupabaseClient<Database>,
          user.id,
          bookId,
        );
        if (!access.ok) return access.response;
      }

      // 5. Atomic create_pipeline_with_reservation (single transaction:
      //    INSERT pipeline row + reserve_credits — race-safe via partial
      //    unique index `idx_sys_jobs_pipeline_idempotency`).
      // NOTE: see LLMJobOrchestrator for the p_book_id null cast rationale.
      const { data: createResult, error: createError } = await serviceClient.rpc(
        'create_pipeline_with_reservation',
        {
          p_user_id: user.id,
          p_book_id: bookId as unknown as string,
          p_kind: this.config.kind,
          p_input_config: input as Json,
          p_estimated_credits: estimatedCredits,
          p_input_hash: inputHash,
        }
      );

      if (createError) {
        logger.error('create_pipeline_with_reservation RPC failed', {
          context: LOG_CTX,
          metadata: { userId: user.id, kind: this.config.kind },
          error: createError.message,
        });
        return errors.internal('Failed to create pipeline');
      }

      const result = createResult?.[0];
      if (!result?.success) {
        return errors.insufficientCredits(
          result?.credits_remaining ?? 0,
          estimatedCredits
        );
      }

      const pipelineId = result.pipeline_id as string;

      // RPC's race-loser path: another concurrent request inserted the
      // same hash between our fast-path SELECT and the INSERT. Return
      // the existing pipelineId without spawning a duplicate worker.
      if (result.already_existed) {
        logger.info('Pipeline idempotency hit (RPC race-loser) — returning existing pipeline', {
          context: LOG_CTX,
          metadata: {
            userId: user.id,
            kind: this.config.kind,
            pipelineId,
          },
        });
        return NextResponse.json({
          success: true,
          jobId: pipelineId,
          status: 'pending',
          estimatedCredits: 0,
          alreadyRunning: true,
        } satisfies JobInitiateResponse);
      }

      // 5. Spawn worker (fire-and-forget)
      void this.runPipeline(pipelineId, input, user.id).catch(async (error) => {
        logger.error('Pipeline safety-net caught error', {
          context: LOG_CTX,
          metadata: { pipelineId },
          error: error instanceof Error ? error.message : String(error),
        });
        const sc = createJobServiceClient();
        await markJobPipelineFailed(
          sc,
          user.id,
          pipelineId,
          `Unhandled pipeline error: ${error instanceof Error ? error.message : String(error)}`
        );
      });

      return NextResponse.json({
        success: true,
        jobId: pipelineId,
        status: 'pending',
        estimatedCredits,
      } satisfies JobInitiateResponse);
    } catch (error) {
      return handleAPIError(error, {
        routeName: 'jobs/pipeline',
        apiPath: this.config.endpoint,
      });
    }
  }

  /**
   * Background worker — runs the pipeline body, refunds remaining
   * reservation on success, marks failed on uncaught errors.
   */
  private async runPipeline(
    pipelineId: string,
    input: TInput,
    userId: string
  ): Promise<void> {
    const serviceClient = createJobServiceClient();

    await markJobPipelineRunning(serviceClient, pipelineId);

    // Pipeline-level bookId — children with no explicit bookId inherit it
    // (TTI Lite child schemas like `:char-prompt` / `:moment` / `:moment-prompt`
    // don't carry bookId in their childInput, so without this fallback their
    // sys_jobs_llm row + bill_usage_logs row both end up with book_id=NULL).
    const parentBookId = extractBookId(input);

    const helpers: PipelineExecutionHelpers = {
      spawnLLMJob: <TChildInput, TChildResult>(
        childConfig: LLMJobConfig<TChildInput, TChildResult>,
        childInput: TChildInput,
      ) => this.spawnChild<TChildInput, TChildResult>(
        pipelineId,
        userId,
        childConfig,
        childInput,
        parentBookId,
      ),
      spawnExportJob: (config, worker) =>
        this.spawnExportChild(pipelineId, userId, config, worker),
      updatePhase: (phase, subPhase, progressPercent) =>
        updatePipelinePhase(serviceClient, pipelineId, phase, subPhase, progressPercent),
    };

    try {
      await this.config.executePipeline(pipelineId, input, userId, helpers);

      // On success: refund whatever reservation is left over
      const { error: refundError } = await serviceClient.rpc('refund_credits', {
        p_user_id: userId,
        p_ref_table: 'sys_jobs_pipeline',
        p_ref_id: pipelineId,
        p_reason: 'Pipeline completed — refunding unused reservation',
      });

      if (refundError) {
        logger.warn('Final pipeline refund failed (non-fatal)', {
          context: LOG_CTX,
          metadata: { pipelineId },
          error: refundError.message,
        });
      }

      await markJobPipelineCompleted(serviceClient, pipelineId);

      logger.info('Pipeline completed', {
        context: LOG_CTX,
        metadata: { pipelineId, userId, kind: this.config.kind },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('Pipeline execution failed', {
        context: LOG_CTX,
        metadata: { pipelineId, userId, kind: this.config.kind },
        error: msg,
      });
      await markJobPipelineFailed(serviceClient, userId, pipelineId, msg);
    }
  }

  /**
   * Spawn a single child LLM job within this pipeline (R42 / lj08).
   *
   * Per-child reservation transfer: the child's worst-case is moved out
   * of the parent's `credits_reserved` into the child's own row via the
   * `spawn_pipeline_child_llm_job` RPC. The child then commits / refunds
   * via the standard `commit_credits` / `refund_credits` flow against
   * `sys_jobs_llm` — same code path as a stand-alone LLM job.
   *
   * Failure modes:
   *   - LLM call throws → markJobLLMFailed → refund_credits (returns the
   *     child's reservation to bill_quota_balances.reserved_credits).
   *     The pipeline-level worker decides whether to abort or continue —
   *     by default we re-throw so the pipeline aborts and its remaining
   *     reservation is refunded by `runPipeline`'s catch-all.
   *   - Parent reservation exhausted → throws synchronously, the worker
   *     catches it and markJobPipelineFailed runs.
   */
  private async spawnChild<TChildInput, TChildResult>(
    pipelineId: string,
    userId: string,
    childConfig: LLMJobConfig<TChildInput, TChildResult>,
    childInput: TChildInput,
    parentBookId: string | null,
  ): Promise<TChildResult> {
    const sc = createJobServiceClient();

    // 1. Estimate worst-case for this child
    const requestedModel = (childInput as { model?: string }).model;
    const estimatedCredits = await calculateWorstCaseCredits(
      childConfig.useCase,
      requestedModel ?? childConfig.defaultModel,
    );
    const promptHash = hashJSON(childInput);
    const childBookId = extractBookId(childInput, parentBookId);

    // 2. Atomic INSERT child + decrement parent.credits_reserved.
    // If the parent's pool is exhausted (estimate-vs-actual drift bug), try
    // ONE top-up from the user's available balance and retry — see Phase 3
    // of the whiteboard-reservation-drift fix.
    const attemptSpawn = () =>
      sc.rpc('spawn_pipeline_child_llm_job', {
        p_user_id: userId,
        p_pipeline_id: pipelineId,
        p_use_case: childConfig.useCase,
        p_endpoint: childConfig.endpoint,
        p_module: childConfig.module,
        p_action: childConfig.action,
        p_prompt_input: childInput as Json,
        p_prompt_hash: promptHash,
        p_estimated_credits: estimatedCredits,
        p_book_id: (childBookId as unknown as string | undefined),
      });

    const firstAttempt = await attemptSpawn();
    if (firstAttempt.error) {
      logger.error('spawn_pipeline_child_llm_job RPC failed', {
        context: LOG_CTX,
        metadata: { pipelineId, useCase: childConfig.useCase },
        error: firstAttempt.error.message,
      });
      throw new Error(`spawn child failed: ${firstAttempt.error.message}`);
    }

    let result = firstAttempt.data?.[0];

    // Auto-top-up: if the parent reservation pool ran dry mid-pipeline,
    // draw the missing amount from the user's available_credits and retry
    // once. The total user spend is unchanged — `commit_credits` still
    // caps per-child commits at the child's reservation. Top-up only lets
    // the worst-case hold grow if the original estimate undersized it.
    if (
      result &&
      !result.success &&
      typeof result.message === 'string' &&
      result.message.startsWith('Parent reservation exhausted')
    ) {
      const have = result.parent_credits_remaining ?? 0;
      const gap = Math.max(estimatedCredits - have, 1);

      logger.warn('Parent reservation exhausted — attempting top-up', {
        context: LOG_CTX,
        metadata: {
          pipelineId,
          useCase: childConfig.useCase,
          estimatedCredits,
          parentRemaining: have,
          topUpAmount: gap,
        },
      });

      const { data: topUpData, error: topUpError } = await sc.rpc(
        'top_up_pipeline_reservation',
        {
          p_user_id: userId,
          p_pipeline_id: pipelineId,
          p_amount: gap,
        },
      );

      if (topUpError) {
        logger.error('top_up_pipeline_reservation RPC failed', {
          context: LOG_CTX,
          metadata: { pipelineId, gap },
          error: topUpError.message,
        });
        throw new Error(
          `spawn child rejected: ${result.message} (top-up failed: ${topUpError.message})`,
        );
      }

      const topUp = topUpData?.[0];
      if (!topUp?.success) {
        // Insufficient user balance OR pipeline already terminal — surface
        // the precise reason. Pipeline runner's catch refunds whatever
        // remains in the parent pool.
        throw new Error(
          `spawn child rejected: ${result.message} (top-up rejected: ${topUp?.message ?? 'Unknown'})`,
        );
      }

      logger.warn('Pipeline reservation topped up — retrying spawn', {
        context: LOG_CTX,
        metadata: {
          pipelineId,
          useCase: childConfig.useCase,
          addedCredits: gap,
          parentReservedAfter: topUp.parent_credits_reserved,
          userCreditsRemaining: topUp.user_credits_remaining,
        },
      });

      const retry = await attemptSpawn();
      if (retry.error) {
        throw new Error(`spawn child failed after top-up: ${retry.error.message}`);
      }
      result = retry.data?.[0];
    }

    if (!result?.success || !result.child_job_id) {
      throw new Error(`spawn child rejected: ${result?.message ?? 'Unknown reason'}`);
    }

    const childId = result.child_job_id as string;

    logger.info('Pipeline child spawned', {
      context: LOG_CTX,
      metadata: {
        pipelineId,
        childId,
        useCase: childConfig.useCase,
        estimatedCredits,
        parentRemaining: result.parent_credits_remaining,
      },
    });

    // 3-7. Shared post-create LLM-lifecycle (mark-running → execute →
    //      persist → commit → mark-completed). Re-throws on any failure
    //      after the lifecycle helper has marked the child failed; the
    //      pipeline runner's outer try/catch then triggers
    //      markJobPipelineFailed which refunds the parent's remaining
    //      pool.
    const { persistedData } = await runLLMJobLifecycleOnExistingJob(
      {
        jobId: childId,
        userId,
        serviceClient: sc,
        useCase: childConfig.useCase,
        module: childConfig.module,
        action: childConfig.action,
        endpoint: childConfig.endpoint,
        bookId: childBookId,
        executeLLMCall: (i) => childConfig.executeLLMCall(i, childId, userId),
        domainPersistence: childConfig.domainPersistence,
        logContext: LOG_CTX,
        pipelineId,
      },
      childInput,
    );

    return persistedData;
  }

  /**
   * Spawn a single child sys_jobs_export job within this pipeline.
   *
   * Mirror of `spawnChild` (LLM) for TTI / image-export workers. Differences:
   *   - The export row has no `credits_reserved` column. Credits are
   *     "transferred" by decrementing the parent pipeline's pool only.
   *   - The worker is provided as a callback by the caller (so we don't
   *     hard-bind to the character-image vs section-image route shape).
   *   - There is no auto-top-up retry for the spawn step. If the parent
   *     pool is exhausted, we surface an error and let the pipeline catch
   *     it. Top-up makes sense for LLM children where worst-case is more
   *     volatile; TTI cost is much closer to deterministic.
   */
  private async spawnExportChild(
    pipelineId: string,
    userId: string,
    config: ExportJobSpawnConfig,
    worker: (jobId: string, userId: string) => Promise<void>,
  ): Promise<ExportJobSpawnResult> {
    const sc = createJobServiceClient();

    // 1. Atomic INSERT child + decrement parent.credits_reserved.
    const { data: spawnData, error: spawnError } = await sc.rpc(
      'spawn_pipeline_child_export_job',
      {
        p_user_id: userId,
        p_pipeline_id: pipelineId,
        p_export_type: config.exportType,
        p_metadata: (config.initialMetadata ?? {}) as Json,
        p_estimated_credits: config.estimatedCredits,
        p_book_id: (config.bookId ?? null) as unknown as string | undefined,
        p_section_id: (config.sectionId ?? null) as unknown as string | undefined,
      },
    );

    if (spawnError) {
      logger.error('spawn_pipeline_child_export_job RPC failed', {
        context: LOG_CTX,
        metadata: { pipelineId, exportType: config.exportType },
        error: spawnError.message,
      });
      throw new Error(`spawn export child failed: ${spawnError.message}`);
    }

    const result = spawnData?.[0];
    if (!result?.success || !result.child_job_id) {
      throw new Error(
        `spawn export child rejected: ${result?.message ?? 'Unknown reason'}`,
      );
    }

    const childId = result.child_job_id as string;

    logger.info('Pipeline export child spawned', {
      context: LOG_CTX,
      metadata: {
        pipelineId,
        childId,
        exportType: config.exportType,
        estimatedCredits: config.estimatedCredits,
        parentRemaining: result.parent_credits_remaining,
      },
    });

    // 2. Run the worker. The worker owns the sys_jobs_export lifecycle
    // (markJobProcessing → markJobCompleted/Error). We just await its
    // resolution, then read the final state.
    try {
      await worker(childId, userId);
    } catch (err) {
      // Worker threw without setting a terminal status → mark row as ERROR
      // so the pipeline can surface a meaningful error and the row isn't
      // left dangling in PROCESSING.
      const errorMessage = err instanceof Error ? err.message : String(err);
      await sc
        .from('sys_jobs_export')
        .update({
          status: 'ERROR',
          error_message: errorMessage,
          completed_at: new Date().toISOString(),
        })
        .eq('id', childId);
      throw err;
    }

    // 3. Read the final row state and return.
    const { data: finalRow, error: readError } = await sc
      .from('sys_jobs_export')
      .select('id, status, metadata, error_message, file_url')
      .eq('id', childId)
      .single();

    if (readError || !finalRow) {
      throw new Error(
        `failed to read export child status: ${readError?.message ?? 'row not found'}`,
      );
    }

    if (finalRow.status === 'ERROR') {
      throw new Error(
        `export child failed: ${finalRow.error_message ?? 'unknown error'}`,
      );
    }

    if (finalRow.status !== 'COMPLETED') {
      throw new Error(
        `export child ended in non-terminal status: ${finalRow.status}`,
      );
    }

    return {
      jobId: finalRow.id,
      finalMetadata: finalRow.metadata,
      status: 'COMPLETED',
      errorMessage: undefined,
      fileUrl: finalRow.file_url,
    };
  }
}
