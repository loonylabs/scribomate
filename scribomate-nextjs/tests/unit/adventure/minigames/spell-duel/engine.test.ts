/**
 * Spell Duel — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/spell-duel/engine';
import type { SpellDuelExchange } from '@/lib/services/adventure/minigames/spell-duel/types';

const sampleExchanges = (n: number): SpellDuelExchange[] => {
  const out: SpellDuelExchange[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      attack: { de: `Attack ${i}`, en: `Attack ${i}` },
      correctCounter: { de: `Counter ${i}`, en: `Counter ${i}` },
      distractors: [
        { de: `Wrong1 ${i}`, en: `Wrong1 ${i}` },
        { de: `Wrong2 ${i}`, en: `Wrong2 ${i}` },
        { de: `Wrong3 ${i}`, en: `Wrong3 ${i}` },
      ],
    });
  }
  return out;
};

describe('Spell Duel — engine', () => {
  it('returns canonical params', () => {
    expect(getDifficultyParams('easy')).toEqual({ expectedExchanges: 3, timePerExchangeMs: 2500 });
    expect(getDifficultyParams('hard')).toEqual({ expectedExchanges: 7, timePerExchangeMs: 1500 });
  });

  it('start shuffles options deterministically with seed', () => {
    const a = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', exchanges: sampleExchanges(3), seed: 1 },
    });
    const b = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', exchanges: sampleExchanges(3), seed: 1 },
    });
    expect(a.correctIndices).toEqual(b.correctIndices);
  });

  it('all correct → success', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', exchanges: sampleExchanges(3), seed: 1 },
    });
    for (let i = 0; i < 3; i++) s = reduce(s, { type: 'selectOption', index: s.correctIndices[i]! });
    expect(s.phase).toBe('done');
    expect(s.result?.outcome).toBe('success');
  });

  it('half correct → partial', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'medium', exchanges: sampleExchanges(5), seed: 1 },
    });
    // 3 correct, 2 wrong
    s = reduce(s, { type: 'selectOption', index: s.correctIndices[0]! });
    s = reduce(s, { type: 'selectOption', index: s.correctIndices[1]! });
    s = reduce(s, { type: 'selectOption', index: s.correctIndices[2]! });
    const wrong3 = ((s.correctIndices[3]! + 1) % 4) as 0 | 1 | 2 | 3;
    s = reduce(s, { type: 'selectOption', index: wrong3 });
    const wrong4 = ((s.correctIndices[4]! + 1) % 4) as 0 | 1 | 2 | 3;
    s = reduce(s, { type: 'selectOption', index: wrong4 });
    expect(s.result?.outcome).toBe('partial');
  });

  it('all wrong → fail', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', exchanges: sampleExchanges(3), seed: 1 },
    });
    for (let i = 0; i < 3; i++) {
      const wrong = ((s.correctIndices[i]! + 1) % 4) as 0 | 1 | 2 | 3;
      s = reduce(s, { type: 'selectOption', index: wrong });
    }
    expect(s.result?.outcome).toBe('fail');
  });

  it('timeoutExchange counts as miss', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', exchanges: sampleExchanges(3), seed: 1 },
    });
    s = reduce(s, { type: 'timeoutExchange' });
    expect(s.selections[0]).toBe(-1);
    expect(s.correctCount).toBe(0);
  });

  it('reset returns to initial', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', exchanges: sampleExchanges(3) },
    });
    s = reduce(s, { type: 'reset' });
    expect(s).toEqual(createInitialState());
  });
});
