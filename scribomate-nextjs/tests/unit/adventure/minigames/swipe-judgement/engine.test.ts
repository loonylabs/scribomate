/**
 * Swipe Judgement — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/swipe-judgement/engine';
import type { SwipeStatement } from '@/lib/services/adventure/minigames/swipe-judgement/types';

const rule = { de: 'rule', en: 'rule' };
const statements = (specs: boolean[]): SwipeStatement[] =>
  specs.map((m, i) => ({ text: { de: `s${i}`, en: `s${i}` }, matchesRule: m }));

describe('Swipe Judgement — engine', () => {
  it('returns canonical params', () => {
    expect(getDifficultyParams('easy').expectedCount).toBe(6);
    expect(getDifficultyParams('hard').expectedCount).toBe(10);
  });

  it('right swipe on matchesRule=true → correct', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', rulePrompt: rule, statements: statements([true]) },
    });
    s = reduce(s, { type: 'swipe', direction: 'right' });
    expect(s.decisions[0]?.correct).toBe(true);
    expect(s.correctCount).toBe(1);
  });

  it('left swipe on matchesRule=true → wrong', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', rulePrompt: rule, statements: statements([true]) },
    });
    s = reduce(s, { type: 'swipe', direction: 'left' });
    expect(s.decisions[0]?.correct).toBe(false);
  });

  it('all correct → success', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', rulePrompt: rule, statements: statements([true, false, true, false, true, false]) },
    });
    for (let i = 0; i < 6; i++) {
      const dir = (i % 2 === 0 ? 'right' : 'left') as 'right' | 'left';
      s = reduce(s, { type: 'swipe', direction: dir });
    }
    expect(s.phase).toBe('done');
    expect(s.result?.outcome).toBe('success');
  });

  it('5/6 correct → partial', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', rulePrompt: rule, statements: statements([true, true, true, true, true, true]) },
    });
    s = reduce(s, { type: 'swipe', direction: 'right' });
    s = reduce(s, { type: 'swipe', direction: 'right' });
    s = reduce(s, { type: 'swipe', direction: 'right' });
    s = reduce(s, { type: 'swipe', direction: 'right' });
    s = reduce(s, { type: 'swipe', direction: 'right' });
    s = reduce(s, { type: 'swipe', direction: 'left' }); // wrong
    expect(s.result?.outcome).toBe('partial');
  });

  it('reset', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', rulePrompt: rule, statements: statements([true]) },
    });
    s = reduce(s, { type: 'reset' });
    expect(s).toEqual(createInitialState());
  });
});
