/**
 * Simon Says — Engine Tests
 *
 * Pure-logic tests for the reducer. Timing-related transitions
 * (setInterval scheduling) live in the UI component and are covered
 * indirectly via sandbox manual tests.
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateSequence,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/simon-says/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';
import type { SimonSaysButton } from '@/lib/services/adventure/minigames/simon-says/types';

describe('Simon Says — engine', () => {
  describe('getDifficultyParams', () => {
    it.each([
      ['easy',   { sequenceLength: 3, showTimeMs: 900, gapTimeMs: 250 }],
      ['medium', { sequenceLength: 4, showTimeMs: 700, gapTimeMs: 200 }],
      ['hard',   { sequenceLength: 5, showTimeMs: 500, gapTimeMs: 150 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('generateSequence', () => {
    it('produces a sequence of the requested length', () => {
      const seq = generateSequence(5, seededRng(123));
      expect(seq).toHaveLength(5);
    });

    it('is deterministic with the same seed', () => {
      const a = generateSequence(4, seededRng(42));
      const b = generateSequence(4, seededRng(42));
      expect(a).toEqual(b);
    });

    it('uses only the 4 canonical buttons', () => {
      const seq = generateSequence(20, seededRng(7));
      const valid: SimonSaysButton[] = ['red', 'blue', 'green', 'yellow'];
      for (const button of seq) {
        expect(valid).toContain(button);
      }
    });
  });

  describe('createInitialState', () => {
    it('returns idle phase with empty state', () => {
      const s = createInitialState();
      expect(s.phase).toBe('idle');
      expect(s.sequence).toEqual([]);
      expect(s.playerInputs).toEqual([]);
      expect(s.correctCount).toBe(0);
      expect(s.result).toBeNull();
    });
  });

  describe('reduce — start action', () => {
    it('transitions to showing phase with correct-length sequence', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
      });
      expect(s.phase).toBe('showing');
      expect(s.sequence).toHaveLength(4);
      expect(s.showingIndex).toBe(-1);
    });

    it('produces identical sequence for the same seed', () => {
      const a = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'hard', seed: 99 },
      });
      const b = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'hard', seed: 99 },
      });
      expect(a.sequence).toEqual(b.sequence);
    });
  });

  describe('reduce — showing phase transitions', () => {
    const started = reduce(createInitialState(), {
      type: 'start',
      config: { difficulty: 'easy', seed: 1 },
    });

    it('showStep updates showingIndex', () => {
      const s = reduce(started, { type: 'showStep', index: 1 });
      expect(s.showingIndex).toBe(1);
    });

    it('showGap resets showingIndex to -1', () => {
      const lit = reduce(started, { type: 'showStep', index: 0 });
      const gap = reduce(lit, { type: 'showGap' });
      expect(gap.showingIndex).toBe(-1);
    });

    it('beginInput moves to input phase', () => {
      const s = reduce(started, { type: 'beginInput' });
      expect(s.phase).toBe('input');
    });

    it('rejects out-of-range showStep index', () => {
      const s = reduce(started, { type: 'showStep', index: 100 });
      expect(s.showingIndex).toBe(started.showingIndex); // unchanged
    });
  });

  describe('reduce — input phase + outcomes', () => {
    function startAndShowInput(difficulty: 'easy' | 'medium' | 'hard', seed: number) {
      const started = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty, seed },
      });
      return reduce(started, { type: 'beginInput' });
    }

    it('full correct sequence → success', () => {
      let s = startAndShowInput('easy', 1);
      const sequence = s.sequence;
      for (const btn of sequence) {
        s = reduce(s, { type: 'input', button: btn });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
      expect(s.correctCount).toBe(sequence.length);
    });

    it('first wrong with 0 correct → fail', () => {
      let s = startAndShowInput('easy', 1);
      const wrong = wrongButton(s.sequence[0]!);
      s = reduce(s, { type: 'input', button: wrong });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
      expect(s.correctCount).toBe(0);
    });

    it('half-correct then wrong (easy, length 3, 2 correct) → success threshold not met → partial', () => {
      // easy length=3, halfThreshold = ceil(3/2) = 2 → 2 correct = partial
      let s = startAndShowInput('easy', 1);
      s = reduce(s, { type: 'input', button: s.sequence[0]! });
      s = reduce(s, { type: 'input', button: s.sequence[1]! });
      const wrong = wrongButton(s.sequence[2]!);
      s = reduce(s, { type: 'input', button: wrong });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial');
      expect(s.correctCount).toBe(2);
    });

    it('half-correct on hard (length 5, 3 correct then wrong) → partial', () => {
      // hard length=5, halfThreshold = ceil(5/2) = 3 → 3 correct = partial
      let s = startAndShowInput('hard', 3);
      s = reduce(s, { type: 'input', button: s.sequence[0]! });
      s = reduce(s, { type: 'input', button: s.sequence[1]! });
      s = reduce(s, { type: 'input', button: s.sequence[2]! });
      const wrong = wrongButton(s.sequence[3]!);
      s = reduce(s, { type: 'input', button: wrong });
      expect(s.result?.outcome).toBe('partial');
      expect(s.correctCount).toBe(3);
    });

    it('below half-threshold (hard length 5, 2 correct then wrong) → fail', () => {
      let s = startAndShowInput('hard', 3);
      s = reduce(s, { type: 'input', button: s.sequence[0]! });
      s = reduce(s, { type: 'input', button: s.sequence[1]! });
      const wrong = wrongButton(s.sequence[2]!);
      s = reduce(s, { type: 'input', button: wrong });
      expect(s.result?.outcome).toBe('fail');
      expect(s.correctCount).toBe(2);
    });

    it('ignores input outside input phase', () => {
      const started = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
      });
      const s = reduce(started, { type: 'input', button: 'red' });
      // Input during 'showing' phase → state unchanged
      expect(s).toEqual(started);
    });

    it('result metadata captures correctInputs and totalInputs', () => {
      let s = startAndShowInput('easy', 1);
      s = reduce(s, { type: 'input', button: s.sequence[0]! });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.metadata?.correctInputs).toBe(1);
      expect(s.result?.metadata?.totalInputs).toBe(3);
    });
  });

  describe('reduce — cancel + reset', () => {
    it('cancel before completion → done with fail', () => {
      const started = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
      });
      const cancelled = reduce(started, { type: 'cancel' });
      expect(cancelled.phase).toBe('done');
      expect(cancelled.result?.outcome).toBe('fail');
    });

    it('cancel after done is a no-op', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
      });
      s = reduce(s, { type: 'beginInput' });
      for (const btn of s.sequence) {
        s = reduce(s, { type: 'input', button: btn });
      }
      const success = { ...s };
      const cancelled = reduce(s, { type: 'cancel' });
      expect(cancelled).toEqual(success);
    });

    it('reset returns to idle state', () => {
      const started = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
      });
      const reset = reduce(started, { type: 'reset' });
      expect(reset).toEqual(createInitialState());
    });
  });
});

// ============================================================================
// Helpers
// ============================================================================

function wrongButton(correct: SimonSaysButton): SimonSaysButton {
  const all: SimonSaysButton[] = ['red', 'blue', 'green', 'yellow'];
  return all.find((b) => b !== correct)!;
}
