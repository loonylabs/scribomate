/**
 * Sequence Puzzle — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
  shuffle,
} from '@/lib/services/adventure/minigames/sequence-puzzle/engine';
import type { SequenceStep } from '@/lib/services/adventure/minigames/sequence-puzzle/types';
import { seededRng } from '@/lib/services/adventure/diceRoller';

const steps = (n: number): SequenceStep[] =>
  Array.from({ length: n }, (_, i) => ({ id: `step-${i}`, text: { de: `s${i}`, en: `s${i}` } }));

describe('Sequence Puzzle — engine', () => {
  it('returns canonical params', () => {
    expect(getDifficultyParams('easy').expectedCount).toBe(4);
    expect(getDifficultyParams('hard').expectedCount).toBe(6);
  });

  it('shuffle is deterministic + not identical', () => {
    const input = steps(5);
    const a = shuffle(input, seededRng(1));
    const b = shuffle(input, seededRng(1));
    expect(a.map((s) => s.id)).toEqual(b.map((s) => s.id));
    const identical = a.every((s, i) => s.id === input[i]!.id);
    expect(identical).toBe(false);
  });

  it('start initialises arranging with shuffled order', () => {
    const s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', prompt: { de: '', en: '' }, steps: steps(4), seed: 1 },
    });
    expect(s.phase).toBe('arranging');
    expect(s.canonical.length).toBe(4);
    expect(s.arrangement.length).toBe(4);
  });

  it('reorder moves item', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', prompt: { de: '', en: '' }, steps: steps(4), seed: 1 },
    });
    const before = s.arrangement[0]!.id;
    s = reduce(s, { type: 'reorder', from: 0, to: 2 });
    expect(s.arrangement[2]!.id).toBe(before);
  });

  it('correct submit on 1st try → success', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', prompt: { de: '', en: '' }, steps: steps(4), seed: 1 },
    });
    s = { ...s, arrangement: s.canonical.slice() };
    s = reduce(s, { type: 'submit' });
    expect(s.result?.outcome).toBe('success');
  });

  it('correct on 2nd try → partial', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', prompt: { de: '', en: '' }, steps: steps(4), seed: 1 },
    });
    s = reduce(s, { type: 'submit' }); // wrong (still shuffled)
    expect(s.phase).toBe('arranging');
    s = { ...s, arrangement: s.canonical.slice() };
    s = reduce(s, { type: 'submit' });
    expect(s.result?.outcome).toBe('partial');
  });

  it('2 wrong submits → fail', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', prompt: { de: '', en: '' }, steps: steps(4), seed: 1 },
    });
    s = reduce(s, { type: 'submit' });
    s = reduce(s, { type: 'submit' });
    expect(s.result?.outcome).toBe('fail');
  });
});
