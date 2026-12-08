/**
 * Insult Duel — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/insult-duel/engine';
import type {
  InsultDuelExchange,
} from '@/lib/services/adventure/minigames/insult-duel/types';

function makeExchange(label: string): InsultDuelExchange {
  return {
    insult: { de: `Insult-${label}`, en: `Insult-${label}` },
    correctCounter: { de: `Correct-${label}`, en: `Correct-${label}` },
    distractors: [
      { de: `D1-${label}`, en: `D1-${label}` },
      { de: `D2-${label}`, en: `D2-${label}` },
      { de: `D3-${label}`, en: `D3-${label}` },
    ],
  };
}

describe('Insult Duel — engine', () => {
  describe('difficulty params', () => {
    it('easy: 3 exchanges, 10s', () => {
      expect(getDifficultyParams('easy')).toEqual({ expectedExchanges: 3, timePerExchangeMs: 10_000 });
    });
    it('hard: 7 exchanges, 5s', () => {
      expect(getDifficultyParams('hard')).toEqual({ expectedExchanges: 7, timePerExchangeMs: 5_000 });
    });
  });

  describe('start', () => {
    it('shuffles each exchange into 4 options + tracks correct index', () => {
      const exchanges = [makeExchange('A'), makeExchange('B'), makeExchange('C')];
      const s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', exchanges, seed: 1 },
      });
      expect(s.phase).toBe('exchange');
      expect(s.shuffledOptions).toHaveLength(3);
      // Verify the correct counter is at the tracked index
      for (let i = 0; i < 3; i++) {
        expect(s.shuffledOptions[i]![s.correctIndices[i]!]).toEqual(exchanges[i]!.correctCounter);
      }
    });

    it('is deterministic with same seed', () => {
      const exchanges = [makeExchange('A')];
      const args = {
        type: 'start' as const,
        config: { difficulty: 'easy' as const, exchanges, seed: 42 },
      };
      const a = reduce(createInitialState(), args);
      const b = reduce(createInitialState(), args);
      expect(a.shuffledOptions).toEqual(b.shuffledOptions);
      expect(a.correctIndices).toEqual(b.correctIndices);
    });
  });

  describe('selectOption + advancement', () => {
    function started(numExchanges = 3, seed = 1) {
      const exchanges = Array.from({ length: numExchanges }, (_, i) => makeExchange(String(i)));
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', exchanges, seed },
      });
    }

    it('correct selection increments correctCount + advances', () => {
      let s = started(3);
      const correct = s.correctIndices[0]!;
      s = reduce(s, { type: 'selectOption', index: correct });
      expect(s.correctCount).toBe(1);
      expect(s.currentIndex).toBe(1);
      expect(s.phase).toBe('exchange');
    });

    it('wrong selection does not increment correctCount + advances', () => {
      let s = started(3);
      const wrong = ((s.correctIndices[0]! + 1) % 4) as 0 | 1 | 2 | 3;
      s = reduce(s, { type: 'selectOption', index: wrong });
      expect(s.correctCount).toBe(0);
      expect(s.currentIndex).toBe(1);
    });

    it('all correct → success', () => {
      let s = started(3);
      for (let i = 0; i < 3; i++) {
        const correct = s.correctIndices[i]!;
        s = reduce(s, { type: 'selectOption', index: correct });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('all wrong → fail', () => {
      let s = started(3);
      for (let i = 0; i < 3; i++) {
        const wrong = ((s.correctIndices[i]! + 1) % 4) as 0 | 1 | 2 | 3;
        s = reduce(s, { type: 'selectOption', index: wrong });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });

    it('2-of-3 correct → partial', () => {
      let s = started(3);
      s = reduce(s, { type: 'selectOption', index: s.correctIndices[0]! });
      s = reduce(s, { type: 'selectOption', index: s.correctIndices[1]! });
      const wrong = ((s.correctIndices[2]! + 1) % 4) as 0 | 1 | 2 | 3;
      s = reduce(s, { type: 'selectOption', index: wrong });
      expect(s.result?.outcome).toBe('partial');
    });

    it('1-of-3 correct → fail (below threshold)', () => {
      let s = started(3);
      s = reduce(s, { type: 'selectOption', index: s.correctIndices[0]! });
      const wrong1 = ((s.correctIndices[1]! + 1) % 4) as 0 | 1 | 2 | 3;
      s = reduce(s, { type: 'selectOption', index: wrong1 });
      const wrong2 = ((s.correctIndices[2]! + 1) % 4) as 0 | 1 | 2 | 3;
      s = reduce(s, { type: 'selectOption', index: wrong2 });
      expect(s.result?.outcome).toBe('fail');
    });
  });

  describe('timeoutExchange', () => {
    it('counts as miss + advances', () => {
      const exchanges = [makeExchange('A'), makeExchange('B')];
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', exchanges, seed: 1 },
      });
      s = reduce(s, { type: 'timeoutExchange' });
      expect(s.currentIndex).toBe(1);
      expect(s.correctCount).toBe(0);
      expect(s.selections[0]).toBe(-1);
    });

    it('timeout on last exchange ends the game', () => {
      const exchanges = [makeExchange('A')];
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', exchanges, seed: 1 },
      });
      s = reduce(s, { type: 'timeoutExchange' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });
  });

  describe('cancel + reset', () => {
    it('cancel ends game with current score', () => {
      const exchanges = [makeExchange('A'), makeExchange('B'), makeExchange('C')];
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', exchanges, seed: 1 },
      });
      s = reduce(s, { type: 'selectOption', index: s.correctIndices[0]! });
      s = reduce(s, { type: 'cancel' });
      expect(s.phase).toBe('done');
      // 1/3 → fail
      expect(s.result?.outcome).toBe('fail');
    });

    it('reset returns to idle', () => {
      const exchanges = [makeExchange('A')];
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', exchanges, seed: 1 },
      });
      expect(reduce(s, { type: 'reset' })).toEqual(createInitialState());
    });
  });
});
