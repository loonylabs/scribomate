/**
 * TTS Cost Estimator — Single Source of Truth.
 *
 * Used by BOTH the route's pre-flight quotaCheck (in /initiate's
 * estimateCost phase) AND the worker's actual deduction. Drift between the
 * two would mean a 402-gate passes (estimate too low) but the worker fails
 * mid-job (real cost too high — after GDrive upload already happened).
 *
 * Worst-case scenario this prevents:
 * - User has 8,000 credits; pre-flight estimates 7,500 → passes
 * - Worker bills 9,000 → wallet goes negative or RPC fails AFTER the MP3
 *   has been uploaded (paid storage operation, can't roll back).
 *
 * Solution: route and worker both call estimateTTSCredits() with identical
 * inputs (text, model, multiplier). The drift-test (Layer 4 test suite)
 * verifies this invariant for N random inputs.
 */

import type { ModelConfigService } from '@/services/quota/model-config.service';
import { CREDITS_PER_DOLLAR } from '@/lib/quota/constants';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';

export interface EstimateTTSCreditsArgs {
  /** The exact text the worker will synthesise. */
  text: string;
  /** TTS model identifier (e.g. 'gemini-3.8-flash-tts'). */
  model: string;
  /**
   * ModelConfigService instance — caller passes their own (typically
   * `initializeModelConfigService(supabase)`) so this stays SSR-agnostic.
   */
  modelConfigService: ModelConfigService;
  /**
   * Storage / encoding multiplier applied on top of the model's per-character
   * USD cost. Defaults to the MP3 multiplier from EXPORT_CONFIG, but routes
   * targeting other audio formats can override.
   */
  storageMultiplier?: number;
}

/**
 * Returns the credit cost as an integer (rounded up — never under-charge).
 *
 * @returns Credits (always >= 1 for non-empty text).
 */
export async function estimateTTSCredits(
  args: EstimateTTSCreditsArgs
): Promise<number> {
  const { text, model, modelConfigService, storageMultiplier } = args;

  const baseCostDollars = await modelConfigService.calculateTTSCost(
    model,
    text.length
  );
  const multiplier =
    storageMultiplier ?? EXPORT_CONFIG.pricing.mp3.storageMultiplier;
  const totalCostDollars = baseCostDollars * multiplier;
  return Math.max(1, Math.ceil(totalCostDollars * CREDITS_PER_DOLLAR));
}
