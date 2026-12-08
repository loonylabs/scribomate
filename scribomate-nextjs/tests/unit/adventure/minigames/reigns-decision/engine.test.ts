/**
 * Reigns Decision — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/reigns-decision/engine';
import type { ReignsDecision } from '@/lib/services/adventure/minigames/reigns-decision/types';

const decision = (correctSide: 'left' | 'right'): ReignsDecision => ({
  question: { de: 'q', en: 'q' },
  leftChoice: { de: 'l', en: 'l' },
  rightChoice: { de: 'r', en: 'r' },
  correctSide,
  outcomeText: { de: 'o', en: 'o' },
});

describe('Reigns Decision — engine', () => {
  it('returns canonical params', () => {
    expect(getDifficultyParams('easy').expectedCount).toBe(3);
    expect(getDifficultyParams('hard').expectedCount).toBe(5);
  });

  it('correct choose → showOutcome → advance', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', decisions: [decision('right'), decision('left')] },
    });
    s = reduce(s, { type: 'choose', side: 'right' });
    expect(s.phase).toBe('showOutcome');
    expect(s.choices[0]?.correct).toBe(true);
    s = reduce(s, { type: 'advance' });
    expect(s.phase).toBe('deciding');
    expect(s.currentIndex).toBe(1);
  });

  it('all correct → success', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', decisions: [decision('right'), decision('left'), decision('right')] },
    });
    s = reduce(s, { type: 'choose', side: 'right' });
    s = reduce(s, { type: 'advance' });
    s = reduce(s, { type: 'choose', side: 'left' });
    s = reduce(s, { type: 'advance' });
    s = reduce(s, { type: 'choose', side: 'right' });
    s = reduce(s, { type: 'advance' });
    expect(s.result?.outcome).toBe('success');
  });

  it('2/3 → partial', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', decisions: [decision('right'), decision('left'), decision('right')] },
    });
    s = reduce(s, { type: 'choose', side: 'right' });
    s = reduce(s, { type: 'advance' });
    s = reduce(s, { type: 'choose', side: 'left' });
    s = reduce(s, { type: 'advance' });
    s = reduce(s, { type: 'choose', side: 'left' }); // wrong
    s = reduce(s, { type: 'advance' });
    expect(s.result?.outcome).toBe('partial');
  });

  it('0/3 → fail', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', decisions: [decision('right'), decision('right'), decision('right')] },
    });
    for (let i = 0; i < 3; i++) {
      s = reduce(s, { type: 'choose', side: 'left' });
      s = reduce(s, { type: 'advance' });
    }
    expect(s.result?.outcome).toBe('fail');
  });
});
