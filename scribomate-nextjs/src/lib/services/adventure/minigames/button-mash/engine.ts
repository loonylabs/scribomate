/**
 * Button Mash — Engine
 *
 * Pure reducer. UI computes "is power-meter in sweet-spot at release"
 * and dispatches releaseAttempt with the result.
 *
 * Outcomes:
 *   - All rounds hit → success
 *   - >= ceil(rounds/2) hits → partial (but ONLY if total rounds > 1;
 *     for rounds=1 there is no partial — binary success/fail)
 *   - Else → fail
 *   - Cancel before completion → fail
 */

import type {
  ButtonMashAction,
  ButtonMashDifficultyParams,
  ButtonMashState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, ButtonMashDifficultyParams> = {
  easy:   { rounds: 1, zoneHalfWidth: 0.20, fillDurationMs: 1800 },
  medium: { rounds: 2, zoneHalfWidth: 0.15, fillDurationMs: 1500 },
  hard:   { rounds: 3, zoneHalfWidth: 0.10, fillDurationMs: 1200 },
};

export function getDifficultyParams(difficulty: DareDifficulty): ButtonMashDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): ButtonMashState {
  return {
    phase: 'idle',
    totalRounds: 0,
    currentRound: 0,
    successesInRound: [],
    result: null,
  };
}

function resolveOutcome(hits: number, totalRounds: number): MiniGameResult {
  const metadata = { correctInputs: hits, totalInputs: totalRounds };
  if (hits === totalRounds) {
    return { outcome: 'success', metadata };
  }
  // For rounds=1 there is no middle ground — fail.
  if (totalRounds === 1) {
    return { outcome: 'fail', metadata };
  }
  const halfThreshold = Math.ceil(totalRounds / 2);
  if (hits >= halfThreshold) {
    return { outcome: 'partial', metadata };
  }
  return { outcome: 'fail', metadata };
}

export function reduce(state: ButtonMashState, action: ButtonMashAction): ButtonMashState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      return {
        phase: 'round',
        totalRounds: params.rounds,
        currentRound: 0,
        successesInRound: [],
        result: null,
      };
    }

    case 'releaseAttempt': {
      if (state.phase !== 'round') return state;
      const successesInRound = [...state.successesInRound, action.isInZone];
      const currentRound = state.currentRound + 1;

      if (currentRound >= state.totalRounds) {
        // Game over
        const hits = successesInRound.filter(Boolean).length;
        return {
          ...state,
          phase: 'done',
          currentRound,
          successesInRound,
          result: resolveOutcome(hits, state.totalRounds),
        };
      }

      return {
        ...state,
        currentRound,
        successesInRound,
      };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const hits = state.successesInRound.filter(Boolean).length;
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(hits, state.totalRounds || 1),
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
