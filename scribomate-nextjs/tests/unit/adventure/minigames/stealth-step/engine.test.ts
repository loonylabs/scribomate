/**
 * Stealth Step — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  classifyGap,
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/stealth-step/engine';

describe('Stealth Step — engine', () => {
  describe('difficulty params', () => {
    it('returns canonical params', () => {
      expect(getDifficultyParams('easy').stepCount).toBe(6);
      expect(getDifficultyParams('hard').stepCount).toBe(10);
    });
  });

  describe('classifyGap', () => {
    it('classifies correctly', () => {
      expect(classifyGap(300, 500, 1200)).toBe('too-fast');
      expect(classifyGap(700, 500, 1200)).toBe('good');
      expect(classifyGap(1500, 500, 1200)).toBe('too-slow');
    });
  });

  describe('reducer', () => {
    function startEasy() {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
    }

    it('start initialises walking with 6 pending', () => {
      const s = startEasy();
      expect(s.phase).toBe('walking');
      expect(s.results.length).toBe(6);
      expect(s.results.every((r) => r === 'pending')).toBe(true);
    });

    it('first tap always good (no prior gap)', () => {
      let s = startEasy();
      s = reduce(s, { type: 'tap', at: 1000 });
      expect(s.results[0]).toBe('good');
      expect(s.goodCount).toBe(1);
    });

    it('subsequent tap with good gap', () => {
      let s = startEasy();
      s = reduce(s, { type: 'tap', at: 1000 });
      s = reduce(s, { type: 'tap', at: 1700 }); // 700ms gap → good
      expect(s.results[1]).toBe('good');
      expect(s.goodCount).toBe(2);
    });

    it('too fast scores red', () => {
      let s = startEasy();
      s = reduce(s, { type: 'tap', at: 1000 });
      s = reduce(s, { type: 'tap', at: 1300 }); // 300ms → too-fast
      expect(s.results[1]).toBe('too-fast');
    });

    it('too slow scores red', () => {
      let s = startEasy();
      s = reduce(s, { type: 'tap', at: 1000 });
      s = reduce(s, { type: 'tap', at: 3000 }); // 2000ms → too-slow
      expect(s.results[1]).toBe('too-slow');
    });

    it('all good → success', () => {
      let s = startEasy();
      for (let i = 0; i < 6; i++) {
        s = reduce(s, { type: 'tap', at: 1000 + i * 700 });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('cancel mid-game → fail', () => {
      let s = startEasy();
      s = reduce(s, { type: 'tap', at: 1000 });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('fail');
    });

    it('reset returns to initial', () => {
      let s = startEasy();
      s = reduce(s, { type: 'reset' });
      expect(s).toEqual(createInitialState());
    });
  });
});
