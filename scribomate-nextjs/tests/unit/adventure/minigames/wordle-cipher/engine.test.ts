/**
 * Wordle Cipher — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  computeFeedback,
  createInitialState,
  getDifficultyParams,
  pickWord,
  reduce,
} from '@/lib/services/adventure/minigames/wordle-cipher/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Wordle Cipher — engine', () => {
  describe('difficulty params', () => {
    it('returns canonical params', () => {
      expect(getDifficultyParams('easy').triesPerWord).toBe(6);
      expect(getDifficultyParams('medium').triesPerWord).toBe(5);
      expect(getDifficultyParams('hard').triesPerWord).toBe(4);
    });
  });

  describe('computeFeedback', () => {
    it('all green on exact match', () => {
      expect(computeFeedback('stars', 'stars')).toEqual(['green', 'green', 'green', 'green', 'green']);
    });
    it('all gray on no overlap', () => {
      expect(computeFeedback('abcde', 'fghij')).toEqual(['gray', 'gray', 'gray', 'gray', 'gray']);
    });
    it('yellow for misplaced letter', () => {
      // target=stars, guess=tools: t(yellow at 0)+o(gray)+o(gray)+l(gray)+s(green at 4)
      // 'stars'[4]='s' so guess[4]='s' is green (correct position).
      const fb = computeFeedback('tools', 'stars');
      expect(fb[0]).toBe('yellow'); // t at pos 0 in guess but pos 1 in target
      expect(fb[4]).toBe('green'); // s at pos 4 matches stars[4]
    });
    it('handles duplicate letters', () => {
      // target=apple, guess=allay: a=green, l=yellow (one l in apple), l=gray (used),
      // a=gray (a used), y=gray
      const fb = computeFeedback('allay', 'apple');
      expect(fb[0]).toBe('green'); // first a matches
      expect(fb[1]).toBe('yellow'); // l elsewhere
      expect(fb[2]).toBe('gray'); // second l no second l in target
    });
  });

  describe('pickWord', () => {
    it('returns a 5-letter word', () => {
      const w = pickWord('en', seededRng(1));
      expect(w.length).toBe(5);
    });
    it('deterministic with seed', () => {
      expect(pickWord('en', seededRng(1))).toBe(pickWord('en', seededRng(1)));
    });
  });

  describe('reducer', () => {
    function startEasy(seed = 1) {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', locale: 'en', seed } });
    }

    it('start initialises guessing with a target', () => {
      const s = startEasy();
      expect(s.phase).toBe('guessing');
      expect(s.target.length).toBe(5);
    });

    it('correct guess in 1 try → success', () => {
      let s = startEasy();
      s = reduce(s, { type: 'guess', word: s.target });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('correct guess in 3 tries → partial', () => {
      let s = startEasy();
      s = reduce(s, { type: 'guess', word: 'abcde' });
      s = reduce(s, { type: 'guess', word: 'fghij' });
      s = reduce(s, { type: 'guess', word: s.target });
      expect(s.result?.outcome).toBe('partial');
    });

    it('exhaust tries → fail', () => {
      let s = startEasy();
      for (let i = 0; i < 6; i++) s = reduce(s, { type: 'guess', word: 'abcde' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });
  });
});
