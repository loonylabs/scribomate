/**
 * Job State Transition Helpers (R42 / lj02)
 *
 * Thin wrappers around the sys_jobs_llm / sys_jobs_pipeline UPDATE statements.
 * All helpers expect a service-role client — see `createJobServiceClient`.
 *
 * Failure handlers (`markJobLLM/PipelineFailed`) automatically call
 * `refund_credits` to release any pending reservation back to the user.
 *
 * Includes `runStandaloneLLMJob()` — a synchronous helper for callers that
 * want a full LLM-job lifecycle (reservation → call → commit) inline,
 * without spawning a background worker. Used by background workers that
 * happen to make a sub-LLM-call (e.g. exports/thumbnail/initiate).
 */

import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type { UseCase } from '@/shared/config/usecase.config';
import type { UsageModule, UsageAction } from '@/shared/types/usage-context.types';
import { createJobServiceClient } from './serviceClient';
import { calculateWorstCaseCredits } from './creditReservation';
import { hashJSON } from './idempotency';
import type {
  SupabaseServiceClient,
  LLMJobCompletionData,
  LLMCallResult,
} from './types';

const LOG_CTX = 'JobHelpers';

// ============================================================================
// LLM Jobs
// ============================================================================

/** Mark an LLM job as `running` and stamp `started_at`. */
export async function markJobLLMRunning(
  supabase: SupabaseServiceClient,
  jobId: string
): Promise<void> {
  const { error } = await supabase
    .from('sys_jobs_llm')
    .update({
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .eq('id', jobId);

  if (error) {
    logger.warn('Failed to mark LLM job running', {
      context: LOG_CTX,
      metadata: { jobId },
      error: error.message,
    });
  }
}

/** Mark an LLM job as `completed` with full LLM metadata + result. */
export async function markJobLLMCompleted(
  supabase: SupabaseServiceClient,
  jobId: string,
  data: LLMJobCompletionData
): Promise<void> {
  const { error } = await supabase
    .from('sys_jobs_llm')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
      result_data: data.result_data,
      model: data.model,
      provider: data.provider,
      input_tokens: data.input_tokens,
      output_tokens: data.output_tokens,
      reasoning_tokens: data.reasoning_tokens ?? null,
      cache_read_tokens: data.cache_read_tokens ?? null,
      cost_dollars: data.cost_dollars,
    })
    .eq('id', jobId);

  if (error) {
    logger.error('Failed to mark LLM job completed', {
      context: LOG_CTX,
      metadata: { jobId },
      error: error.message,
    });
  }
}

/**
 * Mark an LLM job as `failed`, refund any reservation back to the user.
 * Idempotent — safe to call multiple times.
 */
export async function markJobLLMFailed(
  supabase: SupabaseServiceClient,
  userId: string,
  jobId: string,
  errorMessage: string
): Promise<void> {
  // Refund first — refund_credits writes the error_message and clears credits_reserved
  const { error: refundError } = await supabase.rpc('refund_credits', {
    p_user_id: userId,
    p_ref_table: 'sys_jobs_llm',
    p_ref_id: jobId,
    p_reason: errorMessage,
  });

  if (refundError) {
    logger.error('Failed to refund credits for failed LLM job', {
      context: LOG_CTX,
      metadata: { jobId, userId },
      error: refundError.message,
    });
  }

  // Mark failed (status update — error_message already written by refund_credits)
  const { error: updateError } = await supabase
    .from('sys_jobs_llm')
    .update({
      status: 'failed',
      completed_at: new Date().toISOString(),
    })
    .eq('id', jobId);

  if (updateError) {
    logger.error('Failed to mark LLM job failed', {
      context: LOG_CTX,
      metadata: { jobId },
      error: updateError.message,
    });
  }
}

// ============================================================================
// Pipeline Jobs
// ============================================================================

