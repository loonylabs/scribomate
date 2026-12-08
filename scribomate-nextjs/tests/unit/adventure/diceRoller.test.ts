/**
 * diceRoller — seed-determinism + difficulty-band correctness.
 */
import { describe, it, expect } from 'vitest';
import { roll, levelFor, seededRng } from '@/lib/services/adventure/diceRoller';

describe('diceRoller', () => {
  describe('levelFor — band thresholds', () => {
    it('easy: 1=fail, 2-3=partial, 4-6=success', () => {
      expect(levelFor(1, 'easy')).toBe('fail');
      expect(levelFor(2, 'easy')).toBe('partial');
      expect(levelFor(3, 'easy')).toBe('partial');
      expect(levelFor(4, 'easy')).toBe('success');
      expect(levelFor(5, 'easy')).toBe('success');
      expect(levelFor(6, 'easy')).toBe('success');
    });

    it('medium: 1-2=fail, 3-4=partial, 5-6=success', () => {
      expect(levelFor(1, 'medium')).toBe('fail');
      expect(levelFor(2, 'medium')).toBe('fail');
      expect(levelFor(3, 'medium')).toBe('partial');
      expect(levelFor(4, 'medium')).toBe('partial');
      expect(levelFor(5, 'medium')).toBe('success');
      expect(levelFor(6, 'medium')).toBe('success');
    });

    it('hard: 1-3=fail, 4-5=partial, 6=success', () => {
      expect(levelFor(1, 'hard')).toBe('fail');
      expect(levelFor(3, 'hard')).toBe('fail');
      expect(levelFor(4, 'hard')).toBe('partial');
      expect(levelFor(5, 'hard')).toBe('partial');
      expect(levelFor(6, 'hard')).toBe('success');
    });
  });

  describe('roll — seed determinism', () => {
    it('produces identical results for identical seed', () => {
      const rngA = seededRng(12345);
      const rngB = seededRng(12345);
      for (let i = 0; i < 50; i++) {
        const a = roll('medium', rngA);
        const b = roll('medium', rngB);
        expect(a).toEqual(b);
      }
    });

    it('diverges with different seeds', () => {
      const rngA = seededRng(1);
      const rngB = seededRng(2);
      const sumA = Array.from({ length: 100 }, () => roll('medium', rngA).raw).reduce((s, v) => s + v, 0);
      const sumB = Array.from({ length: 100 }, () => roll('medium', rngB).raw).reduce((s, v) => s + v, 0);
      expect(sumA).not.toBe(sumB);
    });

    it('raw is always 1-6', () => {
      const rng = seededRng(9999);
      for (let i = 0; i < 500; i++) {
        const r = roll('medium', rng);
        expect(r.raw).toBeGreaterThanOrEqual(1);
        expect(r.raw).toBeLessThanOrEqual(6);
      }
    });
  });
});
