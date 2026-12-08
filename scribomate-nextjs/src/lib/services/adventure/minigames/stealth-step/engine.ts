/**
 * Stealth Step — Engine
 *
 * Pure reducer. UI dispatches `tap` with timestamp. First tap is always
 * "good" (no prior gap). Subsequent taps measured against last; if in
 * target band → good; below → too-fast; above → too-slow.
 *
 * Outcome:
 *   - All good → success
 *   - ≥75% good → partial
 *   - else → fail
 */

import type {
  StealthStepAction,
  StealthStepConfig,
  StealthStepDifficultyParams,
  StealthStepState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, StealthStepDifficultyParams> = {
  easy:   { stepCount: 6,  minGapMs: 500, maxGapMs: 1200 },
  medium: { stepCount: 8,  minGapMs: 450, maxGapMs: 1000 },
  hard:   { stepCount: 10, minGapMs: 400, maxGapMs: 800 },
};

export function getDifficultyParams(difficulty: DareDifficulty): StealthStepDifficultyParams {
  return PARAMS[difficulty];
}

export function classifyGap(
  gap: number,
  minGapMs: number,
  maxGapMs: number,
): 'good' | 'too-fast' | 'too-slow' {
  if (gap < minGapMs) return 'too-fast';
  if (gap > maxGapMs) return 'too-slow';
  return 'good';
}

export function createInitialState(): StealthStepState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    results: [],
    stepsTaken: 0,
    goodCount: 0,
    lastTapAt: 0,
    result: null,
  };
}

function resolveOutcome(state: StealthStepState, params: StealthStepDifficultyParams): MiniGameResult {
  const total = params.stepCount;
  const metadata = { correctInputs: state.goodCount, totalInputs: total };
  if (state.goodCount === total && total > 0) return { outcome: 'success', metadata };
  if (total > 0 && state.goodCount / total >= 0.75) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: StealthStepState, action: StealthStepAction): StealthStepState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      return {
        phase: 'walking',
        difficulty: action.config.difficulty,
        results: new Array(params.stepCount).fill('pending'),
        stepsTaken: 0,
        goodCount: 0,
        lastTapAt: 0,
        result: null,
      };
    }

    case 'tap': {
      if (state.phase !== 'walking') return state;
      const params = getDifficultyParams(state.difficulty);
      const idx = state.stepsTaken;
      if (idx >= params.stepCount) return state;

      // First tap is always 'good' (no prior gap)
      let classification: 'good' | 'too-fast' | 'too-slow' = 'good';
      if (state.lastTapAt > 0) {
        const gap = action.at - state.lastTapAt;
        classification = classifyGap(gap, params.minGapMs, params.maxGapMs);
      }

      const results = [...state.results];
      results[idx] = classification;
      const stepsTaken = idx + 1;
      const goodCount = state.goodCount + (classification === 'good' ? 1 : 0);

      if (stepsTaken >= params.stepCount) {
        const final = { ...state, phase: 'done' as const, results, stepsTaken, goodCount, lastTapAt: action.at };
        return { ...final, result: resolveOutcome(final, params) };
      }

      return { ...state, results, stepsTaken, goodCount, lastTapAt: action.at };
    }

    case 'cancel': {
      if (state.phase === 'done') return state;
      const params = getDifficultyParams(state.difficulty);
      const final = { ...state, phase: 'done' as const };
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
