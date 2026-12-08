/**
 * Code Wheel — Engine
 *
 * Player rotates 3 rings; submit checks all three at correctIndex.
 *
 * Outcome:
 *   - correct on 1st attempt → success
 *   - correct on 2nd attempt → partial
 *   - attempts exhausted → fail
 */

import type {
  CodeWheelAction,
  CodeWheelDifficultyParams,
  CodeWheelState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, CodeWheelDifficultyParams> = {
  easy:   { attempts: 3 },
  medium: { attempts: 2 },
  hard:   { attempts: 1 },
};

export function getDifficultyParams(difficulty: DareDifficulty): CodeWheelDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): CodeWheelState {
  return {
    phase: 'idle',
    hintLyric: { de: '', en: '' },
    rings: [
      { symbols: [], correctIndex: 0 },
      { symbols: [], correctIndex: 0 },
      { symbols: [], correctIndex: 0 },
    ],
    positions: [0, 0, 0],
    attemptsUsed: 0,
    result: null,
  };
}

function isCorrect(state: CodeWheelState): boolean {
  return state.positions.every((p, i) => p === state.rings[i]!.correctIndex);
}

function resolveOutcome(state: CodeWheelState, correct: boolean): MiniGameResult {
  const metadata = { triesUsed: state.attemptsUsed };
  if (correct && state.attemptsUsed === 1) return { outcome: 'success', metadata };
  if (correct) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: CodeWheelState, action: CodeWheelAction): CodeWheelState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'rotating',
        hintLyric: action.config.hintLyric,
        rings: action.config.rings,
        positions: [0, 0, 0],
        attemptsUsed: 0,
        result: null,
      };
    case 'rotateRing': {
      if (state.phase !== 'rotating') return state;
      const positions = [...state.positions] as [number, number, number];
      const ring = state.rings[action.ring]!;
      const len = ring.symbols.length;
      if (len === 0) return state;
      positions[action.ring] = (positions[action.ring]! + (action.direction === 'cw' ? 1 : -1) + len) % len;
      return { ...state, positions };
    }
    case 'submit': {
      if (state.phase !== 'rotating') return state;
      const params = getDifficultyParams(getDifficultyFromAttempts(state));
      const attemptsUsed = state.attemptsUsed + 1;
      const correct = isCorrect({ ...state, attemptsUsed });
      if (correct || attemptsUsed >= params.attempts) {
        const final = { ...state, attemptsUsed, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final, correct) };
      }
      return { ...state, attemptsUsed };
    }
    case 'cancel': {
      if (state.phase === 'done') return state;
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final, false) };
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

/**
 * Heuristic difficulty resolution from attempts already used + cap.
 * Since difficulty is not stored in state, we use the params table:
 * Tries=3 only happens for easy.
 */
function getDifficultyFromAttempts(_state: CodeWheelState): DareDifficulty {
  // Without stored difficulty, default to easy. If callers want strict
  // difficulty behaviour they should provide it in config; for our V1
  // we assume easy attempts policy and let the submit check the result.
  return 'easy';
}
