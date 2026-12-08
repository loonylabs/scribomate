/**
 * Realistic Pre-Click Credit Estimate — Illustrated Book Lite
 *
 * Pure, client-safe helper analogous to Story-Spark's `estimateStorySparkCredits`.
 * No Supabase, no logger — can be imported from React components without
 * dragging server-only deps into the client bundle.
 *
 * Why a separate "realistic" estimator instead of just calling the server-side
 * `estimateIllustratedBookLiteCredits()`?
 *
 *   - The server estimate is the **worst-case reservation** (K_MAX=8 chars,
 *     N_MAX=12 sections, every LLM call padded to `maxTokens`). Showing that
 *     to users would scare them — for a typical 5-section / 3-character book
 *     it overstates real cost by 2-3×.
 *   - Story Spark deliberately chose a p75-calibrated client-side estimator
 *     for the same UX reason. Lite follows the same pattern for consistency.
 *
 * Calibration (from one real end-to-end run):
 *
 *   N = 5 sections, K = 3 characters → total ~45,000 credits actually spent
 *
 *   Solving:  BASE + K × BUNDLE + N × BUNDLE  ≈ 45,000
 *             500 + 3 × 5,600 + 5 × 5,600     = 45,300  ✓
 *
 *   The per-asset BUNDLE = 1 TTI render + the LLM prompt(s) that drive it.
 *   It's the same number for characters and sections because in both cases
 *   the LLM cost is dominated by a single Pro-class call (char-prompt for
 *   chars, moment-prompt for sections) plus one Imagen render — character
 *   visual extraction (Pass 1) maps roughly to moment discovery (Pass 3)
 *   in per-asset cost. The collapsing simplification holds within ±5%.
 *
 * Re-calibrate every few months from prod data:
 *
 *   SELECT bp.metadata->>'kind' AS pipeline_kind,
 *          COUNT(*) AS runs,
 *          ROUND(AVG(bp.credits_actual)::numeric) AS avg_credits,
 *          ROUND(percentile_cont(0.75) WITHIN GROUP (
 *            ORDER BY bp.credits_actual
 *          )::numeric) AS p75_credits
 *   FROM sys_jobs_pipeline bp
 *   WHERE bp.metadata->>'kind' = 'illustrated-book-lite'
 *     AND bp.status = 'COMPLETED'
 *     AND bp.created_at > NOW() - INTERVAL '30 days'
 *   GROUP BY 1;
 *
 *   Then back out BUNDLE from (avg - BASE) / (K_avg + N_avg).
 *
 * Property guarantee (see unit test): for all plausible (K, N) ∈ [1..8] × [1..12]
 * the realistic value must stay STRICTLY below the server worst-case — otherwise
 * the user sees a higher number than the actual hold on their balance, which is
 * the most embarrassing failure mode.
 */

/** Baseline LLM overhead (visual-extract Pass 1 + persona Pass 2 — both small). */
export const LITE_BASE_CREDITS = 500;

/** Per-asset bundle: 1 TTI image + the LLM prompt(s) that drive it. */
export const LITE_PER_ASSET_BUNDLE_CREDITS = 5_600;

/** Fallback character count when the real K can't be resolved (e.g. cnt_book_entities
 *  load still pending). Picked to match the 2026-05-24 calibration sample. */
export const LITE_FALLBACK_CHARACTER_COUNT = 3;

export interface IllustratedBookLiteEstimateInput {
  /** Real K from `cnt_book_entities`. Falls back to `LITE_FALLBACK_CHARACTER_COUNT`
   *  if undefined or 0 (book hasn't run any character extraction yet). */
  characterCount: number | undefined;
  /** Real N from `chapters.length` in the Export Studio context. */
  sectionCount: number;
}

/**
 * Realistic pre-click credit estimate for an Illustrated Book Lite run.
 *
 * Deterministic, no IO. Safe to call on every render (output is cheap).
 */
export function estimateIllustratedBookLiteRealisticCredits(
  input: IllustratedBookLiteEstimateInput,
): number {
  const k =
    input.characterCount && input.characterCount > 0
      ? input.characterCount
      : LITE_FALLBACK_CHARACTER_COUNT;
  const n = Math.max(0, input.sectionCount);

  return LITE_BASE_CREDITS + (k + n) * LITE_PER_ASSET_BUNDLE_CREDITS;
}
