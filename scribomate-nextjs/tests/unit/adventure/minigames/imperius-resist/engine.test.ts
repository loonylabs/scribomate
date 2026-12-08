/**
 * Imperius Resist — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateSignals,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/imperius-resist/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Imperius Resist — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { signalCount: 6,  trapCount: 2, windowMs: 1500 }],
      ['medium', { signalCount: 8,  trapCount: 3, windowMs: 1200 }],
      ['hard',   { signalCount: 10, trapCount: 4, windowMs: 1000 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('generateSignals', () => {
    it('returns the right total count + trap count', () => {
      const signals = generateSignals(8, 3, seededRng(42));
      expect(signals.length).toBe(8);
      expect(signals.filter((s) => s === 'trap').length).toBe(3);
      expect(signals.filter((s) => s === 'normal').length).toBe(5);
    });
    it('is deterministic with seed', () => {
      const a = generateSignals(8, 3, seededRng(42));
      const b = generateSignals(8, 3, seededRng(42));
      expect(a).toEqual(b);
    });
  });

  describe('start + showNext + tap/timeout', () => {
    function startMedium() {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'medium', seed: 1 } });
    }

    it('start transitions to showing with full signal sequence', () => {
      const s = startMedium();
      expect(s.phase).toBe('showing');
      expect(s.signals.length).toBe(8);
      expect(s.currentIndex).toBe(-1);
    });

    it('showNext advances index and switches to awaiting', () => {
      let s = startMedium();
      s = reduce(s, { type: 'showNext' });
      expect(s.phase).toBe('awaiting');
      expect(s.currentIndex).toBe(0);
    });

    it('tap on normal scores correct', () => {
      let s = startMedium();
      s = reduce(s, { type: 'showNext' });
      // Force first signal to normal
      const signals = [...s.signals];
      signals[0] = 'normal';
      s = { ...s, signals };
      s = reduce(s, { type: 'tap' });
      expect(s.correctCount).toBe(1);
      expect(s.results[0]).toBe('correct');
    });

    it('tap on trap scores wrong', () => {
      let s = startMedium();
      s = reduce(s, { type: 'showNext' });
      const signals = [...s.signals];
      signals[0] = 'trap';
      s = { ...s, signals };
      s = reduce(s, { type: 'tap' });
      expect(s.correctCount).toBe(0);
      expect(s.results[0]).toBe('wrong');
    });

    it('timeout on trap scores correct (resisted)', () => {
      let s = startMedium();
      s = reduce(s, { type: 'showNext' });
      const signals = [...s.signals];
      signals[0] = 'trap';
      s = { ...s, signals };
      s = reduce(s, { type: 'timeout' });
      expect(s.correctCount).toBe(1);
      expect(s.results[0]).toBe('correct');
    });

    it('timeout on normal scores wrong (missed)', () => {
      let s = startMedium();
      s = reduce(s, { type: 'showNext' });
      const signals = [...s.signals];
      signals[0] = 'normal';
      s = { ...s, signals };
      s = reduce(s, { type: 'timeout' });
      expect(s.correctCount).toBe(0);
      expect(s.results[0]).toBe('wrong');
    });
  });

  describe('outcome resolution', () => {
    it('all correct → success', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      // play all 6 signals correctly
      for (let i = 0; i < 6; i++) {
        s = reduce(s, { type: 'showNext' });
        const signal = s.signals[s.currentIndex]!;
        s = reduce(s, { type: signal === 'normal' ? 'tap' : 'timeout' });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('cancel mid-game with 0 correct → fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'cancel' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });
  });

  describe('reset', () => {
    it('returns to initial state', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'reset' });
      expect(s).toEqual(createInitialState());
    });
  });
});
