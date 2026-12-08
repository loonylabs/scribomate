/**
 * Whisper Listen — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generatePattern,
  getDifficultyParams,
  patternsEqual,
  reduce,
} from '@/lib/services/adventure/minigames/whisper-listen/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Whisper Listen — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { patternLength: 5, candidateCount: 3, rounds: 3 }],
      ['medium', { patternLength: 6, candidateCount: 4, rounds: 4 }],
      ['hard',   { patternLength: 8, candidateCount: 4, rounds: 5 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('generatePattern', () => {
    it('returns correct length', () => {
      expect(generatePattern(7, seededRng(1)).bars.length).toBe(7);
    });
    it('deterministic with seed', () => {
      expect(generatePattern(5, seededRng(1))).toEqual(generatePattern(5, seededRng(1)));
    });
  });

  describe('patternsEqual', () => {
    it('matches identical', () => {
      expect(patternsEqual({ bars: [0.1, 0.2] }, { bars: [0.1, 0.2] })).toBe(true);
    });
    it('rejects different', () => {
      expect(patternsEqual({ bars: [0.1, 0.2] }, { bars: [0.2, 0.1] })).toBe(false);
    });
  });

  describe('reducer', () => {
    function startEasy() {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
    }

    it('start initialises watching', () => {
      const s = startEasy();
      expect(s.phase).toBe('watching');
      expect(s.patterns.length).toBe(3);
      expect(s.candidates[0]?.length).toBe(3);
    });

    it('medium offers 4 candidates per round', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'medium', seed: 1 } });
      expect(s.patterns.length).toBe(4);
      expect(s.candidates[0]?.length).toBe(4);
    });

    it('hard offers 4 candidates per round across 5 rounds', () => {
      const s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard', seed: 1 } });
      expect(s.patterns.length).toBe(5);
      expect(s.candidates[0]?.length).toBe(4);
    });

    it('finishedWatching → picking', () => {
      let s = startEasy();
      s = reduce(s, { type: 'finishedWatching' });
      expect(s.phase).toBe('picking');
    });

    it('all correct across all rounds → success', () => {
      let s = startEasy(); // 3 rounds
      for (let r = 0; r < 3; r++) {
        s = reduce(s, { type: 'finishedWatching' });
        s = reduce(s, { type: 'pick', index: s.correctIndices[r]! });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('all wrong across all rounds → fail', () => {
      let s = startEasy();
      for (let r = 0; r < 3; r++) {
        s = reduce(s, { type: 'finishedWatching' });
        const wrong = (s.correctIndices[r]! + 1) % s.candidates[r]!.length;
        s = reduce(s, { type: 'pick', index: wrong });
      }
      expect(s.result?.outcome).toBe('fail');
    });

    it('hard 5-round: 3/5 correct → partial', () => {
      let s = reduce(createInitialState(), { type: 'start', config: { difficulty: 'hard', seed: 1 } });
      // rounds 0-2: correct
      for (let r = 0; r < 3; r++) {
        s = reduce(s, { type: 'finishedWatching' });
        s = reduce(s, { type: 'pick', index: s.correctIndices[r]! });
      }
      // rounds 3-4: wrong
      for (let r = 3; r < 5; r++) {
        s = reduce(s, { type: 'finishedWatching' });
        const wrong = (s.correctIndices[r]! + 1) % s.candidates[r]!.length;
        s = reduce(s, { type: 'pick', index: wrong });
      }
      expect(s.result?.outcome).toBe('partial');
    });
  });
});
