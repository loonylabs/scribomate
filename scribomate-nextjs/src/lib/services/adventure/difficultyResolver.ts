/**
 * Code-side resolver for DARE / mini-game difficulty.
 *
 * Difficulty used to be LLM-emitted, gated only by age-guidance prose. Output
 * drifted (e.g. `hard` DAREs in 7-8 books). Since difficulty has zero narrative
 * payoff — it is purely a d6-threshold-selector in `diceRoller.levelFor()` plus
 * a content-count tier — it is fully derivable from
 * `(targetAgeGroup, bookType, positionInSequence)`.
 *
 * The build-pipeline now:
 *   1. asks the LLM only for content (no difficulty echo),
 *   2. tells the LLM the per-slot content-count target (via this module),
 *   3. injects the resolved difficulty after the LLM pass in
 *      `buildActionsHelpers.apply*Difficulty`.
 *
 * Curve (intentionally small):
 *   - 7-8, 9-11                                  → easy across the board
 *   - 12-13 OR bookType=young_adult              → first half easy, second half medium
 *   - bookType=novel                             → first half medium, second half hard
 *
 * "First half" cutoff = `position < Math.ceil(total / 2)`. Tilt favours the
 * lower tier when total is odd (e.g. total=3 ⇒ 2 early + 1 late) — matches
 * the product decision "first beats easy, later ones medium", where "first"
 * is plural.
 */

import type {
  AdventureEligibleAgeGroup,
  DareDifficulty,
} from '@/shared/types/adventure.types';
import type { MiniGameKind } from '@/shared/types/adventure.minigames.types';
import { BookType } from '@/shared/config/book-types.config';

export interface ResolveDifficultyArgs {
  ageGroup: AdventureEligibleAgeGroup;
  bookType: BookType;
  /** Zero-based index in the sequence (beat in beats[], DARE in dares[]). */
  position: number;
  /** Total length of the sequence. Must be ≥ 1. */
  total: number;
}

/**
 * Single-slot resolver. Returns 'easy' | 'medium' | 'hard' based on the
 * code-determined curve. Pure function, deterministic.
 */
export function resolveDifficulty(args: ResolveDifficultyArgs): DareDifficulty {
  const { ageGroup, bookType, position, total } = args;
  const isEarly = position < Math.ceil(Math.max(total, 1) / 2);

  if (bookType === BookType.Novel) {
    return isEarly ? 'medium' : 'hard';
  }

  if (ageGroup === '12-13' || bookType === BookType.YoungAdult) {
    return isEarly ? 'easy' : 'medium';
  }

  // ageGroup '7-8' or '9-11' (ChildrensBook with young targetAgeGroup)
  return 'easy';
}

/**
 * Convenience: resolve difficulty for every position in a sequence of length
 * `total`. Used by helpers that walk beats[] / dares[] / playerSelf.dares[].
 */
export function resolveDifficultySequence(
  ageGroup: AdventureEligibleAgeGroup,
  bookType: BookType,
  total: number,
): DareDifficulty[] {
  return Array.from({ length: total }, (_, position) =>
    resolveDifficulty({ ageGroup, bookType, position, total }),
  );
}

// ============================================================================
// Mini-game content-count lookup
// ============================================================================

/**
 * Per-difficulty target sizes for the LLM-content mini-games whose array
 * length is tied to difficulty. Numbers must match the Zod-schema bounds in
 * `adventure.minigames.schemas.ts` AND the guidance text the LLM sees.
 *
 * Games not listed here either have fixed sizes (e.g. deduction has tuple-2
 * distractors) or use a difficulty-independent range the LLM picks within.
 */
export const MINIGAME_CONTENT_COUNTS: Readonly<
  Partial<
    Record<
      MiniGameKind,
      Readonly<Partial<Record<string, Record<DareDifficulty, number>>>>
    >
  >
> = {
  'insult-duel': { exchanges: { easy: 3, medium: 5, hard: 7 } },
  'spell-duel': { exchanges: { easy: 3, medium: 5, hard: 7 } },
  'swipe-judgement': { statements: { easy: 6, medium: 8, hard: 10 } },
  'sequence-puzzle': { steps: { easy: 4, medium: 5, hard: 6 } },
  'reigns-decision': { decisions: { easy: 3, medium: 4, hard: 5 } },
  'stress-meter': { liarIndices: { easy: 2, medium: 3, hard: 4 } },
};

/**
 * Lookup helper for prompt builders. Returns the concrete counts for a given
 * (kind, difficulty) — e.g. `{ exchanges: 5 }`. Empty object for games without
 * difficulty-scaled content (Class A/B and fixed-size Class C).
 */
export function getMiniGameContentCount(
  kind: MiniGameKind,
  difficulty: DareDifficulty,
): Record<string, number> {
  const perField = MINIGAME_CONTENT_COUNTS[kind];
  if (!perField) return {};
  const out: Record<string, number> = {};
  for (const [field, perDifficulty] of Object.entries(perField)) {
    if (perDifficulty) out[field] = perDifficulty[difficulty];
  }
  return out;
}

/**
 * Formats the per-kind count table for a single slot as a flat string the LLM
 * can consume directly. Example for difficulty=easy:
 *   "insult-duel→3 exchanges · sequence-puzzle→4 steps · reigns-decision→3 decisions · ..."
 *
 * Used in build-dares / build-self prompts after the slot-tier annotation.
 * `availableKinds` is the pre-filtered pool the LLM may pick from — we list
 * only those.
 */
export function formatMiniGameCountHints(
  availableKinds: ReadonlyArray<MiniGameKind>,
  difficulty: DareDifficulty,
): string {
  const parts: string[] = [];
  for (const kind of availableKinds) {
    const counts = getMiniGameContentCount(kind, difficulty);
    const fields = Object.entries(counts);
    if (fields.length === 0) continue;
    const fieldText = fields.map(([f, n]) => `${n} ${f}`).join(' + ');
    parts.push(`${kind}→${fieldText}`);
  }
  return parts.join(' · ');
}
