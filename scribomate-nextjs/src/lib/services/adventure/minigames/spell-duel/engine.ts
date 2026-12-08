/**
 * Spell Duel — Engine
 *
 * Pure reducer (analog to insult-duel). Shuffles 4 options per exchange,
 * advances on selection or timeout. Outcome thresholds match insult-duel.
 */

import { seededRng } from '@/lib/services/adventure/diceRoller';
import type {
  SpellDuelAction,
  SpellDuelDifficultyParams,
  SpellDuelExchange,
  SpellDuelState,
} from './types';
import type { DareDifficulty, LocaleString, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, SpellDuelDifficultyParams> = {
  easy:   { expectedExchanges: 3, timePerExchangeMs: 2500 },
  medium: { expectedExchanges: 5, timePerExchangeMs: 2000 },
  hard:   { expectedExchanges: 7, timePerExchangeMs: 1500 },
};

export function getDifficultyParams(difficulty: DareDifficulty): SpellDuelDifficultyParams {
  return PARAMS[difficulty];
}

function shuffleExchange(
  exchange: SpellDuelExchange,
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

export function createInitialState(): SpellDuelState {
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
  if (correctCount === total && total > 0) return { outcome: 'success', metadata };
  if (total > 0 && correctCount >= Math.ceil(total / 2)) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: SpellDuelState, action: SpellDuelAction): SpellDuelState {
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
      return { ...state, selections, correctCount, currentIndex: nextIndex };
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
      return { ...state, selections, currentIndex: nextIndex };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      return {
        ...state,
        phase: 'done',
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