/** Mark a pipeline as `running` and stamp `started_at`. */
export async function markJobPipelineRunning(
  supabase: SupabaseServiceClient,
  pipelineId: string
): Promise<void> {
  const { error } = await supabase
    .from('sys_jobs_pipeline')
    .update({
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .eq('id', pipelineId);

  if (error) {
    logger.warn('Failed to mark pipeline running', {
      context: LOG_CTX,
      metadata: { pipelineId },
      error: error.message,
    });
  }
}

/** Mark a pipeline as `completed` (progress 100%, completed_at). */
export async function markJobPipelineCompleted(
  supabase: SupabaseServiceClient,
  pipelineId: string,
  resultSummary?: Record<string, unknown> | null
): Promise<void> {
  const { error } = await supabase
    .from('sys_jobs_pipeline')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
      progress_percent: 100,
      ...(resultSummary !== undefined && { result_summary: resultSummary as never }),
    })
    .eq('id', pipelineId);

  if (error) {
    logger.error('Failed to mark pipeline completed', {
      context: LOG_CTX,
      metadata: { pipelineId },
      error: error.message,
    });
  }
}

/**
 * Mark a pipeline as `failed`, refund the remaining pipeline reservation.
 */
export async function markJobPipelineFailed(
  supabase: SupabaseServiceClient,
  userId: string,
  pipelineId: string,
  errorMessage: string
): Promise<void> {
  const { error: refundError } = await supabase.rpc('refund_credits', {
    p_user_id: userId,
    p_ref_table: 'sys_jobs_pipeline',
    p_ref_id: pipelineId,
    p_reason: errorMessage,
  });

  if (refundError) {
    logger.error('Failed to refund credits for failed pipeline', {
      context: LOG_CTX,
      metadata: { pipelineId, userId },
      error: refundError.message,
    });
  }

  const { error: updateError } = await supabase
    .from('sys_jobs_pipeline')
    .update({
      status: 'failed',
      error_message: errorMessage,
      completed_at: new Date().toISOString(),
    })
    .eq('id', pipelineId);

  if (updateError) {
    logger.error('Failed to mark pipeline failed', {
      context: LOG_CTX,
      metadata: { pipelineId },
      error: updateError.message,
    });
  }
}

/**
 * Insufficient-credits error thrown by `runStandaloneLLMJob` when the
 * pre-flight reservation fails. Synchronous (no job row was ever created).
 */
export class InsufficientCreditsError extends Error {
  constructor(
    public readonly creditsRemaining: number,
    public readonly creditsRequired: number,
  ) {
    super(`Insufficient credits: have ${creditsRemaining}, need ${creditsRequired}`);
    this.name = 'InsufficientCreditsError';
  }
}

export interface StandaloneLLMJobOptions<TInput, TResult> {
  /** Central UseCase identifier (matches EXEC_CONFIG entry) */
  useCase: UseCase;
  /** Module label for billing UI (e.g., 'System', 'Book Creator') */
  module: UsageModule;
  /** Action label for billing UI (e.g., 'Thumbnail Generate') */
  action: UsageAction;
  /** Endpoint path used in commit_credits + sys_jobs_llm.endpoint */
  endpoint: string;
  /** Optional book ID — required for usage-log book scope (null is fine) */
  bookId?: string | null;
  /** Model used for worst-case reservation calc (optional override) */
  reservationModel?: string;
  /** Caller-supplied LLM call. Returns the raw result + billing fields. */
  executeLLMCall: (input: TInput) => Promise<LLMCallResult<TResult>>;
}

/**
 * Options for `runLLMJobLifecycleOnExistingJob`. Used by all three callers
 * (runStandaloneLLMJob, LLMJobOrchestrator.runWorker,
 * PipelineJobOrchestrator.spawnChild) — they share the post-create flow
 * (mark-running → execute → optional persist → commit → mark-completed).
 */
export interface LLMJobLifecycleOptions<TInput, TResult> {
  jobId: string;
  userId: string;
  /** Service-role client (caller may pre-create one to share across calls) */
  serviceClient: SupabaseServiceClient;

  // Billing context
  useCase: UseCase;
  module: UsageModule;
  action: UsageAction;
  endpoint: string;
  bookId?: string | null;

