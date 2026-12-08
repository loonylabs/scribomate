/**
 * Unit tests for bookNavigation utility
 *
 * Tests the centralized book navigation routing logic.
 *
 * @see src/lib/utils/bookNavigation.ts
 */

import { describe, it, expect } from 'vitest';
import { getBookNavigationTarget, getBookNavigationPath } from '@/lib/utils/bookNavigation';
import type { BookSummary } from '@/lib/services/bookSync.service';

// Factory for creating test BookSummary objects
function createBookSummary(overrides: Partial<BookSummary> = {}): BookSummary {
  return {
    id: 'test-book-id',
    title: 'Test Book',
    is_active: false,
    status: 'in_progress' as const,
    sort_order: 0,
    created_at: '2026-01-01T00:00:00Z',
    last_modified_at: '2026-01-01T00:00:00Z',
    version: 1,
    world_id: null,
    book_language: 'en',
    book_type: null,
    target_age_group: null,
    creation_mode: null,
    kid_name: null,
    entry_strategy: null,
    whiteboard_complete: false,
    book_creator_step: null,
    sections_status: 'none',
    section_count: 0,
    total_word_count: 0,
    tags: [],
    genre_name: null,
    audience_description: null,
    description: null,
    notes: null,
    story_intelligence: null,
    ...overrides,
  };
}

describe('getBookNavigationTarget', () => {
  describe('Mira Cards routing', () => {
    it('routes to the generic reader for mira creation mode', () => {
      const book = createBookSummary({ creation_mode: 'mira' });
      const result = getBookNavigationTarget(book);

      expect(result.path).toBe('/books/test-book-id/read');
      expect(result.reason).toBe('mira');
    });

    it('includes bookId in the reader path', () => {
      const book = createBookSummary({ id: 'my-book-123', creation_mode: 'mira' });
      const result = getBookNavigationTarget(book);

      expect(result.path).toContain('my-book-123');
    });
  });

  describe('Whiteboard in progress routing (BUG FIX)', () => {
    it('routes to whiteboard when entry_strategy exists and whiteboard_complete is false', () => {
      const book = createBookSummary({
        entry_strategy: 'dialog',
        whiteboard_complete: false,
      });
      const result = getBookNavigationTarget(book);

      expect(result.path).toBe('/whiteboard?bookId=test-book-id');
      expect(result.reason).toBe('whiteboard-in-progress');
    });

    it('routes to whiteboard for decomposition strategy in progress', () => {
      const book = createBookSummary({
        entry_strategy: 'decomposition',
        whiteboard_complete: false,
      });
      const result = getBookNavigationTarget(book);

      expect(result.path).toBe('/whiteboard?bookId=test-book-id');
      expect(result.reason).toBe('whiteboard-in-progress');
    });

    it('routes to whiteboard for wild_ideas strategy in progress', () => {
      const book = createBookSummary({
        entry_strategy: 'wild_ideas',
        whiteboard_complete: false,
      });
      const result = getBookNavigationTarget(book);

      expect(result.path).toBe('/whiteboard?bookId=test-book-id');
      expect(result.reason).toBe('whiteboard-in-progress');
    });

    it('does NOT route to whiteboard when whiteboard_complete is true', () => {
      const book = createBookSummary({
        entry_strategy: 'dialog',
        whiteboard_complete: true,
      });
      const result = getBookNavigationTarget(book);

      expect(result.path).not.toBe('/whiteboard');
      expect(result.reason).not.toBe('whiteboard-in-progress');
    });

    it('does NOT route to whiteboard when entry_strategy is null', () => {
      const book = createBookSummary({
        entry_strategy: null,
        whiteboard_complete: false,
      });
      const result = getBookNavigationTarget(book);

      expect(result.path).not.toBe('/whiteboard');
    });
  });

  describe('Book Creator routing', () => {
    it('routes to book-creator when hasBookCreatorProgress is true', () => {
      const book = createBookSummary({
        whiteboard_complete: true,
        entry_strategy: 'dialog',
      });
      const result = getBookNavigationTarget(book, { hasBookCreatorProgress: true });

      expect(result.path).toBe('/book-creator?bookId=test-book-id');
      expect(result.reason).toBe('book-creator');
    });

    it('routes to mode-type-selection when hasBookCreatorProgress is false', () => {
      const book = createBookSummary();
      const result = getBookNavigationTarget(book, { hasBookCreatorProgress: false });

      expect(result.path).toBe('/mode-type-selection?bookId=test-book-id');
      expect(result.reason).toBe('mode-selection');
    });

    it('defaults to mode-type-selection when hasBookCreatorProgress option is not provided', () => {
      const book = createBookSummary();
      const result = getBookNavigationTarget(book);

      expect(result.path).toBe('/mode-type-selection?bookId=test-book-id');
      expect(result.reason).toBe('mode-selection');
    });
  });

  describe('Priority order', () => {
    it('mira takes priority over whiteboard in progress', () => {
      const book = createBookSummary({
        creation_mode: 'mira',
        entry_strategy: 'dialog',
        whiteboard_complete: false,
      });
      const result = getBookNavigationTarget(book);

      expect(result.reason).toBe('mira');
    });

    it('whiteboard in progress takes priority over book creator progress', () => {
      const book = createBookSummary({
        entry_strategy: 'dialog',
        whiteboard_complete: false,
        book_creator_step: 'genre',
      });
      const result = getBookNavigationTarget(book, { hasBookCreatorProgress: true });

      expect(result.reason).toBe('whiteboard-in-progress');
    });

    it('completed whiteboard allows book creator routing', () => {
      const book = createBookSummary({
        entry_strategy: 'dialog',
        whiteboard_complete: true,
        book_creator_step: 'genre',
      });
      const result = getBookNavigationTarget(book, { hasBookCreatorProgress: true });

      expect(result.reason).toBe('book-creator');
    });
  });

  describe('Edge cases', () => {
    it('handles undefined book', () => {
      const result = getBookNavigationTarget(undefined);

      expect(result.path).toBe('/mode-type-selection');
      expect(result.reason).toBe('mode-selection');
    });

    it('handles null book', () => {
      const result = getBookNavigationTarget(null);

      expect(result.path).toBe('/mode-type-selection');
      expect(result.reason).toBe('mode-selection');
    });

    it('handles book without id', () => {
      const book = createBookSummary({ id: '' });
      const result = getBookNavigationTarget(book);

      // Empty id should still work, just without bookId param
      expect(result.path).toBe('/mode-type-selection');
    });
  });
});

describe('getBookNavigationPath', () => {
  it('returns just the path string', () => {
    const book = createBookSummary({ creation_mode: 'mira' });
    const path = getBookNavigationPath(book);

    expect(typeof path).toBe('string');
    expect(path).toBe('/books/test-book-id/read');
  });

  it('works with options', () => {
    const book = createBookSummary();
    const path = getBookNavigationPath(book, { hasBookCreatorProgress: false });

    expect(path).toBe('/mode-type-selection?bookId=test-book-id');
  });
});
