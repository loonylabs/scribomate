/**
 * Credit Reservation Helpers (R42 / lj02)
 *
 * Worst-case credit estimation for pre-flight reservation.
 *
 * Formula: `maxTokens × 0.7 × outputPerMillion × $1=100k credits`
 *        = `maxTokens × outputPerMillion × 0.07`
 *
 * Why 0.7? Pragmatic compromise. `maxTokens` is the hard cap on response
 *          length, but in practice LLMs rarely emit more than ~70% of it
 *          (most calls land around 30-50%). 0.7 covers the 95th-percentile
 *          response without locking up 2× the credits a typical job
 *          actually needs. The previous 0.5 factor was too tight — combined
 *          with estimate-vs-spawn model-mismatch (see
 *          `whiteboard-reservation-drift`) it left the parent pool
 *          underfunded for premium-model overrides. The intermediate
 *          1.0 factor was over-conservative: it doubled credit-locks for
 *          every pipeline. Defense-in-depth lives in
 *          `top_up_pipeline_reservation` — if estimate-vs-actual still
 *          drifts, the pipeline tops up from `available_credits` rather
 *          than crashing mid-way. So per-call buffer can stay tight.
 * Why output-only? Input tokens are usually < 5% of total cost; ignoring them
 *                  keeps the math simple and makes the estimate slightly
 *                  conservative (= safer for the platform).
 *
 * The `commit_credits` RPC caps actual deductions at the reserved amount, so
 * underestimating is safe-ish (covered by the platform if estimate < actual).
 * Overestimating just means the reservation is bigger than needed — refunded
 * automatically at job completion.
 */

import { logger } from '@/lib/logging';
import { getModelConfigCached } from '@/lib/quota/model-config-cache';
import {
  getMaxTokensForUseCase,
  type UseCase,
} from '@/shared/config/usecase.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { CREDITS_PER_DOLLAR } from '@/lib/quota/constants';

const LOG_CTX = 'CreditReservation';

/** Token-buffer factor — see file header for rationale. */
const TOKEN_BUFFER_FACTOR = 0.7;

/** Fallback used when a model has no pricing data (defensive). */
const DEFAULT_OUTPUT_PRICE_PER_MILLION = 5.0;

/**
 * Calculate the worst-case credit reservation for an LLM call.
 *
 * @param useCase central UseCase identifier (must have an EXEC_CONFIG entry)
 * @param model   the LLM model to be used (e.g., 'gemini-3-flash-preview').
 *                If omitted, falls back to the default model for the useCase.
 * @returns rounded-up integer credit amount (always >= 1)
 */
export async function calculateWorstCaseCredits(
  useCase: UseCase,
  model?: string
): Promise<number> {
  const maxTokens = getMaxTokensForUseCase(useCase);
  const resolvedModel = model ?? (await resolveModelForUseCase(useCase, undefined));

  const outputPerMillion = await getOutputPricePerMillion(resolvedModel);

  // Formula: maxTokens × TOKEN_BUFFER_FACTOR × (outputPerMillion / 1_000_000) × 100_000
  //        = maxTokens × outputPerMillion × (TOKEN_BUFFER_FACTOR × 0.1)
  const credits = Math.ceil(
    maxTokens * TOKEN_BUFFER_FACTOR * outputPerMillion * (CREDITS_PER_DOLLAR / 1_000_000)
  );

  // Defensive: never reserve 0 — even free models have setup overhead
  return Math.max(credits, 1);
}

/**
 * Look up the output price (per million tokens) for a model.
 * Uses the cached ModelConfigService — refreshes every 5 minutes.
 */
async function getOutputPricePerMillion(model: string): Promise<number> {
  try {
    const modelConfig = await getModelConfigCached();
    const cost = await modelConfig.getModelCost(model);
    if (cost.costPerMillionOutputTokens > 0) {
      return cost.costPerMillionOutputTokens;
    }
    logger.warn('Model has zero/missing output price — using default fallback', {
      context: LOG_CTX,
      metadata: { model, fallback: DEFAULT_OUTPUT_PRICE_PER_MILLION },
    });
  } catch (error) {
    logger.warn('Failed to look up model pricing — using default fallback', {
      context: LOG_CTX,
      metadata: { model, fallback: DEFAULT_OUTPUT_PRICE_PER_MILLION },
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return DEFAULT_OUTPUT_PRICE_PER_MILLION;
}
