/**
 * Insult Duel — Engine
 *
 * Pure reducer. UI handles per-exchange timer + dispatches timeoutExchange
 * on expiry. Engine advances through exchanges, tracks correct/wrong
 * selections, resolves outcome at the end.
 *
 * Outcomes:
 *   - All correct → success
 *   - >= ceil(n/2) correct → partial
 *   - Else → fail
 *   - Cancel before completion → outcome by current correctCount /
 *     (already-played-exchanges + 1 to penalise quitting)
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  InsultDuelAction,
  InsultDuelDifficultyParams,
  InsultDuelExchange,
  InsultDuelState,
} from './types';
import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, InsultDuelDifficultyParams> = {
  easy:   { expectedExchanges: 3, timePerExchangeMs: 10_000 },
  medium: { expectedExchanges: 5, timePerExchangeMs: 7_000 },
  hard:   { expectedExchanges: 7, timePerExchangeMs: 5_000 },
};

export function getDifficultyParams(difficulty: DareDifficulty): InsultDuelDifficultyParams {
  return PARAMS[difficulty];
}

/**
 * Shuffle 4 options (correct + 3 distractors), tracking which shuffled
 * index is correct (originally at slot 0).
 */
function shuffleExchange(
  exchange: InsultDuelExchange,
  rng: () => number,
): {
  options: [LocaleString, LocaleString, LocaleString, LocaleString];
  correctIndex: 0 | 1 | 2 | 3;
} {
  const arr: LocaleString[] = [exchange.correctCounter, ...exchange.distractors];
  let correctIdx = 0;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    if (i === correctIdx) correctIdx = j;
    else if (j === correctIdx) correctIdx = i;
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return {
    options: [arr[0]!, arr[1]!, arr[2]!, arr[3]!],
    correctIndex: correctIdx as 0 | 1 | 2 | 3,
  };
}

export function createInitialState(): InsultDuelState {
  return {
    phase: 'idle',
    exchanges: [],
    shuffledOptions: [],
    correctIndices: [],
    currentIndex: 0,
    selections: [],
    correctCount: 0,
    result: null,
  };
}

function resolveOutcome(correctCount: number, total: number): MiniGameResult {
  const metadata = { correctInputs: correctCount, totalInputs: total };
  if (correctCount === total && total > 0) {
    return { outcome: 'success', metadata };
  }
  if (total > 0 && correctCount >= Math.ceil(total / 2)) {
    return { outcome: 'partial', metadata };
  }
  return { outcome: 'fail', metadata };
}

export function reduce(state: InsultDuelState, action: InsultDuelAction): InsultDuelState {
  switch (action.type) {
    case 'start': {
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const shuffledOptions: [LocaleString, LocaleString, LocaleString, LocaleString][] = [];
      const correctIndices: (0 | 1 | 2 | 3)[] = [];
      for (const ex of action.config.exchanges) {
        const { options, correctIndex } = shuffleExchange(ex, rng);
        shuffledOptions.push(options);
        correctIndices.push(correctIndex);
      }
      return {
        phase: 'exchange',
        exchanges: action.config.exchanges,
        shuffledOptions,
        correctIndices,
        currentIndex: 0,
        selections: [],
        correctCount: 0,
        result: null,
      };
    }

    case 'selectOption': {
      if (state.phase !== 'exchange') return state;
      const isCorrect = action.index === state.correctIndices[state.currentIndex];
      const selections = [...state.selections, action.index];
      const correctCount = state.correctCount + (isCorrect ? 1 : 0);
      const nextIndex = state.currentIndex + 1;

      if (nextIndex >= state.exchanges.length) {
        return {
          ...state,
          phase: 'done',
          selections,
          correctCount,
          currentIndex: nextIndex,
          result: resolveOutcome(correctCount, state.exchanges.length),
        };
      }

      return {
        ...state,
        selections,
        correctCount,
        currentIndex: nextIndex,
      };
    }

    case 'timeoutExchange': {
      if (state.phase !== 'exchange') return state;
      const selections = [...state.selections, -1];
      const nextIndex = state.currentIndex + 1;

      if (nextIndex >= state.exchanges.length) {
        return {
          ...state,
          phase: 'done',
          selections,
          currentIndex: nextIndex,
          result: resolveOutcome(state.correctCount, state.exchanges.length),
        };
      }

      return {
        ...state,
        selections,
        currentIndex: nextIndex,
      };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      return {
        ...state,
        phase: 'done',
        // Score against total expected exchanges (not partial) so quitting
        // doesn't artificially boost outcomes.
        result: resolveOutcome(state.correctCount, state.exchanges.length || 1),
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
