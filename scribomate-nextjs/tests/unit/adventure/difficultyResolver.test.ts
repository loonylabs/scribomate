/**
 * difficultyResolver — code-side decision matrix for DARE / mini-game difficulty.
 *
 * Curve recap (per `difficultyResolver.ts`):
 *   - 7-8, 9-11               → easy across all positions
 *   - 12-13 OR young_adult    → first half easy, second half medium
 *   - novel                   → first half medium, second half hard
 *
 * "First half" cutoff = `position < Math.ceil(total/2)`.
 */
import { describe, it, expect } from 'vitest';
import {
  resolveDifficulty,
  resolveDifficultySequence,
  getMiniGameContentCount,
  formatMiniGameCountHints,
  MINIGAME_CONTENT_COUNTS,
} from '@/lib/services/adventure/difficultyResolver';
import { BookType } from '@/shared/config/book-types.config';

describe('resolveDifficulty', () => {
  describe('young age groups → always easy', () => {
    it('7-8 childrens_book × 5 positions → all easy', () => {
      const seq = resolveDifficultySequence('7-8', BookType.ChildrensBook, 5);
      expect(seq).toEqual(['easy', 'easy', 'easy', 'easy', 'easy']);
    });

    it('9-11 childrens_book × 7 positions → all easy', () => {
      const seq = resolveDifficultySequence('9-11', BookType.ChildrensBook, 7);
      expect(seq).toEqual(['easy', 'easy', 'easy', 'easy', 'easy', 'easy', 'easy']);
    });
  });

  describe('12-13 childrens_book → early easy, late medium', () => {
    it('6 positions → 3 easy + 3 medium', () => {
      const seq = resolveDifficultySequence('12-13', BookType.ChildrensBook, 6);
      expect(seq).toEqual(['easy', 'easy', 'easy', 'medium', 'medium', 'medium']);
    });

    it('9 positions (odd) → 5 easy + 4 medium (ceil-tilt favours easier)', () => {
      const seq = resolveDifficultySequence('12-13', BookType.ChildrensBook, 9);
      expect(seq).toEqual([
        'easy', 'easy', 'easy', 'easy', 'easy',
        'medium', 'medium', 'medium', 'medium',
      ]);
    });
  });

  describe('young_adult → early easy, late medium (same curve as 12-13)', () => {
    it('14+ young_adult × 8 positions → 4 easy + 4 medium', () => {
      const seq = resolveDifficultySequence('14+', BookType.YoungAdult, 8);
      expect(seq).toEqual([
        'easy', 'easy', 'easy', 'easy',
        'medium', 'medium', 'medium', 'medium',
      ]);
    });
  });

  describe('novel → early medium, late hard', () => {
    it('14+ novel × 10 positions → 5 medium + 5 hard', () => {
      const seq = resolveDifficultySequence('14+', BookType.Novel, 10);
      expect(seq).toEqual([
        'medium', 'medium', 'medium', 'medium', 'medium',
        'hard', 'hard', 'hard', 'hard', 'hard',
      ]);
    });

    it('14+ novel × 7 positions (odd) → 4 medium + 3 hard', () => {
      const seq = resolveDifficultySequence('14+', BookType.Novel, 7);
      expect(seq).toEqual([
        'medium', 'medium', 'medium', 'medium',
        'hard', 'hard', 'hard',
      ]);
    });
  });

  describe('edge cases', () => {
    it('total=1 → single early position', () => {
      expect(resolveDifficulty({
        ageGroup: '12-13', bookType: BookType.ChildrensBook, position: 0, total: 1,
      })).toBe('easy');
      expect(resolveDifficulty({
        ageGroup: '14+', bookType: BookType.Novel, position: 0, total: 1,
      })).toBe('medium');
    });

    it('total=3 → 2 early + 1 late (12-13)', () => {
      const seq = resolveDifficultySequence('12-13', BookType.ChildrensBook, 3);
      expect(seq).toEqual(['easy', 'easy', 'medium']);
    });

    it('total=4 → 2 early + 2 late (novel)', () => {
      const seq = resolveDifficultySequence('14+', BookType.Novel, 4);
      expect(seq).toEqual(['medium', 'medium', 'hard', 'hard']);
    });

    it('novel beats targetAgeGroup mapping (novel always overrides age curve)', () => {
      // Even if a novel somehow carried '12-13' (shouldn't normally), bookType wins.
      const seq = resolveDifficultySequence('12-13', BookType.Novel, 4);
      expect(seq).toEqual(['medium', 'medium', 'hard', 'hard']);
    });
  });
});