  /** LLM call (caller-supplied closure) */
  executeLLMCall: (input: TInput) => Promise<LLMCallResult<TResult>>;
  /**
   * Optional domain-persistence step run AFTER the LLM call but BEFORE
   * commit_credits. Throws are treated as persistence failure → user is
   * refunded (a failed job never bills the user). When omitted, `result_data`
   * stored in `sys_jobs_llm` is the raw `llmResult.data`.
   */
  domainPersistence?: (
    result: LLMCallResult<TResult>,
    input: TInput,
    userId: string,
    serviceClient: SupabaseServiceClient,
  ) => Promise<TResult>;

  /** Log context label for warnings/errors (e.g. 'LLMJobOrchestrator', 'PipelineJobOrchestrator') */
  logContext?: string;
  /** Pipeline ID — only used for log enrichment when called from a pipeline child */
  pipelineId?: string;
}

/**
 * Run a single LLM call as a tracked `sys_jobs_llm` job synchronously.
 *
 * Lifecycle (identical to `LLMJobOrchestrator.runWorker`, but blocking):
 *   1. Calculate worst-case reservation
 *   2. Atomic create_llm_job_with_reservation (INSERT row + reserve credits)
 *      — throws `InsufficientCreditsError` if user can't afford
 *   3. Mark `running`
 *   4. executeLLMCall (caller-supplied) — on throw: markFailed + rethrow
 *   5. commit_credits (debits actual + refunds unused reservation)
 *   6. Mark `completed` with result
 *
 * Use this when you have a long-running parent job (e.g. a `sys_jobs_export`
 * worker) that needs to make an LLM sub-call with full Pre-Deduction
 * semantics — Connection-Kill / Container-Crash mid-call always results
 * in either a refund (worker safety-net) or a credit debit + result, never
 * a "user paid but got nothing" or "we ate provider cost without billing"
 * gap. R42 / Phase 4.
 *
 * For the standard /initiate route flow (background worker, jobId returned
 * synchronously, frontend subscribes via Realtime), use
 * `LLMJobOrchestrator` / `createLLMJobRoute` instead.
 *
 * @returns the `jobId` (for audit) and the LLM call result (the caller
 *   continues with this).
 * @throws `InsufficientCreditsError` if reservation fails.
 * @throws the original LLM-call error if `executeLLMCall` throws (after
 *   the job row is marked failed and the reservation refunded).
 */
export async function runStandaloneLLMJob<TInput, TResult>(
  options: StandaloneLLMJobOptions<TInput, TResult>,
  input: TInput,
  userId: string,
): Promise<{ jobId: string; result: LLMCallResult<TResult> }> {
  const serviceClient = createJobServiceClient();

  // 1. Worst-case reservation
  const estimatedCredits = await calculateWorstCaseCredits(
    options.useCase,
    options.reservationModel,
  );

  // 2. Atomic create-with-reservation
  const promptHash = hashJSON(input);
  const bookId = options.bookId ?? null;
  const { data: createResult, error: createError } = await serviceClient.rpc(
    'create_llm_job_with_reservation',
    {
      p_user_id: userId,
      p_book_id: bookId as unknown as string,
      p_use_case: options.useCase,
      p_endpoint: options.endpoint,
      p_module: options.module,
      p_action: options.action,
      p_prompt_input: input as Json,
      p_prompt_hash: promptHash,
      p_estimated_credits: estimatedCredits,
    },
  );

  if (createError) {
    logger.error('runStandaloneLLMJob: create_llm_job_with_reservation failed', {
      context: LOG_CTX,
      metadata: { userId, useCase: options.useCase },
      error: createError.message,
    });
    throw new Error(`Failed to create LLM job: ${createError.message}`);
  }

  const created = createResult?.[0];
  if (!created?.success) {
    throw new InsufficientCreditsError(
      created?.credits_remaining ?? 0,
      estimatedCredits,
    );
  }

  const jobId = created.job_id as string;

  // 3-6. Shared post-create lifecycle
  const { llmResult } = await runLLMJobLifecycleOnExistingJob({
    jobId,
    userId,
    serviceClient,
    useCase: options.useCase,
    module: options.module,
    action: options.action,
    endpoint: options.endpoint,
    bookId,
    executeLLMCall: options.executeLLMCall,
    logContext: 'runStandaloneLLMJob',
  }, input);

  return { jobId, result: llmResult };
}

