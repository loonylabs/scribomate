/**
 * Tests for BookSectionRepository.writeKaraokeTimestamps()
 *
 * Verifies the Read-Merge-Write pattern for karaoke timestamp persistence.
 * Uses a mocked Supabase client — no DB calls.
 *
 * @since KAR01
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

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

const TIMESTAMPS = [
  { word: 'Hello', start: 0.0, end: 0.4 },
  { word: 'World', start: 0.5, end: 0.9 },
];

const GENERATED_AT = '2026-03-24T10:00:00.000Z';

function createMockSupabase(existingTranslations: Record<string, unknown>) {
  let capturedUpdate: unknown = null;

  const mockClient = {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { translations: existingTranslations },
            error: null,
          }),
        }),
      }),
      update: vi.fn().mockImplementation((data: unknown) => {
        capturedUpdate = data;
        return {
          eq: vi.fn().mockResolvedValue({ error: null }),
        };
      }),
    }),
    getCapturedUpdate: () => capturedUpdate,
  };

  return mockClient;
}

describe('BookSectionRepository.writeKaraokeTimestamps', () => {
  let repo: BookSectionRepository;
  let mockSupabase: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    mockSupabase = createMockSupabase({});
    repo = new BookSectionRepository(mockSupabase as unknown as RepositoryClient);
  });

  test('should write timestamps to a new locale entry', async () => {
    mockSupabase = createMockSupabase({});
    repo = new BookSectionRepository(mockSupabase as unknown as RepositoryClient);

    await repo.writeKaraokeTimestamps('section-1', 'de', TIMESTAMPS, GENERATED_AT);

    const update = mockSupabase.getCapturedUpdate() as { translations: unknown };
    expect(update).toBeTruthy();
    const translations = update.translations as Record<string, unknown>;
    const de = translations['de'] as Record<string, unknown>;
    expect(de.karaokeTimestamps).toEqual(TIMESTAMPS);
    expect(de.karaokeGeneratedAt).toBe(GENERATED_AT);
  });

  test('should merge timestamps into existing locale entry without overwriting other fields', async () => {
    const existing = {
      de: {
        name: 'Kapitel 1',
        content: 'Text hier',
        translatedAt: '2026-01-01T00:00:00.000Z',
        ttsAudio: { storagePath: 'path/to/audio.mp3', audioDurationMs: 5000 },
      },
    };
    mockSupabase = createMockSupabase(existing);
    repo = new BookSectionRepository(mockSupabase as unknown as RepositoryClient);

    await repo.writeKaraokeTimestamps('section-1', 'de', TIMESTAMPS, GENERATED_AT);

    const update = mockSupabase.getCapturedUpdate() as { translations: unknown };
    const translations = update.translations as Record<string, unknown>;
    const de = translations['de'] as Record<string, unknown>;

    // Karaoke fields added
    expect(de.karaokeTimestamps).toEqual(TIMESTAMPS);
    expect(de.karaokeGeneratedAt).toBe(GENERATED_AT);

    // Existing fields preserved
    expect(de.name).toBe('Kapitel 1');
    expect(de.content).toBe('Text hier');
    expect(de.translatedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(de.ttsAudio).toBeDefined();
  });

  test('should preserve other locale entries when writing to one locale', async () => {
    const existing = {
      en: {
        name: 'Chapter 1',
        content: 'English text',
        translatedAt: '2026-01-01T00:00:00.000Z',
      },
    };
    mockSupabase = createMockSupabase(existing);
    repo = new BookSectionRepository(mockSupabase as unknown as RepositoryClient);

    await repo.writeKaraokeTimestamps('section-1', 'de', TIMESTAMPS, GENERATED_AT);

    const update = mockSupabase.getCapturedUpdate() as { translations: unknown };
    const translations = update.translations as Record<string, unknown>;

    // German added
    const de = translations['de'] as Record<string, unknown>;
    expect(de.karaokeTimestamps).toEqual(TIMESTAMPS);

    // English preserved
    const en = translations['en'] as Record<string, unknown>;
    expect(en.name).toBe('Chapter 1');
    expect(en.content).toBe('English text');
  });

  test('should overwrite existing karaokeTimestamps for the same locale (idempotent)', async () => {
    const oldTimestamps = [{ word: 'Old', start: 0.0, end: 0.3 }];
    const existing = {
      de: {
        name: 'Test',
        content: 'Test',
        translatedAt: '2026-01-01T00:00:00.000Z',
        karaokeTimestamps: oldTimestamps,
        karaokeGeneratedAt: '2025-01-01T00:00:00.000Z',
      },
    };
    mockSupabase = createMockSupabase(existing);
    repo = new BookSectionRepository(mockSupabase as unknown as RepositoryClient);

    await repo.writeKaraokeTimestamps('section-1', 'de', TIMESTAMPS, GENERATED_AT);

    const update = mockSupabase.getCapturedUpdate() as { translations: unknown };
    const translations = update.translations as Record<string, unknown>;
    const de = translations['de'] as Record<string, unknown>;

    // New timestamps replace old
    expect(de.karaokeTimestamps).toEqual(TIMESTAMPS);
    expect(de.karaokeGeneratedAt).toBe(GENERATED_AT);
  });

  test('should throw if section is not found', async () => {
    const errorClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'not found', code: 'PGRST116' },
            }),
          }),
        }),
      }),
    };
    repo = new BookSectionRepository(errorClient as unknown as RepositoryClient);

    await expect(
      repo.writeKaraokeTimestamps('nonexistent', 'de', TIMESTAMPS, GENERATED_AT)
    ).rejects.toThrow('Section not found');
  });
});
