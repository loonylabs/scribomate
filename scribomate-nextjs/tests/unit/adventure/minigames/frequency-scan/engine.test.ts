/**
 * Frequency Scan — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/frequency-scan/engine';

describe('Frequency Scan — engine', () => {
  describe('difficulty params', () => {
    it('easy: 60s, zone 0.10, lock 3000, 4 targets', () => {
      expect(getDifficultyParams('easy')).toEqual({
        timeLimitMs: 60_000,
        zoneHalfWidth: 0.10,
        lockDurationMs: 3000,
        targetsTotal: 4,
      });
    });
    it('medium: 60s, zone 0.07, lock 3000, 6 targets', () => {
      expect(getDifficultyParams('medium')).toEqual({
        timeLimitMs: 60_000,
        zoneHalfWidth: 0.07,
        lockDurationMs: 3000,
        targetsTotal: 6,
      });
    });
    it('hard: 60s, zone 0.05, lock 3000, 8 targets', () => {
      expect(getDifficultyParams('hard')).toEqual({
        timeLimitMs: 60_000,
        zoneHalfWidth: 0.05,
        lockDurationMs: 3000,
        targetsTotal: 8,
      });
    });
  });

  describe('start', () => {
    it('generates N distinct targets in [0.1, 0.9] per difficulty', () => {
      const easy = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      expect(easy.targets).toHaveLength(4);
      expect(easy.currentTargetIndex).toBe(0);
      expect(easy.targetPosition).toBe(easy.targets[0]);
      for (const t of easy.targets) {
        expect(t).toBeGreaterThanOrEqual(0.1);
        expect(t).toBeLessThanOrEqual(0.9);
      }

      const hard = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard', seed: 1 } });
      expect(hard.targets).toHaveLength(8);
    });

    it('is deterministic with same seed', () => {
      const a = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 42 } });
      const b = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 42 } });
      expect(a.targets).toEqual(b.targets);
    });

    it('targets are min-spaced by 2× zoneHalfWidth (best-effort)', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 7 } });
      const minDist = s.zoneHalfWidth * 2;
      for (let i = 0; i < s.targets.length; i++) {
        for (let j = i + 1; j < s.targets.length; j++) {
          expect(Math.abs(s.targets[i]! - s.targets[j]!)).toBeGreaterThanOrEqual(minDist);
        }
      }
    });

    it('starts position at 0.5 with zero lock-progress', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      expect(s.currentPosition).toBe(0.5);
      expect(s.lockProgressMs).toBe(0);
    });
  });

  describe('setPosition', () => {
    function started() {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
    }

    it('updates currentPosition and clamps to [0,1]', () => {
      let s = reduce(started(), { type: 'setPosition', position: 0.3 });
      expect(s.currentPosition).toBe(0.3);
      s = reduce(s, { type: 'setPosition', position: -0.5 });
      expect(s.currentPosition).toBe(0);
      s = reduce(s, { type: 'setPosition', position: 1.5 });
      expect(s.currentPosition).toBe(1);
    });

    it('tracks closestApproach as min-distance-ever (for current target)', () => {
      let s = started();
      const target = s.targetPosition;
      s = reduce(s, { type: 'setPosition', position: target + 0.01 });
      const close = s.closestApproach;
      // Move far away — closestApproach must not increase
      s = reduce(s, { type: 'setPosition', position: 0 });
      expect(s.closestApproach).toBe(close);
    });
  });

  describe('tick — multi-stage lock + advance', () => {
    function startedInZone(seed = 1, diff: 'easy' | 'medium' | 'hard' = 'easy') {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: diff, seed } });
      s = reduce(s, { type: 'setPosition', position: s.targetPosition });
      return s;
    }

    it('accumulates lockProgress while in zone', () => {
      let s = startedInZone();
      s = reduce(s, { type: 'tick', deltaMs: 500 });
      expect(s.lockProgressMs).toBe(500);
      s = reduce(s, { type: 'tick', deltaMs: 700 });
      expect(s.lockProgressMs).toBe(1200);
    });

    it('locking first target advances to next (does NOT end the game)', () => {
      let s = startedInZone(1, 'easy'); // 4 targets
      s = reduce(s, { type: 'tick', deltaMs: 3000 });
      expect(s.phase).toBe('scanning');
      expect(s.currentTargetIndex).toBe(1);
      expect(s.targetPosition).toBe(s.targets[1]);
      expect(s.lockProgressMs).toBe(0);
      // closestApproach reset for the new target
      expect(s.closestApproach).toBe(1);
    });

    it('locking ALL targets in sequence → success', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      // 4 targets: for each one, snap to it and lock.
      for (let i = 0; i < 4; i++) {
        s = reduce(s, { type: 'setPosition', position: s.targets[i]! });
        s = reduce(s, { type: 'tick', deltaMs: 3000 });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
      expect(s.result?.metadata?.correctInputs).toBe(4);
      expect(s.result?.metadata?.totalInputs).toBe(4);
    });

    it('exiting zone resets lockProgress', () => {
      let s = startedInZone();
      s = reduce(s, { type: 'tick', deltaMs: 500 });
      // Move far away
      s = reduce(s, { type: 'setPosition', position: 0 });
      s = reduce(s, { type: 'tick', deltaMs: 100 });
      expect(s.lockProgressMs).toBe(0);
    });
  });

  describe('timeout + cancel — outcome by hit count', () => {
    it('timeout after locking ≥1 spot → partial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      // Lock the first target only.
      s = reduce(s, { type: 'setPosition', position: s.targets[0]! });
      s = reduce(s, { type: 'tick', deltaMs: 3000 });
      expect(s.currentTargetIndex).toBe(1);
      // Timeout before hitting the second one.
      s = reduce(s, { type: 'timeout' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial');
      expect(s.result?.metadata?.correctInputs).toBe(1);
    });

    it('timeout with 0 locks but close approach → partial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      // Get reasonably close (within 2x zone of the FIRST target) but never lock.
      s = reduce(s, { type: 'setPosition', position: s.targetPosition + 0.15 });
      s = reduce(s, { type: 'timeout' });
      expect(s.result?.outcome).toBe('partial');
      expect(s.result?.metadata?.correctInputs).toBe(0);
    });

    it('timeout with 0 locks and never close → fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      // Move far from the first target.
      s = reduce(s, { type: 'setPosition', position: s.targetPosition < 0.5 ? 0.95 : 0.05 });
      s = reduce(s, { type: 'timeout' });
      expect(s.result?.outcome).toBe('fail');
    });

    it('cancel from idle still transitions to done', () => {
      const s = reduce(createInitialState(), { type: 'cancel' });
      expect(s.phase).toBe('done');
    });
  });

  describe('reset', () => {
    it('returns to idle', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'setPosition', position: 0.7 });
      expect(reduce(s, { type: 'reset' })).toEqual(createInitialState());
    });
  });
});
