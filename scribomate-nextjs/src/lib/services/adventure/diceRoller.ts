/**
 * Adventure Dice Roller
 *
 * Server-side W6 with 3 stages (1-2 fail / 3-4 partial / 5-6 success).
 * The LLM is NEVER allowed to roll — it can only request a roll via
 * `requestRoll: { difficulty }`, and the engine consults this module.
 *
 * Difficulty modifies the threshold band: easy shifts toward success,
 * hard shifts toward fail. Underlying randomness is `Math.random()` by
 * default, but accepts a seeded RNG for deterministic tests.
 */

import type { DareDifficulty } from '@/shared/types/adventure.types';

export type RollLevel = 'fail' | 'partial' | 'success';

export interface DiceRoll {
  /** Raw d6 value 1-6. */
  raw: number;
  /** Adjusted level after applying difficulty. */
  level: RollLevel;
  difficulty: DareDifficulty;
}

export type Rng = () => number;

/** Default RNG — Math.random. Replace in tests for determinism. */
export const defaultRng: Rng = () => Math.random();

/**
 * Roll a W6 with difficulty-adjusted level thresholds.
 *
 * Bands (post-adjustment):
 *   easy:    1   = fail | 2-3 = partial | 4-6 = success   (weights: 1/2/3 → success-leaning)
 *   medium:  1-2 = fail | 3-4 = partial | 5-6 = success   (default 2/2/2 split)
 *   hard:    1-3 = fail | 4-5 = partial | 6   = success   (weights: 3/2/1 → fail-leaning)
 *
 * Underlying raw value is always 1-6 from a fair d6 — the adjustment
 * is purely the band assignment, so the *display* always shows a real
 * dice number even on an easy roll.
 */
export function roll(difficulty: DareDifficulty, rng: Rng = defaultRng): DiceRoll {
  const raw = Math.floor(rng() * 6) + 1;
  const clamped = Math.max(1, Math.min(6, raw));
  return {
    raw: clamped,
    level: levelFor(clamped, difficulty),
    difficulty,
  };
}

export function levelFor(raw: number, difficulty: DareDifficulty): RollLevel {
  switch (difficulty) {
    case 'easy':
      if (raw === 1) return 'fail';
      if (raw <= 3) return 'partial';
      return 'success';
    case 'hard':
      if (raw <= 3) return 'fail';
      if (raw <= 5) return 'partial';
      return 'success';
    case 'medium':
    default:
      if (raw <= 2) return 'fail';
      if (raw <= 4) return 'partial';
      return 'success';
  }
}

/**
 * Seedable RNG (Mulberry32) for deterministic tests.
 * Not cryptographically secure — production uses defaultRng.
 */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
