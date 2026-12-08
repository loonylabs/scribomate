/**
 * Circuit Switches — Engine
 *
 * Code-generated target pattern. Player toggles switches; submit checks
 * match.
 *
 * Outcome:
 *   - exact match on 1st attempt → success
 *   - exact match on 2nd attempt → partial
 *   - attempts exhausted without match → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  CircuitSwitchesAction,
  CircuitSwitchesConfig,
  CircuitSwitchesDifficultyParams,
  CircuitSwitchesState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, CircuitSwitchesDifficultyParams> = {
  easy:   { switchCount: 5, attempts: 3 },
  medium: { switchCount: 6, attempts: 2 },
  hard:   { switchCount: 7, attempts: 1 },
};

export function getDifficultyParams(difficulty: DareDifficulty): CircuitSwitchesDifficultyParams {
  return PARAMS[difficulty];
}

export function generateTarget(count: number, rng: Rng): boolean[] {
  const arr: boolean[] = [];
  for (let i = 0; i < count; i++) arr.push(rng() > 0.5);
  // Ensure not all-zero or all-one (boring)
  if (arr.every((b) => b === arr[0])) arr[0] = !arr[0]!;
  return arr;
}

export function createInitialState(): CircuitSwitchesState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    target: [],
    switches: [],
    attemptsUsed: 0,
    result: null,
  };
}

function patternsMatch(a: boolean[], b: boolean[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function resolveOutcome(state: CircuitSwitchesState, params: CircuitSwitchesDifficultyParams, matched: boolean): MiniGameResult {
  const metadata = { triesUsed: state.attemptsUsed };
  if (matched && state.attemptsUsed === 1) return { outcome: 'success', metadata };
  if (matched) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: CircuitSwitchesState, action: CircuitSwitchesAction): CircuitSwitchesState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const target = generateTarget(params.switchCount, rng);
      return {
        phase: 'playing',
        difficulty: action.config.difficulty,
        target,
        switches: new Array(params.switchCount).fill(false),
        attemptsUsed: 0,
        result: null,
      };
    }

    case 'toggle': {
      if (state.phase !== 'playing') return state;
      if (action.index < 0 || action.index >= state.switches.length) return state;
      const switches = [...state.switches];
      switches[action.index] = !switches[action.index];
      return { ...state, switches };
    }

    case 'submit': {
      if (state.phase !== 'playing') return state;
      const params = getDifficultyParams(state.difficulty);
      const attemptsUsed = state.attemptsUsed + 1;
      const matched = patternsMatch(state.switches, state.target);
      if (matched || attemptsUsed >= params.attempts) {
        const final = { ...state, attemptsUsed, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final, params, matched) };
      }
      return { ...state, attemptsUsed };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const params = getDifficultyParams(state.difficulty);
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final, params, false) };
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