/**
 * Run the post-create LLM-job lifecycle on an existing job row:
 * mark-running → executeLLMCall → optional domainPersistence →
 * commit_credits → mark-completed.
 *
 * Used by `runStandaloneLLMJob`, `LLMJobOrchestrator.runWorker` and
 * `PipelineJobOrchestrator.spawnChild` — the three pre-create steps
 * differ (atomic reservation vs. parent-pool decrement) but everything
 * after the row exists is identical.
 *
 * Failure handling:
 * - LLM call throws → `markJobLLMFailed` (refunds reservation), re-throws.
 * - `domainPersistence` throws → `markJobLLMFailed`, re-throws (full refund).
 * - `commit_credits` fails → `markJobLLMFailed`, throws.
 *
 * @returns `{ persistedData, llmResult }`. When `domainPersistence` is
 *   omitted, `persistedData === llmResult.data`.
 */
export async function runLLMJobLifecycleOnExistingJob<TInput, TResult>(
  options: LLMJobLifecycleOptions<TInput, TResult>,
  input: TInput,
): Promise<{ persistedData: TResult; llmResult: LLMCallResult<TResult> }> {
  const ctx = options.logContext ?? LOG_CTX;
  const { jobId, userId, serviceClient } = options;

  // 1. Mark running
  await markJobLLMRunning(serviceClient, jobId);

  // 2. Execute LLM call
  let llmResult: LLMCallResult<TResult>;
  try {
    llmResult = await options.executeLLMCall(input);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn('LLM call failed', {
      context: ctx,
      metadata: { jobId, userId, useCase: options.useCase, ...(options.pipelineId && { pipelineId: options.pipelineId }) },
      error: msg,
    });
    await markJobLLMFailed(serviceClient, userId, jobId, `LLM call failed: ${msg}`);
    throw err;
  }

  // 3. Optional domain persistence (a throw here refunds the user in full)
  let persistedData: TResult;
  if (options.domainPersistence) {
    try {
      persistedData = await options.domainPersistence(llmResult, input, userId, serviceClient);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('Domain persistence failed — refunding user (provider cost absorbed)', {
        context: ctx,
        metadata: {
          jobId,
          userId,
          useCase: options.useCase,
          model: llmResult.model,
          provider: llmResult.provider,
          inputTokens: llmResult.inputTokens,
          outputTokens: llmResult.outputTokens,
          costDollars: llmResult.costDollars,
          ...(options.pipelineId && { pipelineId: options.pipelineId }),
        },
        error: msg,
      });
      await markJobLLMFailed(serviceClient, userId, jobId, `Domain persistence failed: ${msg}`);
      throw err;
    }
  } else {
    persistedData = llmResult.data;
  }

  // 4. Commit credits (atomic: debit actual + refund unused reservation +
  //    INSERT bill_usage_logs + INSERT bill_credit_ledger)
  const { data: commitData, error: commitError } = await serviceClient.rpc('commit_credits', {
    p_user_id: userId,
    p_ref_table: 'sys_jobs_llm',
    p_ref_id: jobId,
    p_actual_cost_dollars: llmResult.costDollars,
    p_provider: llmResult.provider,
    p_model: llmResult.model,
    p_endpoint: options.endpoint,
    p_module: options.module,
    p_action: options.action,
    p_book_id: options.bookId ?? undefined,
    p_input_tokens: llmResult.inputTokens,
    p_output_tokens: llmResult.outputTokens,
    p_reasoning_tokens: llmResult.reasoningTokens ?? undefined,
    p_cache_read_tokens: llmResult.cacheReadTokens ?? undefined,
  });

  if (commitError || !commitData?.[0]?.success) {
    const msg = commitError?.message ?? commitData?.[0]?.message ?? 'Unknown commit error';
    logger.error('commit_credits failed after successful LLM call', {
      context: ctx,
      metadata: { jobId, userId, useCase: options.useCase, ...(options.pipelineId && { pipelineId: options.pipelineId }) },
      error: msg,
    });
    await markJobLLMFailed(serviceClient, userId, jobId, `Credit commit failed: ${msg}`);
    throw new Error(`Credit commit failed: ${msg}`);
  }

  // 5. Mark completed (writes result_data + LLM metadata)
  await markJobLLMCompleted(serviceClient, jobId, {
    result_data: persistedData as unknown as Json,
    model: llmResult.model,
    provider: llmResult.provider,
    input_tokens: llmResult.inputTokens,
    output_tokens: llmResult.outputTokens,
    reasoning_tokens: llmResult.reasoningTokens ?? null,
    cache_read_tokens: llmResult.cacheReadTokens ?? null,
    cost_dollars: llmResult.costDollars,
  });

  logger.info('LLM job lifecycle completed', {
    context: ctx,
    metadata: {
      jobId,
      userId,
      useCase: options.useCase,
      model: llmResult.model,
      creditsCommitted: commitData[0].credits_committed,
      creditsRefunded: commitData[0].credits_refunded,
      ...(options.pipelineId && { pipelineId: options.pipelineId }),
    },
  });

  return { persistedData, llmResult };
}

