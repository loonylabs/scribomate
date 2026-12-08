/**
 * Deduction — Engine
 *
 * 3-option choice game. The "correct" option is the player's actual
 * KnowledgeFact text (resolved by the caller from skeleton). The other 2
 * are pre-generated distractor texts from the build-LLM.
 *
 * Engine shuffles the 3 candidate texts (seeded for sandbox determinism),
 * remembers which index is correct, then waits for selectOption / timeout
 * / cancel.
 *
 * Outcomes:
 *   - Correct selection → success
 *   - Wrong selection → fail
 *   - Timeout / cancel without selection → fail
 *   (No "partial" outcome — deduction is binary; either you spotted the
 *   real fact or you didn't.)
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  DeductionAction,
  DeductionDifficultyParams,
  DeductionState,
} from './types';
import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, DeductionDifficultyParams> = {
  easy:   { timeLimitMs: null },     // no time pressure
  medium: { timeLimitMs: 30_000 },
  hard:   { timeLimitMs: 15_000 },
};

export function getDifficultyParams(difficulty: DareDifficulty): DeductionDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): DeductionState {
  return {
    phase: 'idle',
    options: [{ de: '' }, { de: '' }, { de: '' }],
    correctIndex: 0,
    selectedIndex: null,
    result: null,
  };
}

/**
 * Fisher-Yates shuffle of 3 items, returning the new array + the index
 * the original first element ended up at.
 */
function shuffleWithCorrectIndex(
  correct: LocaleString,
  distractors: [LocaleString, LocaleString],
  rng: () => number,
): { options: [LocaleString, LocaleString, LocaleString]; correctIndex: 0 | 1 | 2 } {
  const arr: LocaleString[] = [correct, distractors[0], distractors[1]];
  // Track origin index of correct (index 0) through the shuffle
  let correctIdx = 0;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    if (i === correctIdx) correctIdx = j;
    else if (j === correctIdx) correctIdx = i;
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return {
    options: [arr[0]!, arr[1]!, arr[2]!],
    correctIndex: correctIdx as 0 | 1 | 2,
  };
}

function makeResult(outcome: 'success' | 'fail'): MiniGameResult {
  return {
    outcome,
    metadata: outcome === 'success' ? { correctInputs: 1, totalInputs: 1 } : { correctInputs: 0, totalInputs: 1 },
  };
}

export function reduce(state: DeductionState, action: DeductionAction): DeductionState {
  switch (action.type) {
    case 'start': {
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const { options, correctIndex } = shuffleWithCorrectIndex(
        action.correctFactText,
        action.distractorTexts,
        rng,
      );
      return {
        phase: 'choosing',
        options,
        correctIndex,
        selectedIndex: null,
        result: null,
      };
    }

    case 'selectOption': {
      if (state.phase !== 'choosing') return state;
      const correct = action.index === state.correctIndex;
      return {
        ...state,
        phase: 'done',
        selectedIndex: action.index,
        result: makeResult(correct ? 'success' : 'fail'),
      };
    }

    case 'timeout': {
      if (state.phase !== 'choosing') return state;
      return {
        ...state,
        phase: 'done',
        result: makeResult('fail'),
      };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      return {
        ...state,
        phase: 'done',
        result: makeResult('fail'),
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
