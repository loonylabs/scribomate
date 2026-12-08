/**
 * Sword Parry — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateSwings,
  getDifficultyParams,
  isCorrectParry,
  reduce,
} from '@/lib/services/adventure/minigames/sword-parry/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Sword Parry — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { swingCount: 3, windUpMs: 1200, reactionMs: 1000 }],
      ['medium', { swingCount: 4, windUpMs: 900,  reactionMs: 800 }],
      ['hard',   { swingCount: 5, windUpMs: 600,  reactionMs: 600 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('generateSwings', () => {
    it('returns the right count of directions', () => {
      const swings = generateSwings(5, seededRng(7));
      expect(swings.length).toBe(5);
      swings.forEach((d) => expect(['up', 'down', 'left', 'right']).toContain(d));
    });
    it('is deterministic with seed', () => {
      expect(generateSwings(5, seededRng(7))).toEqual(generateSwings(5, seededRng(7)));
    });
  });

  describe('isCorrectParry', () => {
    it.each([
      ['up', 'down', true],
      ['down', 'up', true],
      ['left', 'right', true],
      ['right', 'left', true],
      ['up', 'up', false],
      ['left', 'down', false],
    ] as const)('isCorrectParry(%s, %s) === %s', (swing, swipe, expected) => {
      expect(isCorrectParry(swing, swipe)).toBe(expected);
    });
  });

  describe('reducer flow', () => {
    it('start initialises with wind-up phase + first swing pending', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      expect(s.phase).toBe('wind-up');
      expect(s.currentIndex).toBe(0);
      expect(s.swings.length).toBe(3);
    });

    it('windUpEnd → window', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'windUpEnd' });
      expect(s.phase).toBe('window');
    });

    it('correct swipe scores parry and advances', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'windUpEnd' });
      const correct = ({ up: 'down', down: 'up', left: 'right', right: 'left' } as const)[s.swings[0]!];
      s = reduce(s, { type: 'swipe', direction: correct });
      expect(s.results[0]).toBe('parried');
      expect(s.correctCount).toBe(1);
    });

    it('wrong swipe scores miss', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'windUpEnd' });
      const wrong = s.swings[0]!; // Same direction = wrong
      s = reduce(s, { type: 'swipe', direction: wrong });
      expect(s.results[0]).toBe('missed');
      expect(s.correctCount).toBe(0);
    });

    it('timeout scores miss', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'windUpEnd' });
      s = reduce(s, { type: 'timeout' });
      expect(s.results[0]).toBe('missed');
    });

    it('all parried → success', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      const op = { up: 'down', down: 'up', left: 'right', right: 'left' } as const;
      for (let i = 0; i < 3; i++) {
        s = reduce(s, { type: 'windUpEnd' });
        s = reduce(s, { type: 'swipe', direction: op[s.swings[s.currentIndex]!] });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });
  });

  describe('cancel + reset', () => {
    it('cancel fails when nothing scored', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('fail');
    });
    it('reset returns to initial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'reset' });
      expect(s).toEqual(createInitialState());
    });
  });
});
