/**
 * Pendulum Strike — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/pendulum-strike/engine';
import type { PendulumState } from '@/lib/services/adventure/minigames/pendulum-strike/types';

function hitN(state: PendulumState, n: number): PendulumState {
  let s = state;
  for (let i = 0; i < n; i++) s = reduce(s, { type: 'attemptHit', isInZone: true });
  return s;
}

describe('Pendulum Strike — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { targetStreak: 5,  zoneHalfWidth: 0.35, periodMs: 3000 }],
      ['medium', { targetStreak: 15, zoneHalfWidth: 0.32, periodMs: 2400 }],
      ['hard',   { targetStreak: 25, zoneHalfWidth: 0.30, periodMs: 2000 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('initial state', () => {
    it('returns idle phase', () => {
      const s = createInitialState();
      expect(s.phase).toBe('idle');
      expect(s.currentStreak).toBe(0);
      expect(s.maxStreak).toBe(0);
      expect(s.attempts).toBe(0);
      expect(s.targetStreak).toBe(0);
      expect(s.result).toBeNull();
    });
  });

  describe('start action', () => {
    it('transitions to swinging with target embedded', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium' },
      });
      expect(s.phase).toBe('swinging');
      expect(s.targetStreak).toBe(15);
    });
  });

  describe('attemptHit', () => {
    function startMedium() {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium' },
      });
    }

    it('hit increments currentStreak, maxStreak, attempts', () => {
      let s = startMedium();
      s = reduce(s, { type: 'attemptHit', isInZone: true });
      expect(s.currentStreak).toBe(1);
      expect(s.maxStreak).toBe(1);
      expect(s.attempts).toBe(1);
    });

    it('miss resets currentStreak but keeps maxStreak + counts attempt', () => {
      let s = startMedium();
      s = hitN(s, 2);
      // Now currentStreak=2, maxStreak=2
      s = reduce(s, { type: 'attemptHit', isInZone: false });
      expect(s.currentStreak).toBe(0);
      expect(s.maxStreak).toBe(2);
      expect(s.attempts).toBe(3);
    });

    it('reaching target-streak auto-ends with success', () => {
      let s = startMedium(); // target = 15
      s = hitN(s, 15);
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
      expect(s.result?.metadata?.streakAchieved).toBe(15);
    });

    it('ignores input outside swinging phase', () => {
      const s = reduce(createInitialState(), { type: 'attemptHit', isInZone: true });
      expect(s.phase).toBe('idle');
    });
  });

  describe('cancel + outcome resolution', () => {
    function startHard() {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'hard' },
      });
    }

    it('cancel with max=target-1 on hard (target=25) → partial', () => {
      let s = startHard(); // target = 25
      s = hitN(s, 24);
      s = reduce(s, { type: 'attemptHit', isInZone: false }); // streak broke at 24
      s = reduce(s, { type: 'cancel' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial');
      expect(s.result?.metadata?.streakAchieved).toBe(24);
    });

    it('cancel with max=1 on hard (target=25) → fail', () => {
      let s = startHard();
      s = reduce(s, { type: 'attemptHit', isInZone: true });
      s = reduce(s, { type: 'attemptHit', isInZone: false });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('fail');
      expect(s.result?.metadata?.streakAchieved).toBe(1);
    });

    it('cancel with max=0 → fail', () => {
      let s = startHard();
      s = reduce(s, { type: 'attemptHit', isInZone: false });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('fail');
      expect(s.result?.metadata?.streakAchieved).toBe(0);
    });

    it('easy (target=5) cancel with max=4 → partial (target-1)', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy' },
      });
      s = hitN(s, 4);
      s = reduce(s, { type: 'attemptHit', isInZone: false });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('partial');
    });

    it('cancel after done is a no-op', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy' },
      });
      s = hitN(s, 5); // target=5 reached → success
      const success = { ...s };
      const cancelled = reduce(s, { type: 'cancel' });
      expect(cancelled).toEqual(success);
    });
  });

  describe('reset', () => {
    it('returns to idle state', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium' },
      });
      s = reduce(s, { type: 'attemptHit', isInZone: true });
      s = reduce(s, { type: 'reset' });
      expect(s).toEqual(createInitialState());
    });
  });
});
