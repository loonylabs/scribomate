/**
 * Contradiction Spotter — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/contradiction-spotter/engine';
import type { LocaleString } from '@/shared/types/adventure.types';

const ls = (s: string): LocaleString => ({ de: s, en: s });

const sampleConfig = {
  difficulty: 'easy' as const,
  npcClaim: ls('claim'),
  contradictingFactId: 'fact-1',
  factOptions: [
    { id: 'fact-0', text: ls('opt 0') },
    { id: 'fact-1', text: ls('opt 1') },
    { id: 'fact-2', text: ls('opt 2') },
  ],
};

describe('Contradiction Spotter — engine', () => {
  it('pick correct → success', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'pick', id: 'fact-1' });
    expect(s.result?.outcome).toBe('success');
  });

  it('pick wrong → fail', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'pick', id: 'fact-0' });
    expect(s.result?.outcome).toBe('fail');
  });

  it('cancel → fail', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'cancel' });
    expect(s.result?.outcome).toBe('fail');
  });

  it('reset', () => {
    let s = reduce(createInitialState(), { type: 'start', config: sampleConfig });
    s = reduce(s, { type: 'reset' });
    expect(s).toEqual(createInitialState());
  });
});
