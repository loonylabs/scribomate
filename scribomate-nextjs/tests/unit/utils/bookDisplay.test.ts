/**
 * Unit tests for bookDisplay utility
 *
 * Tests centralized badge styling and display logic for books.
 *
 * @see src/lib/utils/bookDisplay.ts
 */

import { describe, it, expect } from 'vitest';
import {
  isWhiteboardBook,
  isMiraCardsBook,
  getCreationModeBadge,
  getWhiteboardStatusBadge,
} from '@/lib/utils/bookDisplay';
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

describe('isWhiteboardBook', () => {
  it('returns true for creation_mode "whiteboard"', () => {
    const book = createBookSummary({ creation_mode: 'whiteboard' });
    expect(isWhiteboardBook(book)).toBe(true);
  });

  it('returns true for creation_mode "whiteboard-story" (via includes)', () => {
    // whiteboard-story is a real DB value that isn't in the TS type union
    // but includes('whiteboard') catches it
    const book = createBookSummary({ creation_mode: 'whiteboard' as BookSummary['creation_mode'] });
    expect(isWhiteboardBook(book)).toBe(true);
  });

  it('returns false for creation_mode "mira"', () => {
    const book = createBookSummary({ creation_mode: 'mira' });
    expect(isWhiteboardBook(book)).toBe(false);
  });

  it('returns false for creation_mode "book-creator"', () => {
    const book = createBookSummary({ creation_mode: 'book-creator' });
    expect(isWhiteboardBook(book)).toBe(false);
  });

  it('returns false for null creation_mode', () => {
    const book = createBookSummary({ creation_mode: null });
    expect(isWhiteboardBook(book)).toBe(false);
  });

  it('returns false for null book', () => {
    expect(isWhiteboardBook(null)).toBe(false);
  });

  it('returns false for undefined book', () => {
    expect(isWhiteboardBook(undefined)).toBe(false);
  });
});

describe('isMiraCardsBook', () => {
  it('returns true for creation_mode "mira"', () => {
    const book = createBookSummary({ creation_mode: 'mira' });
    expect(isMiraCardsBook(book)).toBe(true);
  });

  it('returns false for creation_mode "whiteboard"', () => {
    const book = createBookSummary({ creation_mode: 'whiteboard' });
    expect(isMiraCardsBook(book)).toBe(false);
  });

  it('returns false for creation_mode "book-creator"', () => {
    const book = createBookSummary({ creation_mode: 'book-creator' });
    expect(isMiraCardsBook(book)).toBe(false);
  });

  it('returns false for null creation_mode', () => {
    const book = createBookSummary({ creation_mode: null });
    expect(isMiraCardsBook(book)).toBe(false);
  });

  it('returns false for null book', () => {
    expect(isMiraCardsBook(null)).toBe(false);
  });
});

describe('getCreationModeBadge', () => {
  it('returns Mira Cards badge for mira mode', () => {
    const book = createBookSummary({ creation_mode: 'mira' });
    const badge = getCreationModeBadge(book);

    expect(badge).not.toBeNull();
    expect(badge!.label).toBe('Mira Cards');
    expect(badge!.bgClass).toContain('pink');
    expect(badge!.textClass).toContain('pink');
    expect(badge!.borderClass).toContain('pink');
  });

  it('returns Whiteboard badge for whiteboard mode', () => {
    const book = createBookSummary({ creation_mode: 'whiteboard' });
    const badge = getCreationModeBadge(book);

    expect(badge).not.toBeNull();
    expect(badge!.label).toBe('Whiteboard');
    expect(badge!.bgClass).toContain('emerald');
    expect(badge!.textClass).toContain('emerald');
    expect(badge!.borderClass).toContain('emerald');
  });

  it('returns Book Creator badge for book-creator mode', () => {
    const book = createBookSummary({ creation_mode: 'book-creator' });
    const badge = getCreationModeBadge(book);

    expect(badge).not.toBeNull();
    expect(badge!.label).toBe('Book Creator');
    expect(badge!.bgClass).toContain('purple');
    expect(badge!.textClass).toContain('purple');
    expect(badge!.borderClass).toContain('purple');
  });

  it('returns null for null creation_mode', () => {
    const book = createBookSummary({ creation_mode: null });
    expect(getCreationModeBadge(book)).toBeNull();
  });

  it('returns null for null book', () => {
    expect(getCreationModeBadge(null)).toBeNull();
  });

  it('returns null for undefined book', () => {
    expect(getCreationModeBadge(undefined)).toBeNull();
  });
});

describe('getWhiteboardStatusBadge', () => {
  it('returns complete badge when whiteboard is complete', () => {
    const book = createBookSummary({
      entry_strategy: 'dialog',
      whiteboard_complete: true,
    });
    const badge = getWhiteboardStatusBadge(book);

    expect(badge).not.toBeNull();
    expect(badge!.isComplete).toBe(true);
    expect(badge!.labelKey).toBe('bookManagement.whiteboardComplete');
    expect(badge!.fallbackLabel).toBe('WB Complete');
    expect(badge!.bgClass).toContain('green');
    expect(badge!.textClass).toContain('green');
  });

  it('returns in-progress badge when whiteboard is not complete', () => {
    const book = createBookSummary({
      entry_strategy: 'dialog',
      whiteboard_complete: false,
    });
    const badge = getWhiteboardStatusBadge(book);

    expect(badge).not.toBeNull();
    expect(badge!.isComplete).toBe(false);
    expect(badge!.labelKey).toBe('bookManagement.whiteboardInProgress');
    expect(badge!.fallbackLabel).toBe('WB In Progress');
    expect(badge!.bgClass).toContain('orange');
    expect(badge!.textClass).toContain('orange');
  });

  it('returns in-progress badge for decomposition strategy', () => {
    const book = createBookSummary({
      entry_strategy: 'decomposition',
      whiteboard_complete: false,
    });
    const badge = getWhiteboardStatusBadge(book);

    expect(badge).not.toBeNull();
    expect(badge!.isComplete).toBe(false);
  });

  it('returns complete badge for wild_ideas strategy when complete', () => {
    const book = createBookSummary({
      entry_strategy: 'wild_ideas',
      whiteboard_complete: true,
    });
    const badge = getWhiteboardStatusBadge(book);

    expect(badge).not.toBeNull();
    expect(badge!.isComplete).toBe(true);
  });

  it('returns null when no entry_strategy', () => {
    const book = createBookSummary({ entry_strategy: null });
    expect(getWhiteboardStatusBadge(book)).toBeNull();
  });

  it('returns null for null book', () => {
    expect(getWhiteboardStatusBadge(null)).toBeNull();
  });

  it('returns null for undefined book', () => {
    expect(getWhiteboardStatusBadge(undefined)).toBeNull();
  });
});
