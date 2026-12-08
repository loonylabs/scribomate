/**
 * LLM Cost Estimator — Thin wrapper around `calculateWorstCaseCredits`.
 *
 * LLM credit reservation already has a centralised worst-case calculator in
 * `creditReservation.ts` (used by LLMJobOrchestrator + PipelineJobOrchestrator
 * via the create_*_with_reservation RPCs). This file exists for API
 * consistency with the other estimators.
 *
 * Worst-case = maxTokens × TOKEN_BUFFER_FACTOR × outputPricePerMillion ×
 *              CREDITS_PER_DOLLAR / 1_000_000.
 *
 * The real billing happens via `commit_credits` RPC (actual tokens, actual
 * cost). The estimator's job is only to gate the reservation, so a small
 * upward bias (TOKEN_BUFFER_FACTOR) is intentional — leftover reservation
 * is returned to the user via the refund_credits RPC at job-finalise time.
 */

import { calculateWorstCaseCredits } from '@/lib/services/jobs/creditReservation';
import type { UseCase } from '@/shared/config/model-availability.config';

export interface EstimateLLMCreditsArgs {
  useCase: UseCase;
  /**
   * Optional override of the resolved model — if omitted, the estimator
   * resolves the default model for the useCase from cfg_models.
   */
  model?: string;
}

export async function estimateLLMCredits(
  args: EstimateLLMCreditsArgs
): Promise<number> {
  return calculateWorstCaseCredits(args.useCase, args.model);
}
