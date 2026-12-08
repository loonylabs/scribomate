/**
 * TTV Cost Estimator — Thin wrapper around `calculateTTVCreditsForDuration`.
 *
 * TTV pricing is already centralized in ttvQuota.ts; this file exists purely
 * for API consistency with the other estimators (`estimateXxxCredits` is the
 * canonical name across TTS/TTI/TTV/LLM). Both the moment-video route and the
 * worker call this — no parallel path remains.
 */

import { calculateTTVCreditsForDuration } from '@/lib/ttv/ttvQuota';
import type { VideoDuration } from '@/lib/ttv/types';

export interface EstimateTTVCreditsArgs {
  /** Video duration in seconds (typed to the supported set). */
  durationSeconds: VideoDuration;
}

export function estimateTTVCredits(args: EstimateTTVCreditsArgs): number {
  return calculateTTVCreditsForDuration(args.durationSeconds);
}
