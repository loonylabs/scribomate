/**
 * Reigns Decision — Engine
 *
 * Each round: player picks side; engine shows canned outcome text then
 * advances. Outcome at end:
 *   all correct → success / ≥half → partial / else → fail
 */

import type {
  ReignsDecisionAction,
  ReignsDecisionDifficultyParams,
  ReignsDecisionState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, ReignsDecisionDifficultyParams> = {
  easy:   { expectedCount: 3 },
  medium: { expectedCount: 4 },
  hard:   { expectedCount: 5 },
};

export function getDifficultyParams(difficulty: DareDifficulty): ReignsDecisionDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): ReignsDecisionState {
  return {
    phase: 'idle',
    decisions: [],
    currentIndex: 0,
    choices: [],
    correctCount: 0,
    result: null,
  };
}

function resolveOutcome(state: ReignsDecisionState): MiniGameResult {
  const total = state.decisions.length;
  const metadata = { correctInputs: state.correctCount, totalInputs: total };
  if (state.correctCount === total && total > 0) return { outcome: 'success', metadata };
  if (total > 0 && state.correctCount >= Math.ceil(total / 2)) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: ReignsDecisionState, action: ReignsDecisionAction): ReignsDecisionState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'deciding',
        decisions: action.config.decisions,
        currentIndex: 0,
        choices: action.config.decisions.map(() => null),
        correctCount: 0,
        result: null,
      };
    case 'choose': {
      if (state.phase !== 'deciding') return state;
      const cur = state.decisions[state.currentIndex];
      if (!cur) return state;
      const correct = action.side === cur.correctSide;
      const choices = [...state.choices];
      choices[state.currentIndex] = { side: action.side, correct };
      return {
        ...state,
        phase: 'showOutcome',
        choices,
        correctCount: state.correctCount + (correct ? 1 : 0),
      };
    }
    case 'advance': {
      if (state.phase !== 'showOutcome') return state;
      const nextIdx = state.currentIndex + 1;
      if (nextIdx >= state.decisions.length) {
        const final = { ...state, currentIndex: nextIdx, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final) };
      }
      return { ...state, currentIndex: nextIdx, phase: 'deciding' };
    }
    case 'cancel': {
      if (state.phase === 'done') return state;
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final) };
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
