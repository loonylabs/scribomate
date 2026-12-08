/**
 * Stress Meter — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/stress-meter/engine';
import type { LocaleString } from '@/shared/types/adventure.types';

const ls = (s: string): LocaleString => ({ de: s, en: s });
const sentences = (n: number) => Array.from({ length: n }, (_, i) => ls(`s${i}`));

describe('Stress Meter — engine', () => {
  it('returns canonical params', () => {
    expect(getDifficultyParams('easy').expectedLies).toBe(2);
    expect(getDifficultyParams('hard').expectedLies).toBe(4);
  });

  it('start initialises listening', () => {
    const s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', npcName: ls('npc'), sentences: sentences(6), liarIndices: [2, 4] },
    });
    expect(s.phase).toBe('listening');
    expect(s.currentIndex).toBe(0);
  });

  it('tap records current index once', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', npcName: ls('npc'), sentences: sentences(6), liarIndices: [2, 4] },
    });
    s = reduce(s, { type: 'tap' });
    s = reduce(s, { type: 'tap' }); // dedup
    expect(s.tapped).toEqual([0]);
  });

  it('all lies caught no FPs → success', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', npcName: ls('npc'), sentences: sentences(6), liarIndices: [2, 4] },
    });
    s = reduce(s, { type: 'advanceSentence' });
    s = reduce(s, { type: 'advanceSentence' });
    s = reduce(s, { type: 'tap' }); // sentence 2
    for (let i = 0; i < 2; i++) s = reduce(s, { type: 'advanceSentence' });
    s = reduce(s, { type: 'tap' }); // sentence 4
    for (let i = 0; i < 2; i++) s = reduce(s, { type: 'advanceSentence' });
    // phase becomes 'done' when currentIndex >= sentences.length
    expect(s.phase).toBe('done');
    expect(s.result?.outcome).toBe('success');
  });

  it('some lies caught → partial', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', npcName: ls('npc'), sentences: sentences(6), liarIndices: [2, 4] },
    });
    s = reduce(s, { type: 'advanceSentence' });
    s = reduce(s, { type: 'advanceSentence' });
    s = reduce(s, { type: 'tap' }); // sentence 2 (lie)
    for (let i = 0; i < 4; i++) s = reduce(s, { type: 'advanceSentence' });
    expect(s.phase).toBe('done');
    expect(s.result?.outcome).toBe('partial');
  });

  it('all FPs no lies → fail', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', npcName: ls('npc'), sentences: sentences(6), liarIndices: [2, 4] },
    });
    s = reduce(s, { type: 'tap' }); // sentence 0 truth
    s = reduce(s, { type: 'advanceSentence' });
    s = reduce(s, { type: 'tap' }); // sentence 1 truth
    for (let i = 0; i < 5; i++) s = reduce(s, { type: 'advanceSentence' });
    expect(s.result?.outcome).toBe('fail');
  });
});
