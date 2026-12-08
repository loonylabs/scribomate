/**
 * Job Orchestrator Types (R42 / lj02)
 *
 * Shared type definitions for the LLMJobOrchestrator and PipelineJobOrchestrator.
 * See docs/stories/lj02_backend-foundation.md for context.
 */

import type { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/supabase/database.types';
import type { UseCase } from '@/shared/config/usecase.config';
import type { UsageModule, UsageAction } from '@/shared/types/usage-context.types';

/**
 * Service-role Supabase client used by background workers.
 * Bypasses RLS for system-level writes (job state, billing).
 */
export type SupabaseServiceClient = SupabaseClient<Database>;

/**
 * Identifier for a multi-step pipeline kind.
 * Mirrors `sys_jobs_pipeline.kind` values.
 */
export type PipelineKind =
  | 'whiteboard-full'
  | 'whiteboard-story-only'
  | 'agent-book-creation'
  | 'agent-book-pipeline'
  | 'agent-export-studio-pipeline'
  | 'agent-timeline-pipeline'
  // Export-Studio character-extraction: Visual-extract → Persona-Pass-2.
  // Replaces the legacy single-call /extract-characters/initiate route.
  | 'character-extraction'
  // One-Click "Illustriertes Buch (Lite)" — Pass1+Pass2 +
  // per-character image + per-section moment+image. First pipeline that
  // spawns TTI export-children via spawnExportJob.
  | 'illustrated-book-lite'
  // Adventure Mode — build pipeline (3-pass + validate) producing a full
  // AdventureSkeleton persisted into cnt_adventures.
  | 'adventure-build'
  // Adventure Mode — lazy prep pipeline (compress sections in parallel +
  // extract hooks) that runs when the user opens the Adventure card.
  // Replaces the former single-LLM-job /api/adventure/extract/initiate.
  | 'adventure-prep';

/**
 * Standard response shape returned by `/initiate` endpoints.
 *
 * Discriminated union — `cached: true` means the route resolved a cache-hit
 * via its `preValidate` hook (R91): no job was created, no credits reserved
 * or charged, and the full result is inlined under `data`. The frontend
 * helper (`postViaJobPipeline`) detects this branch and resolves the
 * promise immediately without subscribing to Realtime.
 */
export type JobInitiateResponse =
  | JobInitiateJobResponse
  | JobInitiateCachedResponse;

export interface JobInitiateJobResponse {
  success: true;
  jobId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  /** Pre-flight estimated cost in credits (worst-case) */
  estimatedCredits: number;
  /** True when the request was deduplicated against a recent in-flight job */
  alreadyRunning?: boolean;
  cached?: never;
}

export interface JobInitiateCachedResponse<T = unknown> {
  success: true;
  cached: true;
  /** The result_data that would normally come from sys_jobs_llm.result_data */
  data: T;
  estimatedCredits: 0;
  quotaInfo: { creditsUsed: 0; costDollars: 0 };
  jobId?: never;
}

/**
 * The result of an LLM call as produced by the worker.
 * Includes everything required for `commit_credits`.
 */
export interface LLMCallResult<T> {
  data: T;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  cacheReadTokens?: number;
  /** Actual cost in dollars (will be capped at the reserved amount in commit_credits) */
  costDollars: number;
}

/**
 * Domain-persistence callback signature.
 * Runs in the worker AFTER `executeLLMCall` succeeds, BEFORE `commit_credits`.
 *
 * Returns the data that gets stored in `sys_jobs_llm.result_data` and is
 * returned to the frontend via the status endpoint.
 *
 * If this callback throws, the worker treats it as a persistence failure
 * and refunds the user (a failed job never bills the user).
 */
export type DomainPersistenceFn<TInput, TResult> = (
  result: LLMCallResult<TResult>,
  input: TInput,
  userId: string,
  supabase: SupabaseServiceClient
) => Promise<TResult>;

/**
 * Pre-validation hook outcome.
 * Synchronous gate that runs after auth + schema validation but BEFORE the
 * credit reservation / job creation. Use this for business-logic checks
 * that warrant a clean HTTP error code (404/409/422) instead of a job
 * failure with an opaque error_message.
 */
export type PreValidateOutcome =
  | { kind: 'ok' }
  /** Short-circuit return — no job is created, the body is sent verbatim. */
  | { kind: 'short-circuit'; status: number; body: Record<string, unknown> };

/**
 * Configuration for an LLM job orchestrator instance.
 * One config per UseCase.
 */
export interface LLMJobConfig<TInput, TResult> {
  /** Identifier for this LLM use case (matches central EXEC_CONFIG) */
  useCase: UseCase;

  /** Module label for billing UI (e.g., 'Book Creator', 'Whiteboard') */
  module: UsageModule;

  /** Action label for billing UI (e.g., 'Genre Create') */
  action: UsageAction;

  /** Original endpoint path (logging + sys_jobs_llm.endpoint) */
  endpoint: string;

  /** Zod schema for validating request body */
  requestSchema: z.ZodSchema<TInput>;

  /**
   * Default model when the request does not provide one.
   * If omitted, falls back to `resolveModelForUseCase(useCase, undefined)`.
   */
  defaultModel?: string;

  /**
   * Optional pre-validation hook — runs synchronously after auth + schema
   * validation, before credit reservation. Use this for business-logic
   * checks that should surface as a synchronous HTTP error (e.g. "no
   * characters cast yet" → 409, "no characters in book" → 422). Either:
   *   - returns `{ kind: 'ok' }` to proceed
   *   - returns `{ kind: 'short-circuit', status, body }` to send the body
   *     verbatim with the given HTTP status — no job is created, no credits
   *     are reserved.
   *
   * Avoid using this for things that the worker can detect anyway (those
   * should bubble through job-failed). Reserve it for clean UI gates.
   */
  preValidate?: (
    input: TInput,
    userId: string,
    supabase: SupabaseServiceClient
  ) => Promise<PreValidateOutcome>;

  /**
   * The actual LLM call execution.
   * Runs in the background worker — must return `LLMCallResult` with billing
   * metadata (model, tokens, costDollars).
   */
  executeLLMCall: (
    input: TInput,
    jobId: string,
    userId: string
  ) => Promise<LLMCallResult<TResult>>;

  /**
   * Persist result into the domain table (e.g., cnt_book_sections).
   * Runs in the worker after executeLLMCall succeeds.
   * Returns the data stored in `sys_jobs_llm.result_data`.
   *
   * If your UseCase is stateless (e.g., generate-genre returns options that
   * the user picks later), simply return `result.data`.
   */
  domainPersistence: DomainPersistenceFn<TInput, TResult>;
}

/**
 * Configuration for a pipeline orchestrator instance.
 */
export interface PipelineJobConfig<TInput> {
  /** Pipeline classification — mirrors `sys_jobs_pipeline.kind` */
  kind: PipelineKind;

  /** Original endpoint path (logging + sys_jobs_pipeline.endpoint via metadata) */
  endpoint: string;

  /** Zod schema for validating request body */
  requestSchema: z.ZodSchema<TInput>;

  /**
   * Estimate worst-case total credits before pipeline starts.
   * Sum of all expected child LLM jobs' worst-case reservations.
   */
  estimateCredits: (input: TInput) => Promise<number>;

  /**
   * Run the pipeline. Spawns child LLM jobs, manages phases.
   * Throws on failure — orchestrator handles refund + status update.
   */
  executePipeline: (
    pipelineId: string,
    input: TInput,
    userId: string,
    helpers: PipelineExecutionHelpers
  ) => Promise<void>;
}

/**
 * Configuration for spawning a sys_jobs_export child via the pipeline.
 * Used by `PipelineExecutionHelpers.spawnExportJob`.
 */
export interface ExportJobSpawnConfig {
  /** export_type identifier (e.g. 'character-image-variant', 'section-image') */
  exportType: string;
  /** Worst-case credits drawn from the parent pipeline's reservation pool */
  estimatedCredits: number;
  /** Optional book_id to set on the new sys_jobs_export row */
  bookId?: string | null;
  /** Optional section_id to set on the new sys_jobs_export row */
  sectionId?: string | null;
  /** Initial metadata stored on the row at INSERT time (worker may overwrite later) */
  initialMetadata?: Json;
}

/**
 * Result returned by `spawnExportJob` after the worker completes.
 */
export interface ExportJobSpawnResult {
  /** sys_jobs_export.id of the created row */
  jobId: string;
  /** Final metadata as written by the worker */
  finalMetadata: Json | null;
  /** Final status — COMPLETED on success, ERROR on failure */
  status: 'COMPLETED' | 'ERROR';
  /** Error message if status = ERROR */
  errorMessage?: string;
  /** Optional file_url stamped by the worker (signed URL or storage path) */
  fileUrl?: string | null;
}

/**
 * Helpers passed to `executePipeline` for child-job spawning and progress.
 */
export interface PipelineExecutionHelpers {
  /**
   * Spawn a child LLM job within this pipeline.
   * The child runs synchronously inline (within the parent worker) and
   * draws credits from the pipeline's reservation pool.
   *
   * NOTE: Full implementation lands in Story 8 (Story Spark pipeline).
   *       This signature documents the contract.
   */
  spawnLLMJob: <TInput, TResult>(
    config: LLMJobConfig<TInput, TResult>,
    input: TInput
  ) => Promise<TResult>;

  /**
   * Spawn a child sys_jobs_export job within this pipeline (TTI / image-export).
   *
   * Lifecycle:
   *   1. Atomically INSERT a sys_jobs_export row with `pipeline_id` set and
   *      decrement the parent pipeline's `credits_reserved` (RPC
   *      `spawn_pipeline_child_export_job`).
   *   2. Invoke the caller-supplied `worker` with the new jobId. The worker
   *      is responsible for the standard sys_jobs_export lifecycle
   *      (markJobProcessing → markJobCompleted/Error).
   *   3. After the worker resolves, re-read the row and return its final
   *      status + metadata.
   *
   * The worker MUST not perform its own credit reservation — the parent
   * pipeline's pool already accounts for this child's worst-case cost.
   * (See `20260508100000_pipeline_export_children.sql` for the rationale.)
   *
   * If the worker throws, this helper marks the row as ERROR and re-throws.
   * The pipeline runner's outer catch then refunds whatever remains in the
   * parent pool.
   */
  spawnExportJob: (
    config: ExportJobSpawnConfig,
    worker: (jobId: string, userId: string) => Promise<void>
  ) => Promise<ExportJobSpawnResult>;

  /** Update pipeline state (phase, sub_phase, progress percentage 0-100) */
  updatePhase: (phase: string, subPhase?: string, progressPercent?: number) => Promise<void>;
}

/**
 * Update payload for `markJobLLMCompleted`.
 * Mirrors the columns in sys_jobs_llm that the worker fills.
 */
export interface LLMJobCompletionData {
  result_data: Json;
  model: string;
  provider: string;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens?: number | null | undefined;
  cache_read_tokens?: number | null | undefined;
  cost_dollars: number;
}
