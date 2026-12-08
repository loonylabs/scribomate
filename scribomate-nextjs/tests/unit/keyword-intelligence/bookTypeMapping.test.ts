/**
 * Tests for bookTypeMapping — Story kwi03.
 * Cheap but explicit — regressions here would silently change the
 * default lens in PlotFormDialog.
 */

import { describe, test, expect } from 'vitest';
import { mapBookTypeToContentType } from '@/lib/keyword-intelligence/bookTypeMapping';
import { BookType } from '@/shared/config/book-types.config';

describe('mapBookTypeToContentType', () => {
  test('children\'s book → video', () => {
    expect(mapBookTypeToContentType(BookType.ChildrensBook)).toBe('video');
  });

  test('young adult → video', () => {
    expect(mapBookTypeToContentType(BookType.YoungAdult)).toBe('video');
  });

  test('novel → book', () => {
    expect(mapBookTypeToContentType(BookType.Novel)).toBe('book');
  });

  test('null falls back to video', () => {
    expect(mapBookTypeToContentType(null)).toBe('video');
  });

  test('undefined falls back to video', () => {
    expect(mapBookTypeToContentType(undefined)).toBe('video');
  });
});
