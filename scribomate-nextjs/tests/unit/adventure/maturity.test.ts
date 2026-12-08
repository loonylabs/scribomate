/**
 * deriveAdventureMaturity — derive the adventure-maturity bracket from
 * a book's bookType + targetAgeGroup.
 *
 * Contract (see src/lib/services/adventure/maturity.ts):
 *   - ChildrensBook + eligible ageGroup → passthrough
 *   - ChildrensBook + too-young ageGroup → null
 *   - ChildrensBook + no ageGroup → null
 *   - YoungAdult / Novel → '14+'
 *   - Missing bookType (legacy) → ChildrensBook fallback (targetAgeGroup-based)
 */
import { describe, it, expect } from 'vitest';
import { deriveAdventureMaturity } from '@/lib/services/adventure/maturity';
import { BookType } from '@/shared/config/book-types.config';

describe('deriveAdventureMaturity', () => {
  describe('ChildrensBook', () => {
    it.each([
      ['7-8'],
      ['9-11'],
      ['12-13'],
    ])('passes through eligible targetAgeGroup %s', (ageGroup) => {
      expect(
        deriveAdventureMaturity({
          bookType: BookType.ChildrensBook,
          targetAgeGroup: ageGroup,
        }),
      ).toBe(ageGroup);
    });

    it.each([
      ['2-3'],
      ['4-6'],
    ])('returns null for too-young targetAgeGroup %s', (ageGroup) => {
      expect(
        deriveAdventureMaturity({
          bookType: BookType.ChildrensBook,
          targetAgeGroup: ageGroup,
        }),
      ).toBeNull();
    });

    it('returns null for missing targetAgeGroup', () => {
      expect(
        deriveAdventureMaturity({ bookType: BookType.ChildrensBook }),
      ).toBeNull();
    });

    it('returns null for null targetAgeGroup', () => {
      expect(
        deriveAdventureMaturity({
          bookType: BookType.ChildrensBook,
          targetAgeGroup: null,
        }),
      ).toBeNull();
    });

    it('returns null for unknown ageGroup string', () => {
      expect(
        deriveAdventureMaturity({
          bookType: BookType.ChildrensBook,
          targetAgeGroup: 'banana',
        }),
      ).toBeNull();
    });
  });

  describe('non-ChildrensBook bookTypes → 14+', () => {
    it.each([
      [BookType.YoungAdult],
      [BookType.Novel],
    ])('maps %s to 14+', (bookType) => {
      expect(deriveAdventureMaturity({ bookType })).toBe('14+');
    });

    it('14+ overrides any targetAgeGroup on non-ChildrensBook', () => {
      // A YA book with a stray targetAgeGroup field must still resolve to 14+
      // (the field is conceptually ChildrensBook-only, but we defend the
      // contract regardless).
      expect(
        deriveAdventureMaturity({
          bookType: BookType.YoungAdult,
          targetAgeGroup: '9-11',
        }),
      ).toBe('14+');
    });
  });

  describe('legacy / edge cases', () => {
    it('missing bookType falls back to ChildrensBook semantics', () => {
      expect(
        deriveAdventureMaturity({ targetAgeGroup: '9-11' }),
      ).toBe('9-11');
      expect(
        deriveAdventureMaturity({ targetAgeGroup: '4-6' }),
      ).toBeNull();
    });

    it('completely empty input returns null', () => {
      expect(deriveAdventureMaturity({})).toBeNull();
    });

    it('unknown bookType string treated as non-ChildrensBook (→ 14+)', () => {
      // Defensive: if the DB ever carries an unexpected bookType,
      // the caller still gets a usable maturity bracket so adventure
      // mode doesn't crash on a book that's clearly adult-oriented.
      expect(
        deriveAdventureMaturity({ bookType: 'erotic_novel' }),
      ).toBe('14+');
    });
  });
});
