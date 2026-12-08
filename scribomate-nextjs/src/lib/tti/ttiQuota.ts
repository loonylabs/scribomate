/**
 * TTI Quota Helpers
 *
 * Provides credit calculation for TTI image generation.
 * Integrates with the existing quota/credits system.
 *
 * Pricing model: real cost from DB + offset credits (storage/egress overhead)
 * - Flash: $0.039/image → 3,900 + 500 = 4,400 credits
 * - Pro:   $0.14/image  → 14,000 + 500 = 14,500 credits
 *
 * @see Story TTI01: Infrastructure
 * @updated TTI Model Selection — model-aware pricing
 */

import type { TTIGenerationResult } from '@/shared/types/tti.types';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { CREDITS_PER_DOLLAR as CREDITS_PER_USD } from '@/lib/quota/constants';

/** Default per-image cost in USD (Flash model) */
const DEFAULT_PER_IMAGE_DOLLARS = 0.039;

// =============================================================================
// Reference-image-aware pricing
// =============================================================================

/**
 * Effective per-image dollar cost including the reference-image surcharge.
 *
 * For models with megapixel + reference pricing (FLUX.2 [pro]: $0.03 output +
 * $0.015 per reference image) the real cost scales with the number of
 * reference images sent in the request. For flat-priced models (Gemini,
 * FLUX.1) `perReferenceImageDollars` is 0/absent → returns the base cost.
 *
 * Single source of truth shared by the route's estimate gate AND the worker's
 * actual deduction, so both compute the same per-image cost (only the
 * `referenceImageCount` input differs: the gate uses a params-based estimate,
 * the worker the exact assembled reference count).
 */
export function effectiveTTIPerImageDollars(
  pricing: { perImageDollars: number; perReferenceImageDollars?: number },
  referenceImageCount: number,
): number {
  const perRef = pricing.perReferenceImageDollars ?? 0;
  return pricing.perImageDollars + perRef * Math.max(0, referenceImageCount);
}

// =============================================================================
// Model-aware pricing functions (new)
// =============================================================================

/**
 * Calculate total credits for a TTI image generation given the model's per-image cost.
 *
 * Formula: ceil(perImageDollars * CREDITS_PER_USD) + offsetCredits
 *
 * @param perImageDollars - Per-image cost in USD from cfg_models (default: Flash pricing)
 * @returns Number of credits to deduct
 */
export function calculateTTICreditsForModel(perImageDollars: number = DEFAULT_PER_IMAGE_DOLLARS): number {
  return Math.ceil(perImageDollars * CREDITS_PER_USD) + EXPORT_CONFIG.pricing.image.offsetCredits;
}

/**
 * Get the cost in dollars for a TTI generation given the model's per-image cost.
 * This is the dollar amount logged in bill_usage_logs.
 *
 * @param perImageDollars - Per-image cost in USD from cfg_models (default: Flash pricing)
 * @returns Cost in USD
 */
export function getTTICostDollarsForModel(perImageDollars: number = DEFAULT_PER_IMAGE_DOLLARS): number {
  return calculateTTICreditsForModel(perImageDollars) / CREDITS_PER_USD;
}

// =============================================================================
// Backward-compatible functions (used by agent pipeline + existing callers)
// =============================================================================

/**
 * Calculate credits for a TTI generation result.
 *
 * @param result - TTI generation result (images count used for calculation)
 * @param perImageDollars - Per-image cost in USD (default: Flash pricing)
 * @returns Number of credits to deduct
 */
export function calculateTTICredits(result: TTIGenerationResult, perImageDollars: number = DEFAULT_PER_IMAGE_DOLLARS): number {
  const creditsPerImage = calculateTTICreditsForModel(perImageDollars);
  return result.usage.imagesGenerated * creditsPerImage;
}

/**
 * Get estimated credits for planning/display.
 *
 * @param imageCount - Number of images to generate (default: 1)
 * @param perImageDollars - Per-image cost in USD (default: Flash pricing)
 * @returns Estimated credits
 */
export function getEstimatedTTICredits(imageCount: number = 1, perImageDollars: number = DEFAULT_PER_IMAGE_DOLLARS): number {
  return imageCount * calculateTTICreditsForModel(perImageDollars);
}

/**
 * Get the cost per image in credits.
 *
 * @param perImageDollars - Per-image cost in USD (default: Flash pricing)
 * @returns Credits per single image
 */
export function getTTICreditsPerImage(perImageDollars: number = DEFAULT_PER_IMAGE_DOLLARS): number {
  return calculateTTICreditsForModel(perImageDollars);
}

/**
 * Convert credits to dollars for usage logging.
 *
 * @param perImageDollars - Per-image cost in USD (default: Flash pricing)
 * @returns Cost in USD for a single image
 */
export function getTTICostDollars(perImageDollars: number = DEFAULT_PER_IMAGE_DOLLARS): number {
  return getTTICostDollarsForModel(perImageDollars);
}

/**
 * Format credits for display.
 *
 * @param credits - Number of credits
 * @param approximate - Whether to prefix with ~
 * @returns Formatted string (e.g., "4,400" or "~4,400")
 */
export function formatTTICredits(
  credits: number,
  approximate: boolean = false
): string {
  const formatted = credits.toLocaleString('en-US');
  return approximate ? `~${formatted}` : formatted;
}
