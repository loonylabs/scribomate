/**
 * Valve Pressure — Engine
 *
 * Math puzzle. Reach target by pressing +/- ops, with click limit.
 *
 * Outcome:
 *   - pressure == target (within ±1) on submit, used ≤ minClicks (target/maxAbs) → success
 *   - pressure == target (within ±1) but used more clicks → partial
 *   - else → fail
 *   - overheated (overshoot > threshold) → fail immediately
 */

import type {
  ValvePressureAction,
  ValvePressureConfig,
  ValvePressureDifficultyParams,
  ValvePressureState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, ValvePressureDifficultyParams> = {
  easy:   { maxClicks: 5, target: 50, ops: [20, -10, 5],  overheatThreshold: 5 },
  medium: { maxClicks: 7, target: 65, ops: [15, -7, 4],   overheatThreshold: 3 },
  hard:   { maxClicks: 9, target: 73, ops: [17, -11, 3],  overheatThreshold: 2 },
};

export function getDifficultyParams(difficulty: DareDifficulty): ValvePressureDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): ValvePressureState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    pressure: 0,
    clicksUsed: 0,
    result: null,
  };
}

function resolveOutcome(state: ValvePressureState, params: ValvePressureDifficultyParams): MiniGameResult {
  const diff = Math.abs(state.pressure - params.target);
  const metadata = { triesUsed: state.clicksUsed };
  if (state.pressure - params.target > params.overheatThreshold) {
    return { outcome: 'fail', metadata };
  }
  if (diff <= 1) {
    // Optimal: at most ceil(target / max-op) clicks
    const maxOp = Math.max(...params.ops.map(Math.abs));
    const optimal = Math.ceil(params.target / maxOp);
    if (state.clicksUsed <= optimal + 1) {
      return { outcome: 'success', metadata };
    }
    return { outcome: 'partial', metadata };
  }
  return { outcome: 'fail', metadata };
}

export function reduce(state: ValvePressureState, action: ValvePressureAction): ValvePressureState {
  switch (action.type) {
    case 'start': {
      return {
        phase: 'playing',
        difficulty: action.config.difficulty,
        pressure: 0,
        clicksUsed: 0,
        result: null,
      };
    }

    case 'press': {
      if (state.phase !== 'playing') return state;
      const params = getDifficultyParams(state.difficulty);
      const delta = params.ops[action.opIndex];
      const next = state.pressure + delta;
      const clicksUsed = state.clicksUsed + 1;

      // overheat short-circuit
      if (next - params.target > params.overheatThreshold) {
        const finalState = { ...state, pressure: next, clicksUsed, phase: 'done' as const };
        return { ...finalState, result: resolveOutcome(finalState, params) };
      }

      // clicks exhausted
      if (clicksUsed >= params.maxClicks) {
        const finalState = { ...state, pressure: next, clicksUsed, phase: 'done' as const };
        return { ...finalState, result: resolveOutcome(finalState, params) };
      }

      return { ...state, pressure: next, clicksUsed };
    }

    case 'submit': {
      if (state.phase !== 'playing') return state;
      const params = getDifficultyParams(state.difficulty);
      const finalState = { ...state, phase: 'done' as const };
      return { ...finalState, result: resolveOutcome(finalState, params) };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const params = getDifficultyParams(state.difficulty);
      const finalState = { ...state, phase: 'done' as const };
      return { ...finalState, result: resolveOutcome(finalState, params) };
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
