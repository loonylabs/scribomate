/**
 * Wire Fix — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateTargetMapping,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/wire-fix/engine';
import type { ConnectionFinal, WireIndex } from '@/lib/services/adventure/minigames/wire-fix/types';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Wire Fix — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { maxAttempts: 6, timeLimitMs: 80_000 }],
      ['medium', { maxAttempts: 5, timeLimitMs: 65_000 }],
      ['hard',   { maxAttempts: 4, timeLimitMs: 50_000 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('generateTargetMapping', () => {
    it('produces a valid 4-element permutation of [0,1,2,3]', () => {
      const m = generateTargetMapping(seededRng(1));
      const sorted = [...m].sort();
      expect(sorted).toEqual([0, 1, 2, 3]);
    });

    it('never returns identity [0,1,2,3]', () => {
      // Try a bunch of seeds — identity is excluded
      for (let seed = 0; seed < 50; seed++) {
        const m = generateTargetMapping(seededRng(seed));
        expect(m).not.toEqual([0, 1, 2, 3]);
      }
    });

    it('is deterministic with same seed', () => {
      expect(generateTargetMapping(seededRng(42))).toEqual(generateTargetMapping(seededRng(42)));
    });
  });

  describe('start action', () => {
    it('transitions to connecting with correct attemptsLeft + all-null currentConnections', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
      });
      expect(s.phase).toBe('connecting');
      expect(s.attemptsLeft).toBe(5);
      expect(s.currentConnections).toEqual([null, null, null, null]);
    });
  });

  describe('connect / disconnect', () => {
    function started() {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
    }

    it('connect sets a wire→socket mapping', () => {
      const s = reduce(started(), { type: 'connect', wireIndex: 0, socketIndex: 2 });
      expect(s.currentConnections).toEqual([2, null, null, null]);
    });

    it('connect-on-occupied-socket disconnects the prior wire', () => {
      let s = started();
      s = reduce(s, { type: 'connect', wireIndex: 0, socketIndex: 2 });
      s = reduce(s, { type: 'connect', wireIndex: 1, socketIndex: 2 });
      expect(s.currentConnections).toEqual([null, 2, null, null]);
    });

    it('disconnect clears the wire', () => {
      let s = started();
      s = reduce(s, { type: 'connect', wireIndex: 0, socketIndex: 1 });
      s = reduce(s, { type: 'disconnect', wireIndex: 0 });
      expect(s.currentConnections[0]).toBeNull();
    });
  });

  describe('submit + outcomes', () => {
    function startWith(seed: number, difficulty: 'easy' | 'medium' | 'hard' = 'medium') {
      return reduce(createInitialState(), { type: 'start', config: { difficulty, seed } });
    }

    function connectAll(s: ReturnType<typeof startWith>, mapping: ConnectionFinal) {
      let cur = s;
      for (let i = 0; i < 4; i++) {
        cur = reduce(cur, { type: 'connect', wireIndex: i as WireIndex, socketIndex: mapping[i] });
      }
      return cur;
    }

    it('rejects submit when not all wires connected', () => {
      let s = startWith(1);
      s = reduce(s, { type: 'connect', wireIndex: 0, socketIndex: 1 });
      s = reduce(s, { type: 'submit' });
      expect(s.attempts).toHaveLength(0);
      expect(s.phase).toBe('connecting');
    });

    it('submitting the correct permutation → success', () => {
      let s = startWith(1);
      s = connectAll(s, s.targetMapping);
      s = reduce(s, { type: 'submit' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('resets currentConnections after wrong submit', () => {
      let s = startWith(1);
      // Swap positions 0 and 1 → guaranteed wrong (target is non-identity, so swap differs)
      const wrong: ConnectionFinal = [
        s.targetMapping[1],
        s.targetMapping[0],
        s.targetMapping[2],
        s.targetMapping[3],
      ];
      // If by coincidence this still equals target, swap a different pair
      const guess: ConnectionFinal =
        wrong[0] === s.targetMapping[0] && wrong[1] === s.targetMapping[1]
          ? [s.targetMapping[0], s.targetMapping[1], s.targetMapping[3], s.targetMapping[2]]
          : wrong;
      s = connectAll(s, guess);
      s = reduce(s, { type: 'submit' });
      expect(s.attempts).toHaveLength(1);
      expect(s.currentConnections).toEqual([null, null, null, null]);
    });

    it('exhausting attempts with 1-of-4 best → partial', () => {
      let s = startWith(1, 'hard'); // 4 attempts
      // Cyclic shift of the last 3 positions → wire 0 correct, wires 1-3 wrong.
      const oneCorrect: ConnectionFinal = [
        s.targetMapping[0],
        s.targetMapping[2],
        s.targetMapping[3],
        s.targetMapping[1],
      ];
      for (let i = 0; i < 4; i++) {
        s = connectAll(s, oneCorrect);
        s = reduce(s, { type: 'submit' });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial');
      expect(s.maxCorrectEver).toBe(1);
    });

    it('exhausting attempts with 0-of-4 (cyclic) → fail', () => {
      let s = startWith(1, 'hard'); // 4 attempts
      // Cyclic shift of target by 1 position → 0 correct in any-length perm
      const zeroCorrect: ConnectionFinal = [
        s.targetMapping[1],
        s.targetMapping[2],
        s.targetMapping[3],
        s.targetMapping[0],
      ];
      for (let i = 0; i < 4; i++) {
        s = connectAll(s, zeroCorrect);
        s = reduce(s, { type: 'submit' });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
      expect(s.maxCorrectEver).toBe(0);
    });
  });

  describe('cancel', () => {
    it('cancel before any submit → fail (maxCorrectEver=0)', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      const c = reduce(s, { type: 'cancel' });
      expect(c.phase).toBe('done');
      expect(c.result?.outcome).toBe('fail');
    });
  });

  describe('timeout', () => {
    it('timeout before any submit → fail (same as cancel)', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      const t = reduce(s, { type: 'timeout' });
      expect(t.phase).toBe('done');
      expect(t.result?.outcome).toBe('fail');
    });

    it('timeout after partial progress → partial (uses maxCorrectEver)', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      // Submit one wrong attempt where exactly 1 wire is right (pos 0 fixed, shuffle rest).
      const oneCorrect: [0|1|2|3, 0|1|2|3, 0|1|2|3, 0|1|2|3] = [
        s.targetMapping[0],
        s.targetMapping[2],
        s.targetMapping[3],
        s.targetMapping[1],
      ];
      for (let i = 0; i < 4; i++) {
        s = reduce(s, { type: 'connect', wireIndex: i as 0|1|2|3, socketIndex: oneCorrect[i] });
      }
      s = reduce(s, { type: 'submit' });
      s = reduce(s, { type: 'timeout' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial');
    });

    it('timeout after done is a no-op', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      // Submit the correct mapping to reach 'done' with success.
      for (let i = 0; i < 4; i++) {
        s = reduce(s, { type: 'connect', wireIndex: i as 0|1|2|3, socketIndex: s.targetMapping[i] });
      }
      s = reduce(s, { type: 'submit' });
      const before = s;
      const after = reduce(s, { type: 'timeout' });
      expect(after).toEqual(before);
    });
  });

  describe('reset', () => {
    it('returns to idle', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
      s = reduce(s, { type: 'connect', wireIndex: 0, socketIndex: 1 });
      expect(reduce(s, { type: 'reset' })).toEqual(createInitialState());
    });
  });
});
