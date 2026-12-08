/**
 * Stress Meter — Engine
 *
 * UI dispatches advanceSentence to move to next sentence. Player taps
 * during a sentence to "catch the lie".
 *
 * Outcome:
 *   - all lies caught + no false positives → success
 *   - ≥half lies caught → partial
 *   - else → fail
 */

import type {
  StressMeterAction,
  StressMeterDifficultyParams,
  StressMeterState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, StressMeterDifficultyParams> = {
  easy:   { perSentenceMs: 3500, expectedLies: 2 },
  medium: { perSentenceMs: 2800, expectedLies: 3 },
  hard:   { perSentenceMs: 2200, expectedLies: 4 },
};

export function getDifficultyParams(difficulty: DareDifficulty): StressMeterDifficultyParams {
  return PARAMS[difficulty];
}

export function createInitialState(): StressMeterState {
  return {
    phase: 'idle',
    npcName: { de: '', en: '' },
    sentences: [],
    liarIndices: [],
    currentIndex: -1,
    tapped: [],
    result: null,
  };
}

function resolveOutcome(state: StressMeterState): MiniGameResult {
  const lieSet = new Set(state.liarIndices);
  const tappedSet = new Set(state.tapped);
  let caught = 0;
  let falsePositives = 0;
  for (const t of tappedSet) {
    if (lieSet.has(t)) caught++;
    else falsePositives++;
  }
  const total = state.liarIndices.length;
  const metadata = { correctInputs: caught, totalInputs: total };
  if (caught === total && falsePositives === 0 && total > 0) {
    return { outcome: 'success', metadata };
  }
  if (caught >= Math.ceil(total / 2) && falsePositives <= 1) {
    return { outcome: 'partial', metadata };
  }
  return { outcome: 'fail', metadata };
}

export function reduce(state: StressMeterState, action: StressMeterAction): StressMeterState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'listening',
        npcName: action.config.npcName,
        sentences: action.config.sentences,
        liarIndices: action.config.liarIndices,
        currentIndex: 0,
        tapped: [],
        result: null,
      };
    case 'advanceSentence': {
      if (state.phase !== 'listening') return state;
      const next = state.currentIndex + 1;
      if (next >= state.sentences.length) {
        const final = { ...state, currentIndex: next, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final) };
      }
      return { ...state, currentIndex: next };
    }
    case 'tap': {
      if (state.phase !== 'listening') return state;
      if (state.tapped.includes(state.currentIndex)) return state;
      return { ...state, tapped: [...state.tapped, state.currentIndex] };
    }
    case 'cancel': {
      if (state.phase === 'done') return state;
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final) };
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
