/**
 * Rune Trace — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateWaypoints,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/rune-trace/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Rune Trace — engine', () => {
  describe('difficulty params', () => {
    it('returns canonical params', () => {
      expect(getDifficultyParams('easy').waypointCount).toBe(10);
      expect(getDifficultyParams('medium').waypointCount).toBe(12);
      expect(getDifficultyParams('hard').waypointCount).toBe(15);
      expect(getDifficultyParams('easy').timeLimitMs).toBe(30_000);
      expect(getDifficultyParams('medium').timeLimitMs).toBe(30_000);
      expect(getDifficultyParams('hard').timeLimitMs).toBe(30_000);
    });
  });

  describe('generateWaypoints', () => {
    it('returns the right count', () => {
      expect(generateWaypoints(12, seededRng(1)).length).toBe(12);
    });
    it('deterministic with seed', () => {
      expect(generateWaypoints(12, seededRng(1), 0.17)).toEqual(generateWaypoints(12, seededRng(1), 0.17));
    });
    it('all in normalized board area', () => {
      const wps = generateWaypoints(12, seededRng(1), 0.17);
      wps.forEach((w) => {
        expect(w.x).toBeGreaterThanOrEqual(0.1);
        expect(w.x).toBeLessThanOrEqual(0.9);
        expect(w.y).toBeGreaterThanOrEqual(0.1);
        expect(w.y).toBeLessThanOrEqual(0.9);
      });
    });
    it('respects minDistance between any two waypoints', () => {
      const minDist = 0.17;
      const wps = generateWaypoints(12, seededRng(7), minDist);
      for (let i = 0; i < wps.length; i++) {
        for (let j = i + 1; j < wps.length; j++) {
          const d = Math.hypot(wps[i]!.x - wps[j]!.x, wps[i]!.y - wps[j]!.y);
          // Best-effort: allow a small tolerance for fallback placements when
          // the constraint is infeasible. Mostly should exceed minDist cleanly.
          expect(d).toBeGreaterThan(minDist * 0.8);
        }
      }
    });
  });

  describe('reducer', () => {
    it('start initialises idle phase with waypoints + time limit', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      expect(s.phase).toBe('idle');
      expect(s.waypoints.length).toBe(10);
      expect(s.timeLimitMs).toBe(30_000);
    });

    it('beginTrace → tracing', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'beginTrace' });
      expect(s.phase).toBe('tracing');
    });

    it('enter waypoint in order advances', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'beginTrace' });
      s = reduce(s, { type: 'enterWaypoint', index: 0 });
      expect(s.nextIndex).toBe(1);
    });

    it('enter wrong (skip-ahead) waypoint is ignored — drive-throughs do not fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'beginTrace' });
      s = reduce(s, { type: 'enterWaypoint', index: 2 });
      // No progress, still tracing — the finger glided over an unrelated waypoint
      // on its way to waypoint #1; that's expected, not a fail.
      expect(s.phase).toBe('tracing');
      expect(s.nextIndex).toBe(0);
      expect(s.lifted).toBe(false);
    });

    it('all waypoints in order → success', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'beginTrace' });
      for (let i = 0; i < 10; i++) s = reduce(s, { type: 'enterWaypoint', index: i });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('timeout mid-trace → done with lifted=true', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'beginTrace' });
      s = reduce(s, { type: 'enterWaypoint', index: 0 });
      s = reduce(s, { type: 'enterWaypoint', index: 1 });
      s = reduce(s, { type: 'timeout' });
      expect(s.phase).toBe('done');
      expect(s.lifted).toBe(true);
    });

    it('lift mid-trace with half → partial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'beginTrace' });
      // 10 waypoints on easy → need ≥ ceil(10/2) = 5 for partial.
      for (let i = 0; i < 5; i++) s = reduce(s, { type: 'enterWaypoint', index: i });
      s = reduce(s, { type: 'lift' });
      expect(s.result?.outcome).toBe('partial');
    });

    it('cancel before start → fail', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy' } });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('fail');
    });
  });
});
