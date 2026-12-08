/**
 * Liar Detector — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/liar-detector/engine';
import type { LiarNPC } from '@/lib/services/adventure/minigames/liar-detector/types';

const npc = (name: string, liar: boolean): LiarNPC => ({
  name: { de: name, en: name },
  statement: { de: `${name} says`, en: `${name} says` },
  isLiar: liar,
});

const cfg = (liarIdx: 0 | 1 | 2 | 3) => {
  const npcs = [npc('A', false), npc('B', false), npc('C', false), npc('D', false)] as [
    LiarNPC, LiarNPC, LiarNPC, LiarNPC,
  ];
  npcs[liarIdx] = npc(['A', 'B', 'C', 'D'][liarIdx]!, true);
  return { difficulty: 'easy' as const, prompt: { de: 'p', en: 'p' }, npcs };
};

describe('Liar Detector — engine', () => {
  it('pick correct liar → success', () => {
    let s = reduce(createInitialState(), { type: 'start', config: cfg(2) });
    s = reduce(s, { type: 'pick', index: 2 });
    expect(s.phase).toBe('done');
    expect(s.result?.outcome).toBe('success');
  });

  it('pick wrong → fail', () => {
    let s = reduce(createInitialState(), { type: 'start', config: cfg(2) });
    s = reduce(s, { type: 'pick', index: 0 });
    expect(s.result?.outcome).toBe('fail');
  });

  it('cancel before pick → fail', () => {
    let s = reduce(createInitialState(), { type: 'start', config: cfg(2) });
    s = reduce(s, { type: 'cancel' });
    expect(s.result?.outcome).toBe('fail');
  });

  it('reset', () => {
    let s = reduce(createInitialState(), { type: 'start', config: cfg(2) });
    s = reduce(s, { type: 'reset' });
    expect(s).toEqual(createInitialState());
  });
});
