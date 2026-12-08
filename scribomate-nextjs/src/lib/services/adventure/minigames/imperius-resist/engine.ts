/**
 * Imperius Resist — Engine
 *
 * Pure reducer. UI dispatches `showNext` to advance to the next signal,
 * then either `tap` (player decided to press) or `timeout` (window
 * elapsed without press). Engine scores per signal:
 *   - normal + tap  → correct
 *   - normal + skip → wrong
 *   - trap + tap    → wrong (the trap worked)
 *   - trap + skip   → correct (resisted)
 *
 * Outcomes:
 *   - All correct → success
 *   - ≥ 75% correct → partial
 *   - else → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  ImperiusResistAction,
  ImperiusResistConfig,
  ImperiusResistDifficultyParams,
  ImperiusResistState,
  SignalKind,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, ImperiusResistDifficultyParams> = {
  easy:   { signalCount: 6,  trapCount: 2, windowMs: 1500 },
  medium: { signalCount: 8,  trapCount: 3, windowMs: 1200 },
  hard:   { signalCount: 10, trapCount: 4, windowMs: 1000 },
};

export function getDifficultyParams(difficulty: DareDifficulty): ImperiusResistDifficultyParams {
  return PARAMS[difficulty];
}

/** Generate a signal sequence with the configured trap count, shuffled. */
export function generateSignals(
  signalCount: number,
  trapCount: number,
  rng: Rng,
): SignalKind[] {
  const arr: SignalKind[] = [];
  for (let i = 0; i < signalCount; i++) {
    arr.push(i < trapCount ? 'trap' : 'normal');
  }
  // Fisher-Yates shuffle
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function createInitialState(): ImperiusResistState {
  return {
    phase: 'idle',
    signals: [],
    currentIndex: -1,
    results: [],
    correctCount: 0,
    result: null,
  };
}

function resolveOutcome(correctCount: number, total: number): MiniGameResult {
  const metadata = { correctInputs: correctCount, totalInputs: total };
  if (correctCount === total && total > 0) return { outcome: 'success', metadata };
  if (total > 0 && correctCount / total >= 0.75) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

function recordDecision(
  state: ImperiusResistState,
  tapped: boolean,
): ImperiusResistState {
  if (state.phase !== 'awaiting') return state;
  const idx = state.currentIndex;
  if (idx < 0 || idx >= state.signals.length) return state;

  const signal = state.signals[idx]!;
  const isCorrect = signal === 'normal' ? tapped : !tapped;
  const results = [...state.results];
  results[idx] = isCorrect ? 'correct' : 'wrong';
  const correctCount = state.correctCount + (isCorrect ? 1 : 0);

  const isLast = idx + 1 >= state.signals.length;
  if (isLast) {
    return {
      ...state,
      phase: 'done',
      results,
      correctCount,
      result: resolveOutcome(correctCount, state.signals.length),
    };
  }
  return {
    ...state,
    phase: 'showing',
    results,
    correctCount,
  };
}

export function reduce(
  state: ImperiusResistState,
  action: ImperiusResistAction,
): ImperiusResistState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const signals = generateSignals(params.signalCount, params.trapCount, rng);
      return {
        phase: 'showing',
        signals,
        currentIndex: -1,
        results: signals.map(() => 'pending' as const),
        correctCount: 0,
        result: null,
      };
    }

    case 'showNext': {
      if (state.phase !== 'showing') return state;
      const next = state.currentIndex + 1;
      if (next >= state.signals.length) return state;
      return { ...state, phase: 'awaiting', currentIndex: next };
    }

    case 'tap':
      return recordDecision(state, true);

    case 'timeout':
      return recordDecision(state, false);

    case 'cancel': {
      if (state.phase === 'done') return state;
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(state.correctCount, state.signals.length || 1),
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
