/**
 * Mind Meld — Engine
 *
 * Outcome:
 *   - correct after 1 hint → success
 *   - correct after 2 hints → success (still)
 *   - correct after 3 hints → partial
 *   - wrong → fail
 */

import type { MindMeldAction, MindMeldState } from './types';
import type { MiniGameResult } from '@/shared/types/adventure.types';

export function createInitialState(): MindMeldState {
  return {
    phase: 'idle',
    prompt: { de: '', en: '' },
    hints: [{ de: '', en: '' }, { de: '', en: '' }, { de: '', en: '' }],
    candidates: [{ de: '', en: '' }, { de: '', en: '' }, { de: '', en: '' }, { de: '', en: '' }],
    correctIndex: 0,
    hintsRevealed: 0,
    pickedIndex: null,
    result: null,
  };
}

function resolveOutcome(state: MindMeldState): MiniGameResult {
  if (state.pickedIndex === null) return { outcome: 'fail' };
  const correct = state.pickedIndex === state.correctIndex;
  if (!correct) return { outcome: 'fail', metadata: { triesUsed: state.hintsRevealed } };
  if (state.hintsRevealed <= 2) return { outcome: 'success', metadata: { triesUsed: state.hintsRevealed } };
  return { outcome: 'partial', metadata: { triesUsed: state.hintsRevealed } };
}

export function reduce(state: MindMeldState, action: MindMeldAction): MindMeldState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'hint',
        prompt: action.config.prompt,
        hints: action.config.hints,
        candidates: action.config.candidates,
        correctIndex: action.config.correctIndex,
        hintsRevealed: 1,
        pickedIndex: null,
        result: null,
      };
    case 'revealNextHint': {
      if (state.phase !== 'hint') return state;
      if (state.hintsRevealed >= 3) return state;
      return { ...state, hintsRevealed: state.hintsRevealed + 1 };
    }
    case 'guess': {
      if (state.phase !== 'hint') return state;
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
