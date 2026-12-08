/**
 * Lockbox Dial — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateTargets,
  getDifficultyParams,
  isInTolerance,
  reduce,
} from '@/lib/services/adventure/minigames/lockbox-dial/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Lockbox Dial — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { rangeMax: 40, tolerance: 1, timeLimitMsPerStage: 5000, stagesTotal: 6 }],
      ['medium', { rangeMax: 40, tolerance: 0, timeLimitMsPerStage: 4000, stagesTotal: 8 }],
      ['hard',   { rangeMax: 40, tolerance: 0, timeLimitMsPerStage: 3000, stagesTotal: 10 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('isInTolerance', () => {
    it('accepts exact match', () => {
      expect(isInTolerance(20, 20, 0, 40)).toBe(true);
    });
    it('with tolerance=0 rejects any off-by-one', () => {
      expect(isInTolerance(21, 20, 0, 40)).toBe(false);
      expect(isInTolerance(19, 20, 0, 40)).toBe(false);
    });
    it('accepts within tolerance=1 (covers 3 numbers: target-1, target, target+1)', () => {
      expect(isInTolerance(20, 20, 1, 40)).toBe(true);
      expect(isInTolerance(21, 20, 1, 40)).toBe(true);
      expect(isInTolerance(19, 20, 1, 40)).toBe(true);
      expect(isInTolerance(22, 20, 1, 40)).toBe(false);
    });
    it('handles circular wrap', () => {
      expect(isInTolerance(39, 0, 1, 40)).toBe(true);
      expect(isInTolerance(0, 39, 1, 40)).toBe(true);
    });
  });

  describe('generateTargets', () => {
    it('returns the requested count', () => {
      expect(generateTargets(40, 3, seededRng(1))).toHaveLength(3);
      expect(generateTargets(40, 5, seededRng(1))).toHaveLength(5);
    });
    it('all values in [0, rangeMax)', () => {
      const targets = generateTargets(40, 3, seededRng(7));
      for (const t of targets) {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThan(40);
      }
    });
    it('deterministic with same seed', () => {
      expect(generateTargets(40, 3, seededRng(42))).toEqual(generateTargets(40, 3, seededRng(42)));
    });
  });

  describe('reducer', () => {
    function startEasy(seed = 1) {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed } });
    }

    it('start initialises dialing with 6 targets + per-stage time (easy)', () => {
      const s = startEasy();
      expect(s.phase).toBe('dialing');
      expect(s.targets).toHaveLength(6);
      expect(s.currentTargetIndex).toBe(0);
      expect(s.stagesCompleted).toBe(0);
      expect(s.timeLimitMsPerStage).toBe(5000);
    });

    it('hard difficulty starts with 10 targets', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard', seed: 1 } });
      expect(s.targets).toHaveLength(10);
    });

    it('release in-zone advances to next stage', () => {
      let s = startEasy();
      const target = s.targets[0]!;
      s = reduce(s, { type: 'releaseAt', value: target });
      expect(s.phase).toBe('dialing');
      expect(s.currentTargetIndex).toBe(1);
      expect(s.stagesCompleted).toBe(1);
    });

    it('release out-of-zone is a no-op (player keeps dialing)', () => {
      let s = startEasy();
      const target = s.targets[0]!;
      const wrong = (target + 10) % 40;
      s = reduce(s, { type: 'releaseAt', value: wrong });
      expect(s.phase).toBe('dialing');
      expect(s.currentTargetIndex).toBe(0);
      expect(s.stagesCompleted).toBe(0);
    });

    it('medium tolerance=0 requires exact match; off-by-one is no-op', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'medium', seed: 1 } });
      const target = s.targets[0]!;
      const off = (target + 1) % 40;
      s = reduce(s, { type: 'releaseAt', value: off });
      expect(s.currentTargetIndex).toBe(0);
      expect(s.stagesCompleted).toBe(0);
      s = reduce(s, { type: 'releaseAt', value: target });
      expect(s.currentTargetIndex).toBe(1);
      expect(s.stagesCompleted).toBe(1);
    });

    it('clearing all 6 easy stages → success', () => {
      let s = startEasy();
      for (let i = 0; i < 6; i++) {
        s = reduce(s, { type: 'releaseAt', value: s.targets[i]! });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
      expect(s.result?.metadata?.correctInputs).toBe(6);
      expect(s.result?.metadata?.totalInputs).toBe(6);
    });

    it('timeout on a stage advances without clearing', () => {
      let s = startEasy();
      s = reduce(s, { type: 'timeout' });
      expect(s.phase).toBe('dialing');
      expect(s.currentTargetIndex).toBe(1);
      expect(s.stagesCompleted).toBe(0);
    });

    it('mix of 2 hits + 4 timeouts (easy, 6 stages total) → partial', () => {
      let s = startEasy();
      s = reduce(s, { type: 'releaseAt', value: s.targets[0]! });
      s = reduce(s, { type: 'releaseAt', value: s.targets[1]! });
      for (let i = 0; i < 4; i++) s = reduce(s, { type: 'timeout' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial');
      expect(s.result?.metadata?.correctInputs).toBe(2);
    });

    it('all 6 timeouts → fail', () => {
      let s = startEasy();
      for (let i = 0; i < 6; i++) s = reduce(s, { type: 'timeout' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
      expect(s.result?.metadata?.correctInputs).toBe(0);
    });

    it('cancel before clearing any stage → fail', () => {
      let s = startEasy();
      s = reduce(s, { type: 'cancel' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('cancel after clearing at least one stage → partial', () => {
      let s = startEasy();
      s = reduce(s, { type: 'releaseAt', value: s.targets[0]! });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('partial');
    });

    it('reset returns to initial', () => {
      let s = startEasy();
      s = reduce(s, { type: 'reset' });
      expect(s).toEqual(createInitialState());
    });
  });
});
