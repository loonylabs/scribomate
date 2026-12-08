/**
 * Agent LLM Call Helper
 *
 * Routes Whiteboard-Auto-Pilot LLM calls through the pipeline's
 * `helpers.spawnLLMJob` so each call becomes a `sys_jobs_llm` child of
 * the parent `sys_jobs_pipeline` row, drawing from the per-pipeline
 * Pre-Deduction reservation.
 *
 * @since AI Agent v1.0 (Story 3 Fix: Credit Tracking)
 * @modified R42 / lj09 — `runAgentLLMCall` routes through
 *   `pipelineHelpers.spawnLLMJob`. Legacy `trackAgentLLMCall` was removed
 *   in the R42-Closure-Sweep (R101-Delete) along with the BookCreator-AP /
 *   Export-Studio-AP / Timeline-AP phase handlers that used it.
 *   `pipelineHelpers` is required — Whiteboard-AP is the only surviving
 *   caller and always runs under `WhiteboardAgentPipelineOrchestrator`.
 */

import { z } from 'zod';
import type { UsageModule, UsageAction } from '@/shared/types/usage-context.types';
import type { UseCase } from '@/shared/config/usecase.config';
import type { AgentPipelineState } from '../../agent.types';
import type { LLMJobConfig, LLMCallResult } from '@/lib/services/jobs/types';

/** Permissive passthrough schema for spawnLLMJob requestSchema (we already
 * validated at the pipeline boundary; per-child re-validation is redundant). */
const PASSTHROUGH_SCHEMA = z.unknown();

export interface RunAgentLLMCallOptions {
  /** Central UseCase identifier (matches EXEC_CONFIG entry) */
  useCase: UseCase;
  /** Operation identifier (used as endpoint suffix) */
  operationKey: string;
  /** Module/action for billing UI */
  module: UsageModule;
  action: UsageAction;
  /** Optional override for the model used (read off the input by spawnLLMJob otherwise) */
  model?: string;
}

/**
 * Run an agent LLM call. The agent state's `pipelineHelpers` (injected by
 * `WhiteboardAgentPipelineOrchestrator.executePipeline`) dispatch the call
 * as a child `sys_jobs_llm` row drawing from the parent's reservation pool.
 *
 * The `operation` returns the raw UseCase result; the wrapper extracts
 * billing fields (`model / inputTokens / outputTokens / reasoningTokens /
 * cacheReadTokens / costDollars`) for the per-child commit.
 *
 * @throws if `state.pipelineHelpers` is absent — the only legitimate caller
 *   is the Whiteboard-Auto-Pilot, which is always invoked under the
 *   pipeline orchestrator and always carries the helpers.
 */
export async function runAgentLLMCall<T>(
  state: AgentPipelineState,
  options: RunAgentLLMCallOptions,
  operation: () => Promise<T>,
): Promise<T> {
  if (!state.pipelineHelpers) {
    throw new Error(
      `runAgentLLMCall: state.pipelineHelpers is required. ` +
      `Caller "${options.operationKey}" must run under WhiteboardAgentPipelineOrchestrator. ` +
      `Legacy trackAgentLLMCall path was removed in the R42-Closure-Sweep.`,
    );
  }

  const bookId = state.bookId ?? '';
  // Spawn as a child LLM job. The closure captures `operation` so the
  // worker re-runs the same UseCase under the per-child reservation.
  const config: LLMJobConfig<unknown, T> = {
    useCase: options.useCase,
    module: options.module,
    action: options.action,
    endpoint: `agent/${options.operationKey}`,
    requestSchema: PASSTHROUGH_SCHEMA as never,
    defaultModel: options.model,
    executeLLMCall: async (): Promise<LLMCallResult<T>> => {
      const result = await operation();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r = result as any;
      return {
        data: result,
        model: r?.model || options.model || 'unknown',
        provider: r?.provider ?? 'unknown',
        inputTokens: r?.inputTokens ?? 0,
        outputTokens: r?.outputTokens ?? 0,
        reasoningTokens: r?.reasoningTokens,
        cacheReadTokens: r?.cacheReadTokens,
        costDollars: r?.costDollars ?? 0,
      };
    },
    // No domain persistence — phase handlers persist via their own
    // repositories (sess_whiteboard / cnt_books / cnt_book_sections).
    // Returning result.data keeps the contract symmetric.
    domainPersistence: async (childResult: LLMCallResult<T>) => childResult.data,
  };
  // The `input` arg is unused by the closure; pass a stable payload so
  // prompt_hash deduplication is consistent (child-vs-child within one
  // pipeline varies via the timestamp).
  return state.pipelineHelpers.spawnLLMJob<unknown, T>(
    config,
    { bookId, useCase: options.useCase, operationKey: options.operationKey, ts: Date.now() },
  );
}
