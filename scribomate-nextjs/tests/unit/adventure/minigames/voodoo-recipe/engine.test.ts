/**
 * Voodoo Recipe — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/voodoo-recipe/engine';

const CORRECT: [string, string, string] = ['c1', 'c2', 'c3'];
const DISTRACTORS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'];

describe('Voodoo Recipe — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy', 5],
      ['medium', 7],
      ['hard', 9],
    ] as const)('returns canonical candidateCount for %s', (diff, count) => {
      expect(getDifficultyParams(diff)).toEqual({ candidateCount: count });
    });
  });

  describe('start', () => {
    it('builds candidates set with correct count (easy=5)', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      });
      expect(s.phase).toBe('choosing');
      expect(s.candidateItemIds).toHaveLength(5);
      // All correct ids should be present
      for (const id of CORRECT) expect(s.candidateItemIds).toContain(id);
    });

    it('hard requires more distractors (9 candidates = 3 correct + 6 distractors)', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'hard', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS, // 7 available
      });
      expect(s.candidateItemIds).toHaveLength(9);
    });

    it('is deterministic with same seed', () => {
      const args = {
        type: 'start' as const,
        config: { difficulty: 'medium' as const, seed: 42 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      };
      const a = reduce(createInitialState(), args);
      const b = reduce(createInitialState(), args);
      expect(a.candidateItemIds).toEqual(b.candidateItemIds);
    });

    it('deduplicates ids that appear in both correct + distractor lists', () => {
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: ['c1', 'c2', 'd1', 'd2', 'd3'], // c1/c2 are correct, must be filtered
      });
      // All ids unique
      expect(new Set(s.candidateItemIds).size).toBe(s.candidateItemIds.length);
    });
  });

  describe('toggleItem', () => {
    function started() {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      });
    }

    it('selects an item', () => {
      let s = started();
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      expect(s.selectedItemIds).toEqual(['c1']);
    });

    it('deselects an already-selected item', () => {
      let s = started();
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      expect(s.selectedItemIds).toEqual([]);
    });

    it('rejects 4th selection (max 3)', () => {
      let s = started();
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      s = reduce(s, { type: 'toggleItem', itemId: 'c2' });
      s = reduce(s, { type: 'toggleItem', itemId: 'c3' });
      const before = s.selectedItemIds;
      s = reduce(s, { type: 'toggleItem', itemId: 'd1' });
      // Only succeeds if d1 is in candidates; if not it's already a no-op.
      // Use the first non-correct item from the candidate set.
      const nonCorrect = s.candidateItemIds.find((id) => !CORRECT.includes(id))!;
      const after = reduce(s, { type: 'toggleItem', itemId: nonCorrect });
      expect(after.selectedItemIds.length).toBe(3); // still 3, no 4th added
      expect(after.selectedItemIds).toEqual(before);
    });

    it('rejects toggle of non-candidate id', () => {
      let s = started();
      const before = s.selectedItemIds;
      s = reduce(s, { type: 'toggleItem', itemId: 'unknown_id' });
      expect(s.selectedItemIds).toEqual(before);
    });
  });

  describe('submit', () => {
    function started() {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      });
    }

    it('rejects submit with fewer than 3 selections', () => {
      let s = started();
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      s = reduce(s, { type: 'toggleItem', itemId: 'c2' });
      const after = reduce(s, { type: 'submit' });
      expect(after.phase).toBe('choosing');
    });

    it('submitting all 3 correct → success', () => {
      let s = started();
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      s = reduce(s, { type: 'toggleItem', itemId: 'c2' });
      s = reduce(s, { type: 'toggleItem', itemId: 'c3' });
      s = reduce(s, { type: 'submit' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('submitting 2 correct + 1 wrong → partial', () => {
      let s = started();
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      s = reduce(s, { type: 'toggleItem', itemId: 'c2' });
      const wrong = s.candidateItemIds.find((id) => !CORRECT.includes(id))!;
      s = reduce(s, { type: 'toggleItem', itemId: wrong });
      s = reduce(s, { type: 'submit' });
      expect(s.result?.outcome).toBe('partial');
    });

    it('submitting 0 correct → fail', () => {
      // Use medium difficulty to ensure 4 distractors are available (need 3 wrong)
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      });
      const wrongs = s.candidateItemIds.filter((id) => !CORRECT.includes(id)).slice(0, 3);
      for (const id of wrongs) {
        s = reduce(s, { type: 'toggleItem', itemId: id });
      }
      s = reduce(s, { type: 'submit' });
      expect(s.result?.outcome).toBe('fail');
    });
  });

  describe('cancel + reset', () => {
    it('cancel uses current selection for outcome', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      });
      s = reduce(s, { type: 'toggleItem', itemId: 'c1' });
      s = reduce(s, { type: 'cancel' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('partial'); // 1 correct
    });

    it('cancel with no selection → fail', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      });
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('fail');
    });

    it('reset returns to idle', () => {
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 1 },
        correctItemIds: CORRECT,
        distractorItemIds: DISTRACTORS,
      });
      expect(reduce(s, { type: 'reset' })).toEqual(createInitialState());
    });
  });
});
