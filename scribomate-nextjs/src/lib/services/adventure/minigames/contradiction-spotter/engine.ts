/**
 * Contradiction Spotter — Engine
 *
 * Single shot: pick the contradicting fact.
 *   - correct → success
 *   - wrong → fail
 */

import type { ContradictionSpotterAction, ContradictionSpotterState } from './types';
import type { MiniGameResult } from '@/shared/types/adventure.types';

export function createInitialState(): ContradictionSpotterState {
  return {
    phase: 'idle',
    npcClaim: { de: '', en: '' },
    factOptions: [],
    contradictingFactId: '',
    pickedId: null,
    result: null,
  };
}

function resolveOutcome(state: ContradictionSpotterState): MiniGameResult {
  if (!state.pickedId) return { outcome: 'fail' };
  return { outcome: state.pickedId === state.contradictingFactId ? 'success' : 'fail' };
}

export function reduce(state: ContradictionSpotterState, action: ContradictionSpotterAction): ContradictionSpotterState {
  switch (action.type) {
    case 'start':
      return {
        phase: 'choosing',
        npcClaim: action.config.npcClaim,
        factOptions: action.config.factOptions,
        contradictingFactId: action.config.contradictingFactId,
        pickedId: null,
        result: null,
      };
    case 'pick': {
      if (state.phase !== 'choosing') return state;
      const final = { ...state, pickedId: action.id, phase: 'done' as const };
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
