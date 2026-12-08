/**
 * Circuit Switches — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateTarget,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/circuit-switches/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Circuit Switches — engine', () => {
  describe('difficulty params', () => {
    it('returns canonical params', () => {
      expect(getDifficultyParams('easy').switchCount).toBe(5);
      expect(getDifficultyParams('easy').attempts).toBe(3);
      expect(getDifficultyParams('hard').attempts).toBe(1);
    });
  });

  describe('generateTarget', () => {
    it('returns correct length', () => {
      expect(generateTarget(7, seededRng(1)).length).toBe(7);
    });
    it('is not all-same', () => {
      const target = generateTarget(7, seededRng(1));
      const allSame = target.every((b) => b === target[0]);
      expect(allSame).toBe(false);
    });
    it('deterministic with seed', () => {
      expect(generateTarget(5, seededRng(1))).toEqual(generateTarget(5, seededRng(1)));
    });
  });

  describe('reducer', () => {
    function startEasy() {
      return reduce(createInitialState(), { type: 'start', config: { difficulty: 'easy', seed: 1 } });
    }

    it('start initialises playing', () => {
      const s = startEasy();
      expect(s.phase).toBe('playing');
      expect(s.switches.length).toBe(5);
      expect(s.switches.every((b) => !b)).toBe(true);
    });

    it('toggle flips a switch', () => {
      let s = startEasy();
      s = reduce(s, { type: 'toggle', index: 0 });
      expect(s.switches[0]).toBe(true);
      s = reduce(s, { type: 'toggle', index: 0 });
      expect(s.switches[0]).toBe(false);
    });

    it('submit with target match → success on 1st try', () => {
      let s = startEasy();
      // Set switches to match target
      const newSwitches = s.target.slice();
      s = { ...s, switches: newSwitches };
      s = reduce(s, { type: 'submit' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
    });

    it('submit wrong then correct → partial', () => {
      let s = startEasy();
      // First submission wrong
      s = reduce(s, { type: 'submit' });
      expect(s.phase).toBe('playing');
      // Now match
      const newSwitches = s.target.slice();
      s = { ...s, switches: newSwitches };
      s = reduce(s, { type: 'submit' });
      expect(s.result?.outcome).toBe('partial');
    });

    it('exhaust attempts without match → fail', () => {
      let s = startEasy();
      for (let i = 0; i < 3; i++) s = reduce(s, { type: 'submit' });
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('fail');
    });
  });
});
