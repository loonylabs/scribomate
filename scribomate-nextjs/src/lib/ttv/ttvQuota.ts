/**
 * TTV Quota Helpers
 *
 * Provides credit calculation for TTV video generation.
 * Integrates with the existing quota/credits system.
 *
 * Pricing:
 * - Per-second pricing (unlike TTI which is per-image)
 * - Currently: 15,000 credits per second of video
 * - 4s video = 60,000 credits (~$0.60)
 * - 8s video = 120,000 credits (~$1.20)
 *
 * @see TTV Integration Plan
 */

import type { TTVGenerationResult, VideoDuration } from './types';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { CREDITS_PER_DOLLAR as CREDITS_PER_USD } from '@/lib/quota/constants';

/**
 * Credits per second of video
 * Based on estimated Veo 3 pricing ($0.15/s = 15,000 credits)
 */
const CREDITS_PER_SECOND = EXPORT_CONFIG.pricing.momentVideo?.creditsPerSecond ?? 15000;

/**
 * Calculate credits for a TTV generation
 *
 * Uses per-second pricing based on actual video duration.
 *
 * @param result - TTV generation result
 * @returns Number of credits to deduct
 */
export function calculateTTVCredits(result: TTVGenerationResult): number {
  return result.durationSeconds * CREDITS_PER_SECOND;
}

/**
 * Calculate credits for a given duration
 *
 * @param durationSeconds - Video duration in seconds
 * @returns Number of credits
 */
export function calculateTTVCreditsForDuration(durationSeconds: number): number {
  return durationSeconds * CREDITS_PER_SECOND;
}

/**
 * Get estimated credits for planning/display
 *
 * This is shown to users before generation to inform them
 * about the expected credit cost.
 *
 * @param durationSeconds - Video duration in seconds (default: 6)
 * @returns Estimated credits
 */
export function getEstimatedTTVCredits(durationSeconds: VideoDuration = 6): number {
  return durationSeconds * CREDITS_PER_SECOND;
}

/**
 * Get the cost per second in credits
 *
 * Useful for UI display (e.g., "~15,000 credits per second")
 *
 * @returns Credits per second of video
 */
export function getTTVCreditsPerSecond(): number {
  return CREDITS_PER_SECOND;
}

/**
 * Convert credits to dollars for usage logging
 *
 * @param durationSeconds - Video duration in seconds
 * @returns Cost in USD
 */
export function getTTVCostDollars(durationSeconds: number): number {
  return (durationSeconds * CREDITS_PER_SECOND) / CREDITS_PER_USD;
}

/**
 * Format credits for display
 *
 * @param credits - Number of credits
 * @param approximate - Whether to prefix with ~
 * @returns Formatted string (e.g., "90,000" or "~90,000")
 */
export function formatTTVCredits(
  credits: number,
  approximate: boolean = false
): string {
  const formatted = credits.toLocaleString('en-US');
  return approximate ? `~${formatted}` : formatted;
}

/**
 * Format cost estimate for display
 *
 * @param durationSeconds - Video duration in seconds
 * @returns Formatted string (e.g., "~90,000 credits ($0.90)")
 */
export function formatTTVCostEstimate(durationSeconds: VideoDuration): string {
  const credits = getEstimatedTTVCredits(durationSeconds);
  const dollars = getTTVCostDollars(durationSeconds);
  return `~${credits.toLocaleString('en-US')} credits ($${dollars.toFixed(2)})`;
}

/**
 * Check if user has enough credits for video generation
 *
 * @param availableCredits - User's current credit balance
 * @param durationSeconds - Video duration in seconds
 * @returns True if user has enough credits
 */
export function hasEnoughCreditsForVideo(
  availableCredits: number,
  durationSeconds: VideoDuration
): boolean {
  return availableCredits >= getEstimatedTTVCredits(durationSeconds);
}
