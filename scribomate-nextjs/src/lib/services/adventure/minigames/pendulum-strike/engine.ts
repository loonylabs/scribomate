/**
 * Pendulum Strike — Engine
 *
 * Pure-logic reducer. Reflex-tap game: hit the sweet-spot zone N times
 * in a row (N = targetStreak by difficulty). UI animates the pendulum
 * position and computes whether each tap fell within the zone (a boolean)
 * which it passes via `attemptHit`. UI auto-cancels once
 * `currentStreak >= state.targetStreak`.
 *
 * Outcome on done:
 *   - maxStreak >= targetStreak → success (auto-ended)
 *   - maxStreak === targetStreak-1 → partial
 *   - else → fail
 *   - 'cancel' from idle phase → fail (no attempts at all)
 */

import type {
  PendulumAction,
  PendulumDifficultyParams,
  PendulumState,
  PendulumStrikeConfig,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

// Hit-window in ms = 2 * arcsin(zoneHalfWidth) * periodMs / (2π)
// easy:   ~342ms   (2 * arcsin(0.35) * 3000 / 2π)
// medium: ~249ms   (2 * arcsin(0.32) * 2400 / 2π)
// hard:   ~194ms   (2 * arcsin(0.30) * 2000 / 2π)
const PARAMS: Record<DareDifficulty, PendulumDifficultyParams> = {
  easy:   { targetStreak: 5,  zoneHalfWidth: 0.35, periodMs: 3000 },
  medium: { targetStreak: 15, zoneHalfWidth: 0.32, periodMs: 2400 },
  hard:   { targetStreak: 25, zoneHalfWidth: 0.30, periodMs: 2000 },
};

export function getDifficultyParams(difficulty: DareDifficulty): PendulumDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): PendulumState {
  return {
    phase: 'idle',
    currentStreak: 0,
    maxStreak: 0,
    attempts: 0,
    targetStreak: 0,
    result: null,
  };
}

function resolveOutcome(maxStreak: number, targetStreak: number, attempts: number): MiniGameResult {
  if (maxStreak >= targetStreak) {
    return {
      outcome: 'success',
      metadata: { streakAchieved: maxStreak, totalInputs: attempts },
    };
  }
  if (maxStreak === targetStreak - 1 && targetStreak > 1) {
    return {
      outcome: 'partial',
      metadata: { streakAchieved: maxStreak, totalInputs: attempts },
    };
  }
  return {
    outcome: 'fail',
    metadata: { streakAchieved: maxStreak, totalInputs: attempts },
  };
}

export function reduce(state: PendulumState, action: PendulumAction): PendulumState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      return {
        phase: 'swinging',
        currentStreak: 0,
        maxStreak: 0,
        attempts: 0,
        targetStreak: params.targetStreak,
        result: null,
      };
    }

    case 'attemptHit': {
      if (state.phase !== 'swinging') return state;

      const attempts = state.attempts + 1;

      if (!action.isInZone) {
        // Miss → streak resets
        return {
          ...state,
          currentStreak: 0,
          attempts,
        };
      }

      // Hit
      const currentStreak = state.currentStreak + 1;
      const maxStreak = Math.max(state.maxStreak, currentStreak);

      // Auto-end on target-streak reached → success.
      if (currentStreak >= state.targetStreak) {
        return {
          ...state,
          phase: 'done',
          currentStreak,
          maxStreak,
          attempts,
          result: resolveOutcome(maxStreak, state.targetStreak, attempts),
        };
      }

      return {
        ...state,
        currentStreak,
        maxStreak,
        attempts,
      };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      return {
        ...state,
        phase: 'done',
        result: resolveOutcome(state.maxStreak, state.targetStreak, state.attempts),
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
