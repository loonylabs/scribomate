/**
 * Valve Pressure — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/valve-pressure/engine';

describe('Valve Pressure — engine', () => {
  describe('difficulty params', () => {
    it('returns canonical params', () => {
      expect(getDifficultyParams('easy').maxClicks).toBe(5);
      expect(getDifficultyParams('easy').target).toBe(50);
      expect(getDifficultyParams('easy').ops).toEqual([20, -10, 5]);
      expect(getDifficultyParams('hard').maxClicks).toBe(9);
    });
  });

  describe('reducer', () => {
    it('start initialises pressure=0', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      expect(s.phase).toBe('playing');
      expect(s.pressure).toBe(0);
      expect(s.clicksUsed).toBe(0);
    });

    it('press changes pressure by op delta', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'press', opIndex: 0 }); // +20
      expect(s.pressure).toBe(20);
      s = reduce(s, { type: 'press', opIndex: 1 }); // -10
      expect(s.pressure).toBe(10);
    });

    it('reach exact target → success on submit', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      // 50 = 20*2 + 5*2
      s = reduce(s, { type: 'press', opIndex: 0 });
      s = reduce(s, { type: 'press', opIndex: 0 });
      s = reduce(s, { type: 'press', opIndex: 2 });
      s = reduce(s, { type: 'press', opIndex: 2 });
      s = reduce(s, { type: 'submit' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('overshoot too far → overheat fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      // 50+5 threshold = 55; 4×20 = 80 → overheat
      s = reduce(s, { type: 'press', opIndex: 0 });
      s = reduce(s, { type: 'press', opIndex: 0 });
      s = reduce(s, { type: 'press', opIndex: 0 });
      s = reduce(s, { type: 'press', opIndex: 0 });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('exhaust clicks without reaching → fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      // 5 clicks of -10 takes us to -50, far from target 50
      for (let i = 0; i < 5; i++) s = reduce(s, { type: 'press', opIndex: 1 });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('cancel emits result based on current pressure', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'cancel' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('reset returns to initial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'reset' });
      expect(s).toEqual(createInitialState());
    });
  });
});
