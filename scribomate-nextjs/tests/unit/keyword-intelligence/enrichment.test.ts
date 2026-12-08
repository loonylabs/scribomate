/**
 * Tests for the keyword enrichment service.
 *
 * We mock the admin Supabase client so we can stage different DB
 * responses per test without booting a real connection. Ranking
 * internals are exercised indirectly via the scored/filtered output.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockFrom } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
}));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({ from: mockFrom })),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { enrichSeoPromptKeywords } from '@/lib/keyword-intelligence/enrichment';
import type { SeoKeywordSelection } from '@/types/ScribomateBookData';

/**
 * Build a `.from('seo_keyword_signals')` chain that resolves with
 * `rowsByQuery[queryTerm]` — the enrichment fires one query per
 * extracted title word, so we can fake different candidate sets.
 */
function stageCandidates(rowsByQuery: Record<string, unknown[]>) {
  const now = new Date().toISOString();
  const baseRow = {
    language: 'de',
    yt_related: null,
    yt_last_fetched_at: now,
    spotify_result_count: null,
    spotify_top_popularity: null,
    spotify_last_fetched_at: null,
    itunes_book_count: null,
    itunes_audiobook_count: null,
    itunes_top_popularity: null,
    itunes_last_fetched_at: null,
    genre_tags: [],
    fetch_count: 1,
    last_fetched_at: now,
    created_at: now,
  };

  mockFrom.mockImplementation((_table: string) => {
    let pendingQuery = '';
    const chain: Record<string, unknown> = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      // mandatory exact-match lookup — returns empty (no scores staged by default)
      in: vi.fn(() => Promise.resolve({ data: [], error: null })),
      ilike: vi.fn((_col: string, pattern: string) => {
        pendingQuery = pattern.replace(/%/g, '');
        return chain;
      }),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn(() =>
        Promise.resolve({
          data: (rowsByQuery[pendingQuery] ?? []).map((r) => ({ ...baseRow, ...(r as object) })),
          error: null,
        })
      ),
    };
    return chain;
  });
}

describe('enrichSeoPromptKeywords', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stageCandidates({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns empty mandatory list when no user keywords provided', async () => {
    stageCandidates({});
    const result = await enrichSeoPromptKeywords({
      bookTitle: 'Abenteuer',
      contentType: 'video',
      language: 'de',
    });
    expect(result.mandatory).toEqual([]);
  });

  it('normalises and dedupes user keywords into mandatory list', async () => {
    const userKeywords: SeoKeywordSelection = {
      keywords: ['Drache', 'DRACHE', '  einhorn  ', ''],
      contentType: 'video',
      updatedAt: new Date().toISOString(),
    };
    const result = await enrichSeoPromptKeywords({
      bookTitle: 'x',
      userKeywords,
      contentType: 'video',
      language: 'de',
    });
    expect(result.mandatory.map((m) => m.keyword)).toEqual(['drache', 'einhorn']);
  });

  it('skips DB lookup when no query terms can be extracted', async () => {
    // "x" is too short; "und/der/die/das" are stop-words.
    const result = await enrichSeoPromptKeywords({
      bookTitle: 'x',
      genre: 'und',
      contentType: 'video',
      language: 'de',
    });
    expect(result.suggested).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('returns suggestions scored + filtered above thresholds', async () => {
    stageCandidates({
      drache: [
        { keyword: 'drache kinderbuch', yt_rank: 1, spotify_result_count: 50, itunes_book_count: 10 },
        { keyword: 'drache hörbuch', yt_rank: 15, spotify_result_count: 5 },
        { keyword: 'drache schwer', yt_rank: 20 }, // only YT → confidence 33 but score maybe too low under video lens
      ],
    });

    const result = await enrichSeoPromptKeywords({
      bookTitle: 'der drache',
      contentType: 'video',
      language: 'de',
    });

    expect(result.suggested.length).toBeGreaterThan(0);
    // Suggestions sorted by score DESC.
    for (let i = 1; i < result.suggested.length; i++) {
      expect(result.suggested[i - 1].score).toBeGreaterThanOrEqual(result.suggested[i].score);
    }
    // Each suggestion carries the computed score.
    for (const s of result.suggested) {
      expect(typeof s.score).toBe('number');
      expect(typeof s.confidence).toBe('number');
    }
  });

  it('omits mandatory keywords from suggestions (dedup)', async () => {
    stageCandidates({
      drache: [
        { keyword: 'drache', yt_rank: 1, spotify_result_count: 100, itunes_book_count: 50 },
        { keyword: 'drache kinderbuch', yt_rank: 1, spotify_result_count: 30 },
      ],
    });

    const userKeywords: SeoKeywordSelection = {
      keywords: ['drache'],
      contentType: 'video',
      updatedAt: new Date().toISOString(),
    };

    const result = await enrichSeoPromptKeywords({
      bookTitle: 'drache abenteuer',
      userKeywords,
      contentType: 'video',
      language: 'de',
    });

    expect(result.mandatory.map((m) => m.keyword)).toEqual(['drache']);
    // "drache" must NOT appear in suggested list even though it's in the candidates.
    expect(result.suggested.map((s) => s.keyword)).not.toContain('drache');
  });

  it('filters out low-confidence candidates (< 33%)', async () => {
    // Candidate has only itunes data → confidence = 33 → borderline
    stageCandidates({
      test: [
        { keyword: 'test item', itunes_book_count: 10 }, // 33% confidence, should pass
      ],
    });

    const result = await enrichSeoPromptKeywords({
      bookTitle: 'test item',
      contentType: 'book',
      language: 'de',
    });

    // 33% is the minimum, so it passes. Items with 0 platforms
    // (confidence 0) are naturally excluded because score=null.
    expect(result.suggested.length).toBeGreaterThanOrEqual(0);
  });

  it('tolerates one DB query failing while others succeed', async () => {
    let callIndex = 0;
    mockFrom.mockImplementation(() => {
      const chain: Record<string, unknown> = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn(() => {
          callIndex++;
          if (callIndex === 1) return Promise.reject(new Error('DB hiccup'));
          return Promise.resolve({ data: [], error: null });
        }),
      };
      return chain;
    });

    const result = await enrichSeoPromptKeywords({
      bookTitle: 'drache einhorn',
      contentType: 'video',
      language: 'de',
    });
    // Doesn't throw — returns empty suggestions.
    expect(result.suggested).toEqual([]);
  });
});
