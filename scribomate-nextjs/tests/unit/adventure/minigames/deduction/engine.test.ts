/**
 * Deduction — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/deduction/engine';
import type { LocaleString } from '@/shared/types/adventure.types';

const CORRECT: LocaleString = { de: 'Wahre Aussage', en: 'True statement' };
const D1: LocaleString = { de: 'Falsch 1', en: 'False 1' };
const D2: LocaleString = { de: 'Falsch 2', en: 'False 2' };

describe('Deduction — engine', () => {
  describe('difficulty params', () => {
    it('easy has no time limit', () => {
      expect(getDifficultyParams('easy').timeLimitMs).toBeNull();
    });
    it('medium = 30s', () => {
      expect(getDifficultyParams('medium').timeLimitMs).toBe(30_000);
    });
    it('hard = 15s', () => {
      expect(getDifficultyParams('hard').timeLimitMs).toBe(15_000);
    });
  });

  describe('start action', () => {
    it('transitions to choosing with 3 options shuffled', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctFactText: CORRECT,
        distractorTexts: [D1, D2],
      });
      expect(s.phase).toBe('choosing');
      expect(s.options).toHaveLength(3);
      // All three texts present (just shuffled)
      const texts = s.options.map((o) => o.de);
      expect(texts.sort()).toEqual(['Falsch 1', 'Falsch 2', 'Wahre Aussage']);
    });

    it('correctIndex points at the CORRECT text', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 5 },
        correctFactText: CORRECT,
        distractorTexts: [D1, D2],
      });
      expect(s.options[s.correctIndex]).toEqual(CORRECT);
    });

    it('is deterministic with same seed', () => {
      const args = {
        type: 'start' as const,
        config: { difficulty: 'easy' as const, seed: 42 },
        correctFactText: CORRECT,
        distractorTexts: [D1, D2] as [LocaleString, LocaleString],
      };
      const a = reduce(createInitialState(), args);
      const b = reduce(createInitialState(), args);
      expect(a.options).toEqual(b.options);
      expect(a.correctIndex).toBe(b.correctIndex);
    });
  });

  describe('selectOption', () => {
    function started(seed = 1) {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed },
        correctFactText: CORRECT,
        distractorTexts: [D1, D2],
      });
    }

    it('selecting the correct index → success', () => {
      const s = started(1);
      const after = reduce(s, { type: 'selectOption', index: s.correctIndex });
      expect(after.phase).toBe('done');
      expect(after.result?.outcome).toBe('success');
      expect(after.selectedIndex).toBe(s.correctIndex);
    });

    it('selecting any wrong index → fail', () => {
      const s = started(1);
      const wrong = ((s.correctIndex + 1) % 3) as 0 | 1 | 2;
      const after = reduce(s, { type: 'selectOption', index: wrong });
      expect(after.phase).toBe('done');
      expect(after.result?.outcome).toBe('fail');
      expect(after.selectedIndex).toBe(wrong);
    });

    it('ignores selection after game ends', () => {
      let s = started(1);
      s = reduce(s, { type: 'selectOption', index: s.correctIndex });
      const after = reduce(s, { type: 'selectOption', index: 0 });
      expect(after).toEqual(s);
    });
  });

  describe('timeout + cancel', () => {
    function started() {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
        correctFactText: CORRECT,
        distractorTexts: [D1, D2],
      });
    }

    it('timeout before selection → fail', () => {
      const s = reduce(started(), { type: 'timeout' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('cancel before selection → fail', () => {
      const s = reduce(started(), { type: 'cancel' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('timeout after done is a no-op', () => {
      let s = started();
      s = reduce(s, { type: 'selectOption', index: s.correctIndex });
      const before = { ...s };
      const after = reduce(s, { type: 'timeout' });
      expect(after).toEqual(before);
    });
  });

  describe('reset', () => {
    it('returns to idle', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctFactText: CORRECT,
        distractorTexts: [D1, D2],
      });
      s = reduce(s, { type: 'selectOption', index: 0 });
      expect(reduce(s, { type: 'reset' })).toEqual(createInitialState());
    });
  });
});
