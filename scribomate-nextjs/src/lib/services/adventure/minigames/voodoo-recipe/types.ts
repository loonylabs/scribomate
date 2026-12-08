/**
 * Voodoo Recipe — Engine Types
 *
 * Class C item-combination game. Cryptic recipe description; player
 * selects 3 items from a candidate set (which contains the 3 correct
 * items + distractor items pulled from skeleton). Picking the right
 * triple = success.
 *
 * Item NAMES are resolved by the caller (sandbox or AdventureGameShell)
 * via MiniGameContext.resolveItemName — engine only deals with IDs.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type VoodooRecipePhase = 'idle' | 'choosing' | 'done';

export interface VoodooRecipeConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface VoodooRecipeDifficultyParams {
  /** Total candidate items shown to the player (correct + distractors). */
  candidateCount: number;
}

export interface VoodooRecipeState {
  phase: VoodooRecipePhase;
  /** All candidate item-ids in display order (correct + distractors, shuffled). */
  candidateItemIds: string[];
  /** Exactly 3 correct item-ids. */
  correctItemIds: [string, string, string];
  /** Player's current selection (max 3). */
  selectedItemIds: string[];
  result: MiniGameResult | null;
}

export type VoodooRecipeAction =
  | {
      type: 'start';
      config: VoodooRecipeConfig;
      correctItemIds: [string, string, string];
      /** Distractor item-ids from skeleton (caller pre-selects from reachable items). */
      distractorItemIds: string[];
    }
  | { type: 'toggleItem'; itemId: string }
  | { type: 'submit' }
  | { type: 'cancel' }
  | { type: 'reset' };
