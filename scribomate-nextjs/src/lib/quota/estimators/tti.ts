/**
 * TTI Cost Estimator — Single Source of Truth.
 *
 * Used by BOTH the route's pre-flight quotaCheck AND the worker's actual
 * billing. Wraps the existing `getTTIModelPricing` (DB lookup) +
 * `calculateTTICreditsForModel` (cents → credits) into a single call so
 * callers can't drift on the multiplier or rounding.
 *
 * For multi-image jobs (e.g. illustrated-book-lite generates N character
 * images), pass `imageCount` — the result is `imageCount × per-image-credits`.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getTTIModelPricing,
  getDefaultTTIPricing,
  type TTIModelPricingInfo,
} from '@/lib/tti/ttiModelPricing';
import {
  calculateTTICreditsForModel,
  effectiveTTIPerImageDollars,
} from '@/lib/tti/ttiQuota';

export interface EstimateTTICreditsArgs {
  /**
   * TTI model identifier (from cfg_models). If `null`/`undefined`, the
   * default model pricing is used. The route's `preValidation` should have
   * already verified user access to the model — this estimator only resolves
   * the per-image cost, no auth.
   */
  model?: string | null;
  /** Supabase client (service or auth — both work for cfg_models read). */
  supabase: SupabaseClient;
  /** How many images this job will produce. Default 1. */
  imageCount?: number;
  /**
   * Number of reference images sent per generated image. Only affects models
   * with reference-image pricing (FLUX.2 [pro]); flat-priced models ignore it.
   * The route's `estimateCost` gate passes a best-effort count from params
   * (the exact assembled count is only known later in the worker — moment-
   * derived references aren't visible at gate time), so for those models the
   * gate is a floor and the worker performs the exact deduction. Default 0.
   */
  referenceImageCount?: number;
}

/**
 * Returns credits per image × imageCount (rounded up). Falls back to default
 * pricing if the model lookup throws (defensive — the route's preValidation
 * should have caught model-access errors first, but if a model id was somehow
 * stale, prefer charging the default than erroring out the whole request).
 */
export async function estimateTTICredits(
  args: EstimateTTICreditsArgs
): Promise<number> {
  const { model, supabase, imageCount = 1, referenceImageCount = 0 } = args;

  let pricing: TTIModelPricingInfo;
  if (model) {
    try {
      pricing = await getTTIModelPricing(supabase, model);
    } catch {
      pricing = await getDefaultTTIPricing(supabase);
    }
  } else {
    pricing = await getDefaultTTIPricing(supabase);
  }

  const perImageDollars = effectiveTTIPerImageDollars(pricing, referenceImageCount);
  const creditsPerImage = calculateTTICreditsForModel(perImageDollars);
  return Math.max(1, creditsPerImage * Math.max(1, imageCount));
}
