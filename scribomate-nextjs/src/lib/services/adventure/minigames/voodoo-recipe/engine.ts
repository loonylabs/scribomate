/**
 * Voodoo Recipe — Engine
 *
 * Pure reducer. Caller supplies correctItemIds (from config) + distractor
 * ids (sandbox: mock; production: AdventureGameShell pulls reachable items
 * from skeleton). Engine shuffles + trims to candidateCount per difficulty.
 *
 * Outcomes (compared as sets, order doesn't matter):
 *   - All 3 selected match the correct set → success
 *   - 1-2 match → partial
 *   - 0 match → fail
 *   - Cancel before submit → outcome by current selection
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  VoodooRecipeAction,
  VoodooRecipeDifficultyParams,
  VoodooRecipeState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, VoodooRecipeDifficultyParams> = {
  easy:   { candidateCount: 5 },
  medium: { candidateCount: 7 },
  hard:   { candidateCount: 9 },
};

export function getDifficultyParams(difficulty: DareDifficulty): VoodooRecipeDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): VoodooRecipeState {
  return {
    phase: 'idle',
    candidateItemIds: [],
    correctItemIds: ['', '', ''],
    selectedItemIds: [],
    result: null,
  };
}

/**
 * Build candidates: union of correct + distractors, deduped, shuffled,
 * capped at candidateCount (correct always retained).
 */
function buildCandidates(
  correct: readonly string[],
  distractors: readonly string[],
  candidateCount: number,
  rng: () => number,
): string[] {
  // Distractors first (deduped vs correct + each other)
  const correctSet = new Set(correct);
  const distractorPool = Array.from(new Set(distractors)).filter((id) => !correctSet.has(id));

  // Shuffle distractor pool
  const shuffled = [...distractorPool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }

  // Take as many distractors as needed
  const needDistractors = Math.max(0, candidateCount - correct.length);
  const pickedDistractors = shuffled.slice(0, needDistractors);

  // Combine + shuffle final order
  const combined = [...correct, ...pickedDistractors];
  for (let i = combined.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [combined[i], combined[j]] = [combined[j]!, combined[i]!];
  }
  return combined;
}

function countMatches(selected: readonly string[], correct: readonly string[]): number {
  const correctSet = new Set(correct);
  let count = 0;
  for (const id of selected) {
    if (correctSet.has(id)) count++;
  }
  return count;
}

function resolveOutcome(matches: number): MiniGameResult {
  const metadata = { correctInputs: matches, totalInputs: 3 };
  if (matches === 3) return { outcome: 'success', metadata };
  if (matches >= 1) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: VoodooRecipeState, action: VoodooRecipeAction): VoodooRecipeState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const candidateItemIds = buildCandidates(
        action.correctItemIds,
        action.distractorItemIds,
        params.candidateCount,
        rng,
      );
      return {
        phase: 'choosing',
        candidateItemIds,
        correctItemIds: action.correctItemIds,
        selectedItemIds: [],
        result: null,
      };
    }

    case 'toggleItem': {
      if (state.phase !== 'choosing') return state;
      if (!state.candidateItemIds.includes(action.itemId)) return state;
      const alreadySelected = state.selectedItemIds.includes(action.itemId);
      if (alreadySelected) {
        return {
          ...state,
          selectedItemIds: state.selectedItemIds.filter((id) => id !== action.itemId),
        };
      }
      if (state.selectedItemIds.length >= 3) return state; // max 3
      return {
        ...state,
        selectedItemIds: [...state.selectedItemIds, action.itemId],
      };
    }

    case 'submit': {
      if (state.phase !== 'choosing') return state;
      if (state.selectedItemIds.length !== 3) return state;
      const matches = countMatches(state.selectedItemIds, state.correctItemIds);
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(matches),
      };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const matches = countMatches(state.selectedItemIds, state.correctItemIds);
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(matches),
      };
    }

    case 'reset':
      return createInitialState();

    default: {
      const _exhaustive: never = action;
      void _exhaustive;
      return state;
    }
  }
}
