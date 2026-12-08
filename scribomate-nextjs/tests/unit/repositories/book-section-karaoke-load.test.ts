/**
 * Tests for BookSectionRepository.loadKaraokeTimestampsByBookId() (KAR02)
 *
 * Verifies that karaoke timestamps are loaded correctly from cnt_book_sections.translations.
 */

import { describe, test, expect, vi } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { BookSectionRepository } from '@/repositories/book-section.repository';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

const TIMESTAMPS_DE = [
  { word: 'Hallo', start: 0.0, end: 0.4 },
  { word: 'Welt', start: 0.5, end: 0.9 },
];

function createMockSupabase(rows: Array<{ id: string; translations: Record<string, unknown> }>) {
  return {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: rows, error: null }),
      }),
    }),
  };
}

describe('BookSectionRepository.loadKaraokeTimestampsByBookId', () => {
  test('should return timestamps for sections that have them for the requested locale', async () => {
    const rows = [
      {
        id: 'section-1',
        translations: {
          de: { name: 'Test', content: 'Test', translatedAt: '2026-01-01', karaokeTimestamps: TIMESTAMPS_DE },
        },
      },
      {
        id: 'section-2',
        translations: {
          de: { name: 'Test2', content: 'Test2', translatedAt: '2026-01-01' },
        },
      },
    ];

    const repo = new BookSectionRepository(createMockSupabase(rows) as unknown as RepositoryClient);
    const result = await repo.loadKaraokeTimestampsByBookId('book-1', 'de');

    expect(result['section-1']).toEqual(TIMESTAMPS_DE);
    expect(result['section-2']).toBeUndefined();
  });

  test('should return empty object when no sections have timestamps for the locale', async () => {
    const rows = [
      { id: 'section-1', translations: { de: { name: 'Test', content: 'Test', translatedAt: '2026-01-01' } } },
    ];

    const repo = new BookSectionRepository(createMockSupabase(rows) as unknown as RepositoryClient);
    const result = await repo.loadKaraokeTimestampsByBookId('book-1', 'en');

    expect(Object.keys(result)).toHaveLength(0);
  });

  test('should not return sections with empty timestamp arrays', async () => {
    const rows = [
      {
        id: 'section-1',
        translations: { de: { name: 'Test', content: 'Test', translatedAt: '2026-01-01', karaokeTimestamps: [] } },
      },
    ];

    const repo = new BookSectionRepository(createMockSupabase(rows) as unknown as RepositoryClient);
    const result = await repo.loadKaraokeTimestampsByBookId('book-1', 'de');

    expect(Object.keys(result)).toHaveLength(0);
  });

  test('should only return timestamps for the requested locale', async () => {
    const rows = [
      {
        id: 'section-1',
        translations: {
          de: { name: 'de', content: 'de', translatedAt: '2026-01-01', karaokeTimestamps: TIMESTAMPS_DE },
          en: { name: 'en', content: 'en', translatedAt: '2026-01-01' },
        },
      },
    ];

    const repo = new BookSectionRepository(createMockSupabase(rows) as unknown as RepositoryClient);
    const deResult = await repo.loadKaraokeTimestampsByBookId('book-1', 'de');
    const enResult = await repo.loadKaraokeTimestampsByBookId('book-1', 'en');

    expect(deResult['section-1']).toEqual(TIMESTAMPS_DE);
    expect(Object.keys(enResult)).toHaveLength(0);
  });
});
