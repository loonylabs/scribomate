/**
 * Lockbox Dial — Engine
 *
 * Pure reducer. UI dispatches `releaseAt` with the dial value the player
 * locked in. In-zone release → stage cleared, advance. Wrong-position
 * release is silently ignored — the player can keep dialing until the
 * per-stage timer expires (which fires `timeout` from the UI). Timeout
 * counts the stage as failed and advances to the next target.
 *
 * Outcome:
 *   - All stages cleared              → success
 *   - ≥ 1 stage cleared by end-of-run → partial
 *   - 0 stages cleared                → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  LockboxDialAction,
  LockboxDialDifficultyParams,
  LockboxDialState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, LockboxDialDifficultyParams> = {
  easy:   { rangeMax: 40, tolerance: 1, timeLimitMsPerStage: 5000, stagesTotal: 6 },
  medium: { rangeMax: 40, tolerance: 0, timeLimitMsPerStage: 4000, stagesTotal: 8 },
  hard:   { rangeMax: 40, tolerance: 0, timeLimitMsPerStage: 3000, stagesTotal: 10 },
};

export function getDifficultyParams(difficulty: DareDifficulty): LockboxDialDifficultyParams {
  return PARAMS[difficulty];
}

export function generateTargets(rangeMax: number, count: number, rng: Rng): number[] {
  return Array.from({ length: count }, () => Math.floor(rng() * rangeMax));
}

/** Circular distance check — handles wrap-around (0 and rangeMax-1 are adjacent). */
export function isInTolerance(value: number, target: number, tolerance: number, rangeMax: number): boolean {
  const diff = Math.abs(value - target);
  const wrapDiff = rangeMax - diff;
  return Math.min(diff, wrapDiff) <= tolerance;
}

export function createInitialState(): LockboxDialState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    targets: [],
    currentTargetIndex: 0,
    stagesCompleted: 0,
    timeLimitMsPerStage: 0,
    result: null,
  };
}

function resolveOutcome(state: LockboxDialState, params: LockboxDialDifficultyParams): MiniGameResult {
  const metadata = {
    correctInputs: state.stagesCompleted,
    totalInputs: params.stagesTotal,
  };
  if (state.stagesCompleted >= params.stagesTotal) return { outcome: 'success', metadata };
  if (state.stagesCompleted >= 1) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

/** Advance to the next target, or end the game if no more stages. */
function advanceStage(state: LockboxDialState, params: LockboxDialDifficultyParams, success: boolean): LockboxDialState {
  const stagesCompleted = success ? state.stagesCompleted + 1 : state.stagesCompleted;
  const nextIndex = state.currentTargetIndex + 1;
  if (nextIndex >= state.targets.length) {
    const final: LockboxDialState = {
      ...state,
      stagesCompleted,
      currentTargetIndex: nextIndex,
      phase: 'done',
    };
    return { ...final, result: resolveOutcome(final, params) };
  }
  return {
    ...state,
    stagesCompleted,
    currentTargetIndex: nextIndex,
  };
}

export function reduce(state: LockboxDialState, action: LockboxDialAction): LockboxDialState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const targets = generateTargets(params.rangeMax, params.stagesTotal, rng);
      return {
        phase: 'dialing',
        difficulty: action.config.difficulty,
        targets,
        currentTargetIndex: 0,
        stagesCompleted: 0,
        timeLimitMsPerStage: params.timeLimitMsPerStage,
        result: null,
      };
    }

    case 'releaseAt': {
      if (state.phase !== 'dialing') return state;
      const params = getDifficultyParams(state.difficulty);
      const target = state.targets[state.currentTargetIndex];
      if (target === undefined) return state;
      const hit = isInTolerance(action.value, target, params.tolerance, params.rangeMax);
      if (!hit) return state; // Wait for next release or timeout — don't punish a stray release.
      return advanceStage(state, params, true);
    }

    case 'timeout': {
      if (state.phase !== 'dialing') return state;
      const params = getDifficultyParams(state.difficulty);
      return advanceStage(state, params, false);
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const params = getDifficultyParams(state.difficulty);
      const final: LockboxDialState = { ...state, phase: 'done' };
      return { ...final, result: resolveOutcome(final, params) };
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
