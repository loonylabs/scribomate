/**
 * Button Mash — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/button-mash/engine';

describe('Button Mash — engine', () => {
  describe('difficulty params', () => {
    it('easy: 1 round, zone 0.20, 1800ms', () => {
      expect(getDifficultyParams('easy')).toEqual({ rounds: 1, zoneHalfWidth: 0.20, fillDurationMs: 1800 });
    });
    it('medium: 2 rounds, zone 0.15, 1500ms', () => {
      expect(getDifficultyParams('medium')).toEqual({ rounds: 2, zoneHalfWidth: 0.15, fillDurationMs: 1500 });
    });
    it('hard: 3 rounds, zone 0.10, 1200ms', () => {
      expect(getDifficultyParams('hard')).toEqual({ rounds: 3, zoneHalfWidth: 0.10, fillDurationMs: 1200 });
    });
  });

  describe('start', () => {
    it('transitions to round phase with correct totalRounds', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium' },
      });
      expect(s.phase).toBe('round');
      expect(s.totalRounds).toBe(2);
      expect(s.currentRound).toBe(0);
    });
  });

  describe('releaseAttempt + outcomes', () => {
    it('easy (1 round) hit → success', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('easy (1 round) miss → fail (no partial possible)', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: false });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('medium (2 rounds) all hit → success', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'medium' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      expect(s.result?.outcome).toBe('success');
    });

    it('medium (2 rounds) 1-of-2 → partial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'medium' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      s = reduce(s, { type: 'releaseAttempt', isInZone: false });
      expect(s.result?.outcome).toBe('partial');
    });

    it('medium (2 rounds) 0-of-2 → fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'medium' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: false });
      s = reduce(s, { type: 'releaseAttempt', isInZone: false });
      expect(s.result?.outcome).toBe('fail');
    });

    it('hard (3 rounds) 2-of-3 → partial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      s = reduce(s, { type: 'releaseAttempt', isInZone: false });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      expect(s.result?.outcome).toBe('partial');
    });

    it('hard (3 rounds) 1-of-3 → fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      s = reduce(s, { type: 'releaseAttempt', isInZone: false });
      s = reduce(s, { type: 'releaseAttempt', isInZone: false });
      expect(s.result?.outcome).toBe('fail');
    });

    it('advances currentRound until totalRounds reached', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      expect(s.currentRound).toBe(1);
      expect(s.phase).toBe('round');
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      expect(s.currentRound).toBe(2);
      expect(s.phase).toBe('round');
    });

    it('ignores attempts after done', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      const after = reduce(s, { type: 'releaseAttempt', isInZone: false });
      expect(after).toEqual(s);
    });
  });

  describe('cancel + reset', () => {
    it('cancel mid-game → outcome reflects current hits', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      s = reduce(s, { type: 'cancel' });
      expect(s.phase).toBe('done');
      // 1 hit of 3 → fail
      expect(s.result?.outcome).toBe('fail');
    });

    it('reset returns to idle', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'medium' } });
      s = reduce(s, { type: 'releaseAttempt', isInZone: true });
      expect(reduce(s, { type: 'reset' })).toEqual(createInitialState());
    });
  });
});
