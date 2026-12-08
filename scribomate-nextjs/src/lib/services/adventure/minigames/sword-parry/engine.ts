/**
 * Sword Parry — Engine
 *
 * Pure reducer. UI dispatches `windUpEnd` after the telegraph timer,
 * then either `swipe` (player swiped) or `timeout` (no swipe in window).
 * A swipe in the OPPOSITE direction to the incoming swing = parry.
 *
 * Outcomes:
 *   - All parried → success
 *   - ≥ half parried → partial
 *   - else → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  Direction,
  SwordParryAction,
  SwordParryConfig,
  SwordParryDifficultyParams,
  SwordParryState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, SwordParryDifficultyParams> = {
  easy:   { swingCount: 3, windUpMs: 1200, reactionMs: 1000 },
  medium: { swingCount: 4, windUpMs: 900,  reactionMs: 800 },
  hard:   { swingCount: 5, windUpMs: 600,  reactionMs: 600 },
};

const DIRECTIONS: Direction[] = ['up', 'down', 'left', 'right'];

const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export function getDifficultyParams(difficulty: DareDifficulty): SwordParryDifficultyParams {
  return PARAMS[difficulty];
}

export function generateSwings(count: number, rng: Rng): Direction[] {
  const arr: Direction[] = [];
  for (let i = 0; i < count; i++) {
    arr.push(DIRECTIONS[Math.floor(rng() * DIRECTIONS.length)]!);
  }
  return arr;
}

export function isCorrectParry(swing: Direction, swipe: Direction): boolean {
  return OPPOSITE[swing] === swipe;
}

export function createInitialState(): SwordParryState {
  return {
    phase: 'idle',
    swings: [],
    currentIndex: -1,
    results: [],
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

function recordDecision(
  state: SwordParryState,
  parried: boolean,
): SwordParryState {
  if (state.phase !== 'window') return state;
  const idx = state.currentIndex;
  if (idx < 0 || idx >= state.swings.length) return state;
  const results = [...state.results];
  results[idx] = parried ? 'parried' : 'missed';
  const correctCount = state.correctCount + (parried ? 1 : 0);
  const next = idx + 1;
  if (next >= state.swings.length) {
    return {
      ...state,
      phase: 'done',
      results,
      correctCount,
      result: resolveOutcome(correctCount, state.swings.length),
    };
  }
  return {
    ...state,
    phase: 'wind-up',
    currentIndex: next,
    results,
    correctCount,
  };
}

export function reduce(state: SwordParryState, action: SwordParryAction): SwordParryState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const swings = generateSwings(params.swingCount, rng);
      return {
        phase: 'wind-up',
        swings,
        currentIndex: 0,
        results: swings.map(() => 'pending' as const),
        correctCount: 0,
        result: null,
      };
    }

    case 'windUpEnd': {
      if (state.phase !== 'wind-up') return state;
      return { ...state, phase: 'window' };
    }

    case 'swipe': {
      if (state.phase !== 'window') return state;
      const swing = state.swings[state.currentIndex];
      if (!swing) return state;
      return recordDecision(state, isCorrectParry(swing, action.direction));
    }

    case 'timeout':
      return recordDecision(state, false);

    case 'cancel': {
      if (state.phase === 'done') return state;
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(state.correctCount, state.swings.length || 1),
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
