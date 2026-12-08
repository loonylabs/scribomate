/**
 * Unit tests for bookMetadata utilities
 *
 * Tests the centralized metadata extraction from book_data JSONB
 */

import { describe, it, expect } from 'vitest';
import {
  extractBookMetadata,
  isMiraCardsBook,
  getBookContinueUrl,
} from '@/lib/utils/bookMetadata';

describe('extractBookMetadata', () => {
  describe('language extraction', () => {
    it('should extract language from book.language field', () => {
      const bookData = { book: { language: 'de' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.language).toBe('de');
    });

    it('should ignore legacy book.bookLanguage field (migrated to book.language)', () => {
      const bookData = { book: { bookLanguage: 'en' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.language).toBeNull();
    });

    it('should return null for missing language', () => {
      const bookData = { book: {} };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.language).toBeNull();
    });

    it('should return null for invalid language value', () => {
      const bookData = { book: { language: 'fr' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.language).toBeNull();
    });
  });

  describe('bookType extraction', () => {
    it('should extract childrens_book type', () => {
      const bookData = { book: { bookType: 'childrens_book' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.bookType).toBe('childrens_book');
    });

    it('should extract young_adult type', () => {
      const bookData = { book: { bookType: 'young_adult' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.bookType).toBe('young_adult');
    });
  });

  describe('creationMode extraction', () => {
    it('should extract mira mode', () => {
      const bookData = { book: { creationMode: 'mira' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.creationMode).toBe('mira');
    });

    it('should extract whiteboard mode', () => {
      const bookData = { book: { creationMode: 'whiteboard' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.creationMode).toBe('whiteboard');
    });

    it('should extract book-creator mode', () => {
      const bookData = { book: { creationMode: 'book-creator' } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.creationMode).toBe('book-creator');
    });

    it('should return null for missing creationMode', () => {
      const bookData = { book: {} };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.creationMode).toBeNull();
    });

    it('should return null for legacy spark/story-spark/mira-cards markers (migrated by 20260526210000)', () => {
      // After the 2026-05-26 normalisation migration, the only marker present
      // in the DB is 'mira'. Legacy values are no longer valid creation modes.
      for (const legacy of ['spark', 'story-spark', 'mira-cards']) {
        const metadata = extractBookMetadata({ book: { creationMode: legacy } });
        expect(metadata.creationMode).toBeNull();
      }
    });
  });

  describe('worldId extraction', () => {
    it('should extract worldId', () => {
      const worldId = '123e4567-e89b-12d3-a456-426614174000';
      const bookData = { book: { worldId } };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.worldId).toBe(worldId);
    });

    it('should return null for missing worldId', () => {
      const bookData = { book: {} };
      const metadata = extractBookMetadata(bookData);
      expect(metadata.worldId).toBeNull();
    });
  });

  describe('edge cases', () => {
    it('should handle null bookData', () => {
      const metadata = extractBookMetadata(null);
      expect(metadata).toEqual({
        language: null,
        bookType: null,
        creationMode: null,
        worldId: null,
      });
    });

    it('should handle undefined bookData', () => {
      const metadata = extractBookMetadata(undefined);
      expect(metadata).toEqual({
        language: null,
        bookType: null,
        creationMode: null,
        worldId: null,
      });
    });

    it('should handle empty object', () => {
      const metadata = extractBookMetadata({});
      expect(metadata).toEqual({
        language: null,
        bookType: null,
        creationMode: null,
        worldId: null,
      });
    });

    it('should handle bookData without book property', () => {
      const metadata = extractBookMetadata({ ui: { someState: true } });
      expect(metadata).toEqual({
        language: null,
        bookType: null,
        creationMode: null,
        worldId: null,
      });
    });

    it('should handle complete book_data', () => {
      const bookData = {
        book: {
          language: 'de',
          bookType: 'childrens_book',
          creationMode: 'mira',
          worldId: 'world-123',
        },
      };
      const metadata = extractBookMetadata(bookData);
      expect(metadata).toEqual({
        language: 'de',
        bookType: 'childrens_book',
        creationMode: 'mira',
        worldId: 'world-123',
      });
    });
  });
});

describe('isMiraCardsBook', () => {
  it('should return true for mira creationMode', () => {
    const bookData = { book: { creationMode: 'mira' } };
    expect(isMiraCardsBook(bookData)).toBe(true);
  });

  it('should return false for book-creator mode', () => {
    const bookData = { book: { creationMode: 'book-creator' } };
    expect(isMiraCardsBook(bookData)).toBe(false);
  });

  it('should return false for whiteboard mode', () => {
    const bookData = { book: { creationMode: 'whiteboard' } };
    expect(isMiraCardsBook(bookData)).toBe(false);
  });

  it('should return false for missing data', () => {
    expect(isMiraCardsBook(null)).toBe(false);
    expect(isMiraCardsBook(undefined)).toBe(false);
    expect(isMiraCardsBook({})).toBe(false);
  });
});

describe('getBookContinueUrl', () => {
  const bookId = 'test-book-id';

  it('should return /mira-cards URL for mira books', () => {
    const bookData = { book: { creationMode: 'mira' } };
    expect(getBookContinueUrl(bookId, bookData)).toBe(`/mira-cards?bookId=${bookId}`);
  });

  it('should return book-creator URL for book-creator mode', () => {
    const bookData = { book: { creationMode: 'book-creator' } };
    expect(getBookContinueUrl(bookId, bookData)).toBe(`/book-creator?bookId=${bookId}`);
  });

  it('should return book-creator URL for whiteboard mode', () => {
    const bookData = { book: { creationMode: 'whiteboard' } };
    expect(getBookContinueUrl(bookId, bookData)).toBe(`/book-creator?bookId=${bookId}`);
  });

  it('should return book-creator URL by default', () => {
    expect(getBookContinueUrl(bookId, null)).toBe(`/book-creator?bookId=${bookId}`);
    expect(getBookContinueUrl(bookId, {})).toBe(`/book-creator?bookId=${bookId}`);
  });
});
