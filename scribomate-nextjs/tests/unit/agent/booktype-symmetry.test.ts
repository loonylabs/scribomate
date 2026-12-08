/**
 * Behavior test for the BookType-Unification refactor.
 *
 * The original bug: the Whiteboard pipeline orchestrator hardcoded
 * `bookType: 'children'` and silently overwrote the user-selected type
 * (e.g. "Roman" → "Kinderbuch") at every pipeline run. The fix routes the
 * value through `resolveBookTypeFromBookData()`, which reads the persisted
 * `book_data.book.bookType` and validates it against the canonical DB enum.
 *
 * This test pins the resolution rules of that helper. A regression that
 * reintroduces a hardcoded default, swallows the DB value, or accepts the
 * pre-unification 3-value enum (`children` | `fairy-tale` | `young-adult`)
 * as if it were canonical will fail one of the cases below.
 */

import { describe, test, expect } from 'vitest';
import { BookType, VALID_BOOK_TYPES } from '@/shared/config/book-types.config';
import { resolveBookTypeFromBookData } from '@/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator';

describe('resolveBookTypeFromBookData — pipeline reads user choice from DB', () => {
  test('returns user-selected novel (the bug — was being overwritten to childrens_book)', () => {
    const bookData = { book: { bookType: 'novel', language: 'de' } };
    expect(resolveBookTypeFromBookData(bookData)).toBe('novel');
  });

  test('returns user-selected young_adult', () => {
    const bookData = { book: { bookType: 'young_adult', language: 'en' } };
    expect(resolveBookTypeFromBookData(bookData)).toBe('young_adult');
  });

  test('returns user-selected childrens_book', () => {
    const bookData = { book: { bookType: 'childrens_book', language: 'de' } };
    expect(resolveBookTypeFromBookData(bookData)).toBe('childrens_book');
  });

  test('falls back to childrens_book when book.bookType is missing (legacy rows)', () => {
    const bookData = { book: { language: 'de' } };
    expect(resolveBookTypeFromBookData(bookData)).toBe(BookType.ChildrensBook);
  });

  test('falls back to childrens_book on pre-unification legacy value "children"', () => {
    // Defends against a row written by the old pipeline before the refactor:
    // those values must NOT be treated as canonical.
    const bookData = { book: { bookType: 'children' } };
    expect(resolveBookTypeFromBookData(bookData)).toBe(BookType.ChildrensBook);
  });

  test('falls back to childrens_book on pre-unification legacy value "fairy-tale"', () => {
    const bookData = { book: { bookType: 'fairy-tale' } };
    expect(resolveBookTypeFromBookData(bookData)).toBe(BookType.ChildrensBook);
  });

  test('falls back to childrens_book on empty bookData', () => {
    expect(resolveBookTypeFromBookData({})).toBe(BookType.ChildrensBook);
  });

  test('falls back to childrens_book on null bookData', () => {
    expect(resolveBookTypeFromBookData(null)).toBe(BookType.ChildrensBook);
  });

  test('falls back to childrens_book on garbage type', () => {
    const bookData = { book: { bookType: 42 } };
    expect(resolveBookTypeFromBookData(bookData)).toBe(BookType.ChildrensBook);
  });
});

describe('BookType enum guard', () => {
  test('canonical enum has exactly the 3 expected DB values', () => {
    // Pins the enum: if anyone re-introduces "fairy-tale" or removes "novel",
    // every BookType-aware test in the suite breaks together with this one.
    expect([...VALID_BOOK_TYPES].sort()).toEqual([
      'childrens_book',
      'novel',
      'young_adult',
    ]);
  });
});
