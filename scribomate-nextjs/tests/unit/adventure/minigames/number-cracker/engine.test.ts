/**
 * Number Cracker — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  computeHints,
  createInitialState,
  generateCode,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/number-cracker/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';
import type { DigitTriple } from '@/lib/services/adventure/minigames/number-cracker/types';

describe('Number Cracker — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy', 6],
      ['medium', 4],
      ['hard', 3],
    ] as const)('returns canonical maxTries for %s', (diff, maxTries) => {
      expect(getDifficultyParams(diff)).toEqual({ maxTries });
    });
  });

  describe('generateCode', () => {
    it('produces 3 digits 0-9', () => {
      const code = generateCode(seededRng(1));
      expect(code).toHaveLength(3);
      code.forEach((d) => {
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(9);
      });
    });

    it('is deterministic with same seed', () => {
      expect(generateCode(seededRng(42))).toEqual(generateCode(seededRng(42)));
    });
  });

  describe('computeHints', () => {
    it('returns "correct" for matching digits', () => {
      const guess: DigitTriple = [1, 2, 3];
      const target: DigitTriple = [1, 2, 3];
      expect(computeHints(guess, target)).toEqual(['correct', 'correct', 'correct']);
    });

    it('returns "higher" when target is higher', () => {
      const guess: DigitTriple = [1, 2, 3];
      const target: DigitTriple = [5, 4, 3];
      expect(computeHints(guess, target)).toEqual(['higher', 'higher', 'correct']);
    });

    it('returns "lower" when target is lower', () => {
      const guess: DigitTriple = [9, 8, 7];
      const target: DigitTriple = [1, 2, 3];
      expect(computeHints(guess, target)).toEqual(['lower', 'lower', 'lower']);
    });

    it('mixes correctly per-digit', () => {
      expect(computeHints([5, 5, 5], [3, 5, 7])).toEqual(['lower', 'correct', 'higher']);
    });
  });

  describe('start action', () => {
    it('transitions to guessing with correct triesLeft', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
      });
      expect(s.phase).toBe('guessing');
      expect(s.triesLeft).toBe(4);
      expect(s.maxTries).toBe(4);
      expect(s.guesses).toEqual([]);
    });

    it('produces deterministic code with same seed', () => {
      const a = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 99 } });
      const b = reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 99 } });
      expect(a.code).toEqual(b.code);
    });
  });

  describe('submitGuess + outcomes', () => {
    function startWithSeed(difficulty: 'easy' | 'medium' | 'hard', seed: number) {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty, seed },
      });
    }

    it('correct guess → success regardless of triesLeft', () => {
      const started = startWithSeed('easy', 1);
      const correct = started.code;
      const s = reduce(started, { type: 'submitGuess', digits: correct });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
      expect(s.result?.metadata?.triesUsed).toBe(1);
    });

    it('records guesses with hints', () => {
      const started = startWithSeed('medium', 1);
      const wrong: DigitTriple = [(started.code[0] + 1) % 10 as 0, started.code[1], started.code[2]];
      const s = reduce(started, { type: 'submitGuess', digits: wrong });
      expect(s.guesses).toHaveLength(1);
      expect(s.guesses[0]?.digits).toEqual(wrong);
      expect(s.guesses[0]?.hints[1]).toBe('correct');
      expect(s.guesses[0]?.hints[2]).toBe('correct');
    });

    it('decrements triesLeft after each guess', () => {
      const started = startWithSeed('hard', 1);
      const wrong: DigitTriple = [9, 9, 9];
      const after = reduce(started, { type: 'submitGuess', digits: wrong });
      expect(after.triesLeft).toBe(started.triesLeft - 1);
    });

    it('tries exhausted with 2 correct → partial', () => {
      let s = startWithSeed('hard', 1);
      // hard has 3 tries. Submit 3 wrong-but-with-2-correct-digits.
      const target = s.code;
      const twoCorrect: DigitTriple = [target[0], target[1], ((target[2] + 1) % 10) as 0];
      for (let i = 0; i < 3; i++) {
        s = reduce(s, { type: 'submitGuess', digits: twoCorrect });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial');
      expect(s.result?.metadata?.correctInputs).toBe(2);
    });

    it('tries exhausted with 0/1 correct → fail', () => {
      let s = startWithSeed('hard', 1);
      // Use a guess that mismatches every digit
      const allWrong: DigitTriple = [
        ((s.code[0] + 1) % 10) as 0,
        ((s.code[1] + 1) % 10) as 0,
        ((s.code[2] + 1) % 10) as 0,
      ];
      for (let i = 0; i < 3; i++) {
        s = reduce(s, { type: 'submitGuess', digits: allWrong });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
      expect(s.result?.metadata?.correctInputs).toBe(0);
    });

    it('ignores guess after game ends', () => {
      let s = startWithSeed('easy', 1);
      s = reduce(s, { type: 'submitGuess', digits: s.code }); // wins
      const after = reduce(s, { type: 'submitGuess', digits: [0, 0, 0] });
      expect(after).toEqual(s); // unchanged
    });
  });

  describe('cancel + reset', () => {
    it('cancel before completion → fail (no correct guesses)', () => {
      const started = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
      });
      const cancelled = reduce(started, { type: 'cancel' });
      expect(cancelled.phase).toBe('done');
      expect(cancelled.result?.outcome).toBe('fail');
    });

    it('cancel with 2 correct in some guess → partial', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
      });
      const target = s.code;
      const twoCorrect: DigitTriple = [target[0], target[1], ((target[2] + 1) % 10) as 0];
      s = reduce(s, { type: 'submitGuess', digits: twoCorrect });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('partial');
    });

    it('reset returns to idle', () => {
      const started = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
      });
      expect(reduce(started, { type: 'reset' })).toEqual(createInitialState());
    });
  });
});
