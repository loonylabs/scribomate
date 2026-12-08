/**
 * Sequence Puzzle — Engine
 *
 * Pure reducer. Player swaps items around (reorder action moves item
 * from `from` to `to`). Submit checks ordering matches canonical.
 *
 * Outcome:
 *   - correct on 1st submit → success
 *   - correct on 2nd submit → partial
 *   - 2 wrong submits → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  SequencePuzzleAction,
  SequencePuzzleDifficultyParams,
  SequencePuzzleState,
  SequenceStep,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, SequencePuzzleDifficultyParams> = {
  easy:   { expectedCount: 4 },
  medium: { expectedCount: 5 },
  hard:   { expectedCount: 6 },
};

export function getDifficultyParams(difficulty: DareDifficulty): SequencePuzzleDifficultyParams {
  return PARAMS[difficulty];
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  // Ensure not identical to input (avoid trivial round)
  if (arr.length > 1 && out.every((x, i) => x === arr[i])) {
    [out[0], out[out.length - 1]] = [out[out.length - 1]!, out[0]!];
  }
  return out;
}

export function createInitialState(): SequencePuzzleState {
  return {
    phase: 'idle',
    prompt: { de: '', en: '' },
    canonical: [],
    arrangement: [],
    attemptsUsed: 0,
    result: null,
  };
}

function isCorrect(canonical: SequenceStep[], arrangement: SequenceStep[]): boolean {
  if (canonical.length !== arrangement.length) return false;
  for (let i = 0; i < canonical.length; i++) {
    if (canonical[i]!.id !== arrangement[i]!.id) return false;
  }
  return true;
}

function resolveOutcome(state: SequencePuzzleState, correct: boolean): MiniGameResult {
  const metadata = { triesUsed: state.attemptsUsed };
  if (correct && state.attemptsUsed === 1) return { outcome: 'success', metadata };
  if (correct) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: SequencePuzzleState, action: SequencePuzzleAction): SequencePuzzleState {
  switch (action.type) {
    case 'start': {
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      return {
        phase: 'arranging',
        prompt: action.config.prompt,
        canonical: action.config.steps,
        arrangement: shuffle(action.config.steps, rng),
        attemptsUsed: 0,
        result: null,
      };
    }
    case 'reorder': {
      if (state.phase !== 'arranging') return state;
      const next = state.arrangement.slice();
      const [moved] = next.splice(action.from, 1);
      if (!moved) return state;
      next.splice(action.to, 0, moved);
      return { ...state, arrangement: next };
    }
    case 'submit': {
      if (state.phase !== 'arranging') return state;
      const attemptsUsed = state.attemptsUsed + 1;
      const correct = isCorrect(state.canonical, state.arrangement);
      if (correct || attemptsUsed >= 2) {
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