describe('getMiniGameContentCount', () => {
  it('insult-duel × easy → 3 exchanges', () => {
    expect(getMiniGameContentCount('insult-duel', 'easy')).toEqual({ exchanges: 3 });
  });

  it('insult-duel × medium → 5 exchanges', () => {
    expect(getMiniGameContentCount('insult-duel', 'medium')).toEqual({ exchanges: 5 });
  });

  it('insult-duel × hard → 7 exchanges', () => {
    expect(getMiniGameContentCount('insult-duel', 'hard')).toEqual({ exchanges: 7 });
  });

  it('sequence-puzzle × medium → 5 steps', () => {
    expect(getMiniGameContentCount('sequence-puzzle', 'medium')).toEqual({ steps: 5 });
  });

  it('swipe-judgement × hard → 10 statements', () => {
    expect(getMiniGameContentCount('swipe-judgement', 'hard')).toEqual({ statements: 10 });
  });

  it('reigns-decision × easy → 3 decisions', () => {
    expect(getMiniGameContentCount('reigns-decision', 'easy')).toEqual({ decisions: 3 });
  });

  it('stress-meter × medium → 3 liarIndices', () => {
    expect(getMiniGameContentCount('stress-meter', 'medium')).toEqual({ liarIndices: 3 });
  });

  it('Class A games (simon-says, pendulum-strike, …) return empty count map', () => {
    expect(getMiniGameContentCount('simon-says', 'medium')).toEqual({});
    expect(getMiniGameContentCount('pendulum-strike', 'hard')).toEqual({});
    expect(getMiniGameContentCount('lockbox-dial', 'easy')).toEqual({});
  });

  it('Class C games with fixed-size content return empty (no difficulty scaling)', () => {
    // deduction.distractorTexts is tuple-2 by schema, not difficulty-scaled.
    expect(getMiniGameContentCount('deduction', 'easy')).toEqual({});
    expect(getMiniGameContentCount('voodoo-recipe', 'hard')).toEqual({});
    expect(getMiniGameContentCount('liar-detector', 'medium')).toEqual({});
  });

  it('table values match the documented bands in minigames-guidance prompts', () => {
    // Cross-check: if these drift, the Zod-schema `.min().max()` bounds will
    // accept content the prompt asks for, but the resolver-injected difficulty
    // won't match the LLM-emitted content length anymore.
    expect(MINIGAME_CONTENT_COUNTS['insult-duel']?.exchanges).toEqual({ easy: 3, medium: 5, hard: 7 });
    expect(MINIGAME_CONTENT_COUNTS['sequence-puzzle']?.steps).toEqual({ easy: 4, medium: 5, hard: 6 });
    expect(MINIGAME_CONTENT_COUNTS['swipe-judgement']?.statements).toEqual({ easy: 6, medium: 8, hard: 10 });
    expect(MINIGAME_CONTENT_COUNTS['reigns-decision']?.decisions).toEqual({ easy: 3, medium: 4, hard: 5 });
    expect(MINIGAME_CONTENT_COUNTS['stress-meter']?.liarIndices).toEqual({ easy: 2, medium: 3, hard: 4 });
    expect(MINIGAME_CONTENT_COUNTS['spell-duel']?.exchanges).toEqual({ easy: 3, medium: 5, hard: 7 });
  });
});

describe('formatMiniGameCountHints', () => {
  it('produces a flat string for the LLM with only content-scaled kinds', () => {
    const hint = formatMiniGameCountHints(
      ['simon-says', 'insult-duel', 'sequence-puzzle', 'lockbox-dial', 'reigns-decision'],
      'medium',
    );
    // Class A games (simon-says, lockbox-dial) are omitted because they have
    // no difficulty-scaled content fields.
    expect(hint).toBe('insult-duel→5 exchanges · sequence-puzzle→5 steps · reigns-decision→4 decisions');
  });

  it('returns empty string when no kinds have difficulty-scaled content', () => {
    expect(formatMiniGameCountHints(['simon-says', 'pendulum-strike', 'deduction'], 'easy')).toBe('');
  });

  it('renders different counts per difficulty', () => {
    const easy = formatMiniGameCountHints(['insult-duel'], 'easy');
    const hard = formatMiniGameCountHints(['insult-duel'], 'hard');
    expect(easy).toBe('insult-duel→3 exchanges');
    expect(hard).toBe('insult-duel→7 exchanges');
  });
});
