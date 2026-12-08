/**
 * Tests for ITunesAdapter (Story kwi02).
 *
 * Focus:
 *  - Two parallel calls (ebook + audiobook) merged into one suggestion
 *  - Counts kept separate in output (itunesBookCount / itunesAudiobookCount)
 *  - Combined resultCount = book + audiobook
 *  - Popularity calc from rating × count
 *  - Country mapping (de→DE, en→US)
 *  - Graceful degradation when one entity call fails
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { ITunesAdapter } from '@/lib/keyword-intelligence/adapters/iTunesAdapter';

function mockEntityResponse(resultCount: number, results: Array<{ rating?: number; count?: number }> = []): Response {
  return {
    ok: true,
    json: () =>
      Promise.resolve({
        resultCount,
        results: results.map((r) => ({
          averageUserRating: r.rating,
          userRatingCount: r.count,
        })),
      }),
  } as Response;
}

describe('ITunesAdapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test('fires two parallel calls (ebook + audiobook) and merges them', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(mockEntityResponse(10, [{ rating: 4.5, count: 100 }]))
      .mockResolvedValueOnce(mockEntityResponse(3, [{ rating: 5.0, count: 50 }]));
    global.fetch = fetchSpy;

    const adapter = new ITunesAdapter();
    const result = await adapter.fetchSuggestions('drache', 'de');

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.platform).toBe('itunes');
    expect(result.suggestions).toHaveLength(1);

    const s = result.suggestions[0];
    expect(s.keyword).toBe('drache');
    expect(s.resultCount).toBe(13); // 10 + 3
    expect(s.itunesBookCount).toBe(10);
    expect(s.itunesAudiobookCount).toBe(3);
    expect(s.topPopularity).toBeGreaterThan(0);
  });

  test('passes country=DE for language de', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(mockEntityResponse(0))
      .mockResolvedValueOnce(mockEntityResponse(0));
    global.fetch = fetchSpy;

    const adapter = new ITunesAdapter();
    await adapter.fetchSuggestions('x', 'de');

    const urls = fetchSpy.mock.calls.map((c) => c[0] as string);
    expect(urls[0]).toContain('country=DE');
    expect(urls[1]).toContain('country=DE');
    // Also verify entity split
    const entities = urls.map((u) => new URL(u).searchParams.get('entity'));
    expect(entities.sort()).toEqual(['audiobook', 'ebook']);
  });

  test('passes country=US for language en', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(mockEntityResponse(0))
      .mockResolvedValueOnce(mockEntityResponse(0));
    global.fetch = fetchSpy;

    const adapter = new ITunesAdapter();
    await adapter.fetchSuggestions('x', 'en');

    const urls = fetchSpy.mock.calls.map((c) => c[0] as string);
    expect(urls[0]).toContain('country=US');
  });

  test('popularity is clamped to [0,100]', async () => {
    // A book with 5.0 stars and 100,000 reviews → 5 * log10(100001) * 20 ≈ 500 → clamped to 100
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockEntityResponse(1, [{ rating: 5, count: 100_000 }]))
      .mockResolvedValueOnce(mockEntityResponse(0));

    const adapter = new ITunesAdapter();
    const result = await adapter.fetchSuggestions('mega hit', 'en');

    expect(result.suggestions[0].topPopularity).toBeLessThanOrEqual(100);
    expect(result.suggestions[0].topPopularity).toBeGreaterThan(50);
  });

  test('zero-review items count as 0 popularity (not artificially inflated)', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockEntityResponse(1, [{ rating: 5, count: 0 }]))
      .mockResolvedValueOnce(mockEntityResponse(0));

    const adapter = new ITunesAdapter();
    const result = await adapter.fetchSuggestions('obscure', 'en');

    // All scores were 0 → filtered out → topPopularity is null
    expect(result.suggestions[0].topPopularity).toBeUndefined();
  });

  test('graceful degradation when ebook call fails', async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(mockEntityResponse(5, [{ rating: 4, count: 20 }]));

    const adapter = new ITunesAdapter();
    const result = await adapter.fetchSuggestions('partial', 'de');

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].itunesBookCount).toBe(0);
    expect(result.suggestions[0].itunesAudiobookCount).toBe(5);
  });

  test('both calls fail → empty suggestion list', async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('net'))
      .mockRejectedValueOnce(new Error('net'));

    const adapter = new ITunesAdapter();
    const result = await adapter.fetchSuggestions('fail', 'de');

    expect(result.suggestions).toEqual([]);
  });

  test('empty query short-circuits to empty', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;

    const adapter = new ITunesAdapter();
    const result = await adapter.fetchSuggestions('   ', 'de');

    expect(result.suggestions).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
