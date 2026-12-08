/**
 * Adventure-Build Sizing — deterministic targets from naturalSize + age.
 *
 * The EXTRACT-LLM picks a `naturalSize` per hook (`compact` / `standard`);
 * this helper translates that classification into the concrete,
 * code-enforceable build targets every subsequent pass is bound to:
 *
 *   - beatCount         — number of beats in the skeleton
 *   - minLocations      — floor for build-map output
 *   - minChainHotspots  — floor for chain-tier Interactables in build-actions
 *   - minUseCombos      — floor for useCombinations adventure-wide
 *   - actionsPerBeat    — soft hint for build-beats prompt
 *
 * Calibration:
 *
 *   actionBudget × ~30s/action = wall-clock playtime
 *     compact  30 actions → ~15 min
 *     standard 60 actions → ~30 min
 *
 *   30s/action ≈ avg over the mix of LOOK / TAKE / DARE / location-hops
 *   incl. reading + decision time between clicks. NOT including TTS.
 *
 *   beatCount = round(budget / 12) clamped to BEAT_COUNT_RANGE[age]
 *   ⇒ leaves ~10-15 actions per mid-beat which is what the deep-trigger
 *     validator rule (≥2 state transitions) costs in practice.
 */
import {
  BEAT_COUNT_RANGE,
  type AdventureSize,
  type AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';

/**
 * Action-budget per naturalSize. Drives every downstream target.
 * Calibrated at 30s per action ⇒ wall-clock playtime.
 */
export const ACTION_BUDGET: Record<AdventureSize, number> = {
  compact: 30,   // ~15 min
  standard: 60,  // ~30 min
};

/**
 * Approximate human-facing playtime per naturalSize. Used by the UI to
 * render "Spielzeit: ~30 Min" under each hook pitch. Kept here so the
 * single source of truth for both build targets and UI copy is colocated.
 */
export const PLAYTIME_MIN: Record<AdventureSize, number> = {
  compact: 15,
  standard: 30,
};

export interface BuildTargets {
  /** Total player actions the skeleton should yield end-to-end. */
  actionBudget: number;
  /** Exact beat count the build-beats pass must hit. */
  beatCount: number;
  /** Floor for locations in build-map output. */
  minLocations: number;
  /** Floor for chain-tier Interactables adventure-wide in build-actions. */
  minChainHotspots: number;
  /** Floor for useCombinations entries adventure-wide. */
  minUseCombos: number;
  /** Soft hint: ~actions per mid-beat (HOOK/RESOLUTION stay 3-5). */
  actionsPerBeat: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Translate the LLM's naturalSize pick into the concrete build targets the
 * pipeline and validator enforce. Pure function — no I/O, no LLM.
 */
export function deriveTargets(
  naturalSize: AdventureSize,
  ageGroup: AdventureEligibleAgeGroup,
): BuildTargets {
  // Hard-fail on invalid inputs instead of letting NaN propagate. Without
  // these guards, callers passing `undefined` (e.g. via a hook that lost
  // its `naturalSize` field) produced targets with every numeric field
  // set to NaN, which then rendered as the literal string "NaN" in the
  // build prompts and silently caused under-built adventures.
  const actionBudget = ACTION_BUDGET[naturalSize];
  if (actionBudget === undefined) {
    throw new Error(
      `deriveTargets: invalid naturalSize=${JSON.stringify(naturalSize)} (expected 'compact' | 'standard')`,
    );
  }
  const range = BEAT_COUNT_RANGE[ageGroup];
  if (!range) {
    throw new Error(
      `deriveTargets: invalid ageGroup=${JSON.stringify(ageGroup)} (no BEAT_COUNT_RANGE entry)`,
    );
  }
  const beatCount = clamp(Math.round(actionBudget / 12), range.min, range.max);
  const minLocations = Math.ceil(beatCount * 1.3);
  // Raw target derived from action budget.
  const rawChainTarget = Math.ceil(actionBudget * 0.3);
  // Reconciliation: the per-location floor (ceil(target / minLocations))
  // multiplied by minLocations is the actual minimum a per-location plan
  // can deliver. When ceil rounding pushes that product above the raw
  // target (e.g. ceil(9/8)=2 ⇒ 2×8=16 vs. raw=9), use the higher value.
  // The build-interactables prompt does this same reconciliation locally
  // — keeping both in sync prevents prompt/validator drift.
  const minChainHotspots = Math.max(
    rawChainTarget,
    Math.ceil(rawChainTarget / minLocations) * minLocations,
  );
  return {
    actionBudget,
    beatCount,
    minLocations,
    minChainHotspots,
    minUseCombos: beatCount,
    actionsPerBeat: Math.round(actionBudget / beatCount),
  };
}
