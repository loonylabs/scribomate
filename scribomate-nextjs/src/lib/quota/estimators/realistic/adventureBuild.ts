/**
 * Realistic Pre-Click Credit Estimate — Adventure Build
 *
 * Pure, client-safe helper. Same philosophy as
 * `estimateIllustratedBookLiteRealisticCredits` — the server-side estimate is
 * worst-case-with-retry (2× all 7 structural passes + intro), which overstates
 * actual cost ~2-3× for a happy-path run.
 *
 * Calibration (2026-05-24, real run, compact-size adventure):
 *
 *   naturalSize = 'compact' (~15 min playtime, 3-5 beats for the '7-8' age group)
 *   → ~10,000 credits actually spent end-to-end (build + validate, no retry hit)
 *
 *   Decomposed:
 *     - BASE        = cast + map + items + interactables + dares + self + intro
 *                     (relatively constant per book complexity)
 *     - PER_BEAT    = build-beats pass cost per beat slot
 *
 *   Solving with the observed 10k for 4 beats (mid of 3-5 range):
 *     BASE + 4 × PER_BEAT ≈ 10,000
 *     → BASE = 7,000, PER_BEAT = 750  ⇒  7000 + 4 × 750 = 10,000  ✓
 *
 *   For longer adventures (older age groups → higher beat counts via
 *   `BEAT_COUNT_RANGE`), per-beat scaling keeps the estimate honest:
 *     7-8   (3-5 beats) → ~9.0k - 10.75k credits
 *     9-11  (5-7 beats) → ~10.75k - 12.25k credits
 *     12-13 (6-9 beats) → ~11.5k - 13.75k credits
 *     14+   (7-10 beats) → ~12.25k - 14.5k credits
 *
 *   We use the **midpoint** of the age group's beat range as the displayed
 *   estimate (the EXTRACT-LLM picks naturalSize, but at display-time we don't
 *   know whether this hook will derive to compact or standard — most hooks
 *   for the '7-8' group come back compact, so the midpoint is the honest
 *   ballpark across the population).
 *
 * Re-calibrate from prod data:
 *
 *   SELECT bp.metadata->>'kind' AS kind,
 *          COUNT(*) AS runs,
 *          ROUND(AVG(bp.credits_actual)::numeric) AS avg_credits,
 *          ROUND(percentile_cont(0.75) WITHIN GROUP (
 *            ORDER BY bp.credits_actual
 *          )::numeric) AS p75_credits
 *   FROM sys_jobs_pipeline bp
 *   WHERE bp.metadata->>'kind' = 'adventure-build'
 *     AND bp.status = 'COMPLETED'
 *     AND bp.created_at > NOW() - INTERVAL '30 days'
 *   GROUP BY 1;
 *
 * Property guarantee (see unit test): for every `AdventureEligibleAgeGroup`,
 * the realistic value must stay STRICTLY below the server worst-case.
 */

import { BEAT_COUNT_RANGE, type AdventureEligibleAgeGroup } from '@/shared/types/adventure.types';

/** Per-pipeline overhead: cast + map + items + interactables + dares + self + intro. */
export const ADVENTURE_BUILD_BASE_CREDITS = 7_000;

/** Per-beat marginal cost of the build-beats pass. */
export const ADVENTURE_BUILD_PER_BEAT_CREDITS = 750;

export interface AdventureBuildEstimateInput {
  ageGroup: AdventureEligibleAgeGroup;
}

/**
 * Realistic pre-click credit estimate for an Adventure Build run.
 * Uses the midpoint of the age group's `BEAT_COUNT_RANGE` as the beat count.
 *
 * Deterministic, no IO. Safe to call on every render.
 */
export function estimateAdventureBuildRealisticCredits(
  input: AdventureBuildEstimateInput,
): number {
  const range = BEAT_COUNT_RANGE[input.ageGroup];
  const beatMidpoint = Math.round((range.min + range.max) / 2);
  return ADVENTURE_BUILD_BASE_CREDITS + beatMidpoint * ADVENTURE_BUILD_PER_BEAT_CREDITS;
}
