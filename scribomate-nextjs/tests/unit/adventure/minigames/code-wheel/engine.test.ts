/**
 * Code Wheel — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/code-wheel/engine';
import type { LocaleString } from '@/shared/types/adventure.types';

const ls = (s: string): LocaleString => ({ de: s, en: s });

const rings = [
  { symbols: [ls('a'), ls('b'), ls('c')], correctIndex: 0 },
  { symbols: [ls('d'), ls('e'), ls('f')], correctIndex: 2 },
  { symbols: [ls('g'), ls('h'), ls('i')], correctIndex: 1 },
] as const;

describe('Code Wheel — engine', () => {
  it('returns canonical params', () => {
    expect(getDifficultyParams('easy').attempts).toBe(3);
    expect(getDifficultyParams('hard').attempts).toBe(1);
  });

  it('start initialises rotating phase', () => {
    const s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', hintLyric: ls('hint'), rings: [...rings] as never },
    });
    expect(s.phase).toBe('rotating');
    expect(s.positions).toEqual([0, 0, 0]);
  });

  it('rotateRing cw advances index', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', hintLyric: ls('hint'), rings: [...rings] as never },
    });
    s = reduce(s, { type: 'rotateRing', ring: 0, direction: 'cw' });
    expect(s.positions[0]).toBe(1);
  });

  it('rotateRing ccw wraps around', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', hintLyric: ls('hint'), rings: [...rings] as never },
    });
    s = reduce(s, { type: 'rotateRing', ring: 0, direction: 'ccw' });
    expect(s.positions[0]).toBe(2);
  });

  it('correct positions submit → success', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', hintLyric: ls('hint'), rings: [...rings] as never },
    });
    s = { ...s, positions: [0, 2, 1] };
    s = reduce(s, { type: 'submit' });
    expect(s.result?.outcome).toBe('success');
  });

  it('wrong submit then correct → partial', () => {
    let s = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', hintLyric: ls('hint'), rings: [...rings] as never },
    });
    s = reduce(s, { type: 'submit' }); // 0,0,0 wrong
    expect(s.phase).toBe('rotating');
    s = { ...s, positions: [0, 2, 1] };
    s = reduce(s, { type: 'submit' });
    expect(s.result?.outcome).toBe('partial');
  });
});
