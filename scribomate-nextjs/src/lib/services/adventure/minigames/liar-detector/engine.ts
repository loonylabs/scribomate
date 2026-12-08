/**
 * Liar Detector — Engine
 *
 * Single shot: pick the liar.
 *   - correct → success
 *   - wrong → fail
 */

import type { LiarDetectorAction, LiarDetectorState } from './types';
import type { MiniGameResult } from '@/shared/types/adventure.types';

export function createInitialState(): LiarDetectorState {
  return {
    phase: 'idle',
    prompt: { de: '', en: '' },
    npcs: [
      { name: { de: '', en: '' }, statement: { de: '', en: '' }, isLiar: false },
      { name: { de: '', en: '' }, statement: { de: '', en: '' }, isLiar: false },
      { name: { de: '', en: '' }, statement: { de: '', en: '' }, isLiar: false },
      { name: { de: '', en: '' }, statement: { de: '', en: '' }, isLiar: false },
    ],
    pickedIndex: null,
    result: null,
  };
}

function resolveOutcome(state: LiarDetectorState): MiniGameResult {
  if (state.pickedIndex === null) return { outcome: 'fail' };
  const correct = state.npcs[state.pickedIndex]?.isLiar === true;
  return { outcome: correct ? 'success' : 'fail' };
}

export function reduce(state: LiarDetectorState, action: LiarDetectorAction): LiarDetectorState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'reading',
        prompt: action.config.prompt,
        npcs: action.config.npcs,
        pickedIndex: null,
        result: null,
      };
    case 'pick': {
      if (state.phase !== 'reading') return state;
      const final = { ...state, pickedIndex: action.index, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final) };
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
