import { describe, it, expect } from 'vitest';
import { snapToWordBoundary } from '@/lib/voice/wordBoundary';

describe('snapToWordBoundary', () => {
  describe('right-edge snapping (end of word, punctuation attached)', () => {
    it('returns the offset unchanged when already on a boundary', () => {
      const text = 'Hallo Welt';
      // Position after 'Hallo' — before the space.
      expect(snapToWordBoundary(text, 5, 'right')).toBe(5);
    });

    it('snaps from inside a word to the nearest word-end', () => {
      const text = 'Hallo Welt';
      // Position 3 is inside "Hallo"; nearest end is 5.
      expect(snapToWordBoundary(text, 3, 'right')).toBe(5);
    });

    it('keeps punctuation attached to the preceding word', () => {
      const text = 'Hallo, Welt!';
      // Position 4 is inside "Hallo"; boundary should land AFTER the comma (6).
      expect(snapToWordBoundary(text, 4, 'right')).toBe(6);
    });

    it('snaps to the end of "Welt!" keeping the "!" attached', () => {
      const text = 'Hallo, Welt!';
      // Position 10 is inside "Welt"; end-of-word with "!" attached is 12.
      expect(snapToWordBoundary(text, 10, 'right')).toBe(12);
    });

    it('handles German umlauts', () => {
      const text = 'Über Städte';
      // "Über" ends at 4. Position 2 inside should snap to 4.
      expect(snapToWordBoundary(text, 2, 'right')).toBe(4);
    });

    it('snaps to text end when near the final word', () => {
      const text = 'Ende.';
      // Position 3 inside "Ende" should go to 5 (end of text, punctuation attached).
      expect(snapToWordBoundary(text, 3, 'right')).toBe(5);
    });

    it('returns clamped offset when no boundary within maxDistance', () => {
      const text = 'SupercalifragilisticexpialidociousWord';
      // Request snap deep inside the 38-char word with tiny maxDistance.
      const result = snapToWordBoundary(text, 20, 'right', 2);
      // Should return the clamped offset unchanged (fallback).
      expect(result).toBe(20);
    });
  });

  describe('left-edge snapping (start of word)', () => {
    it('snaps to the start of the next word', () => {
      const text = 'Hallo Welt';
      // Position 5 is the space; start-of-word is 6.
      expect(snapToWordBoundary(text, 5, 'left')).toBe(6);
    });

    it('returns 0 when already at text start', () => {
      const text = 'Hallo';
      expect(snapToWordBoundary(text, 0, 'left')).toBe(0);
    });

    it('prefers forward scan for left direction (to the next word)', () => {
      const text = 'Ab  cd';
      // Position 3 is in whitespace; forward boundary at 4 (start of "cd").
      expect(snapToWordBoundary(text, 3, 'left')).toBe(4);
    });

    it('handles sentence-start after punctuation', () => {
      const text = 'Ende. Neu anfangen.';
      // Position 5 is the space; start of "Neu" is 6.
      expect(snapToWordBoundary(text, 5, 'left')).toBe(6);
    });
  });

  describe('edge cases', () => {
    it('handles empty text', () => {
      expect(snapToWordBoundary('', 0, 'right')).toBe(0);
    });

    it('clamps negative offsets and snaps to nearest word-end', () => {
      const text = 'Hallo';
      // Negative input → clamped to 0, then scans forward to the end of "Hallo" (5).
      expect(snapToWordBoundary(text, -5, 'right')).toBe(5);
    });

    it('clamps offsets beyond text length', () => {
      const text = 'Hallo';
      expect(snapToWordBoundary(text, 100, 'right')).toBe(5);
    });

    it('respects maxDistance and returns exact offset when no close boundary', () => {
      // All one word, no boundaries within ±3.
      const text = 'abcdefghijklmnop';
      const result = snapToWordBoundary(text, 8, 'right', 3);
      expect(result).toBe(8); // unchanged fallback
    });
  });
});