/** Update pipeline progress (current_phase / sub_phase / progress_percent). */
export async function updatePipelinePhase(
  supabase: SupabaseServiceClient,
  pipelineId: string,
  phase: string,
  subPhase?: string,
  progressPercent?: number
): Promise<void> {
  const { error } = await supabase
    .from('sys_jobs_pipeline')
    .update({
      current_phase: phase,
      sub_phase: subPhase ?? null,
      progress_percent: progressPercent ?? null,
    })
    .eq('id', pipelineId);

  if (error) {
    logger.warn('Failed to update pipeline phase', {
      context: LOG_CTX,
      metadata: { pipelineId, phase, subPhase, progressPercent },
      error: error.message,
    });
  }
}

/**
 * Patch `sys_jobs_pipeline.input_config.options.sectionCount` to the actual
 * section count produced by concept-extraction (read-merge-write).
 *
 * Background: the whiteboard mapper renders the section-writing progress
 * counter ("Kapitel schreiben · x/N") off this exact field. The original
 * value is the caller's *hint* (Story-Spark age-derived 3-7, or Whiteboard
 * modal user input) — the concept-LLM may produce a different count.
 * Without this reconciliation step the UI freezes at the hint (capped via
 * `Math.min(seen, expected)` in the mapper) while extra sections are still
 * being written. Called once per pipeline run, right after the concept lands
 * in `book_data`.
 *
 * Errors are logged and swallowed — this is a UI-cosmetics nicety, never a
 * reason to fail an otherwise-successful pipeline.
 */
export async function reconcileActualSectionCount(
  supabase: SupabaseServiceClient,
  pipelineId: string,
  actualCount: number,
): Promise<void> {
  const { data, error: readErr } = await supabase
    .from('sys_jobs_pipeline')
    .select('input_config')
    .eq('id', pipelineId)
    .single();

  if (readErr) {
    logger.warn('reconcileActualSectionCount: failed to read input_config', {
      context: LOG_CTX,
      metadata: { pipelineId, actualCount },
      error: readErr.message,
    });
    return;
  }

  const existing = (data?.input_config ?? {}) as Record<string, unknown>;
  const existingOpts = (existing.options ?? {}) as Record<string, unknown>;

  // Skip the round-trip when nothing would change.
  if (existingOpts.sectionCount === actualCount) return;

  const merged: Record<string, unknown> = {
    ...existing,
    options: {
      ...existingOpts,
      sectionCount: actualCount,
    },
  };

  const { error: writeErr } = await supabase
    .from('sys_jobs_pipeline')
    .update({ input_config: merged as Json })
    .eq('id', pipelineId);

  if (writeErr) {
    logger.warn('reconcileActualSectionCount: failed to write input_config', {
      context: LOG_CTX,
      metadata: { pipelineId, actualCount },
      error: writeErr.message,
    });
  }
}
