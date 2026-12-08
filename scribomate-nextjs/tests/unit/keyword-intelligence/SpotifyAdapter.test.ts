/**
 * Tests for SpotifyAdapter (Story kwi02).
 *
 * Focus:
 *  - Token is fetched then cached (1 token call for N search calls)
 *  - Token cache expiry forces refresh
 *  - Missing credentials → empty result (graceful degradation)
 *  - Search parses `audiobooks.total` + popularity avg
 *  - 401 response clears token cache
 */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { SpotifyAdapter } from '@/lib/keyword-intelligence/adapters/SpotifyAdapter';

const ORIGINAL_ENV = { ...process.env };

function mockTokenResponse(token: string, expiresIn = 3600): Response {
  return {
    ok: true,
    json: () => Promise.resolve({ access_token: token, expires_in: expiresIn }),
  } as Response;
}

function mockSearchResponse(total: number, popularities: number[]): Response {
  return {
    ok: true,
    json: () =>
      Promise.resolve({
        audiobooks: {
          total,
          items: popularities.map((p) => ({ popularity: p })),
        },
      }),
  } as Response;
}

describe('SpotifyAdapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.SPOTIFY_CLIENT_ID = 'test-client-id';
    process.env.SPOTIFY_CLIENT_SECRET = 'test-client-secret';
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  test('happy path: fetches token then search, returns result', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(mockTokenResponse('abc123'))
      .mockResolvedValueOnce(mockSearchResponse(42, [70, 80, 90]));
    global.fetch = fetchSpy;

    const adapter = new SpotifyAdapter();
    const result = await adapter.fetchSuggestions('drache', 'de');

    expect(result.platform).toBe('spotify');
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      keyword: 'drache',
      resultCount: 42,
      topPopularity: 80, // avg of 70+80+90
    });

    // Should have used market=DE
    const searchCall = fetchSpy.mock.calls[1][0] as string;
    expect(searchCall).toContain('market=DE');
    expect(searchCall).toContain('type=audiobook');
  });

  test('uses US market for English queries', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(mockTokenResponse('abc'))
      .mockResolvedValueOnce(mockSearchResponse(10, []));
    global.fetch = fetchSpy;

    const adapter = new SpotifyAdapter();
    await adapter.fetchSuggestions('dragon', 'en');

    const searchCall = fetchSpy.mock.calls[1][0] as string;
    expect(searchCall).toContain('market=US');
  });

  test('caches the token across multiple searches', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(mockTokenResponse('token-1'))
      .mockResolvedValueOnce(mockSearchResponse(1, [50]))
      .mockResolvedValueOnce(mockSearchResponse(2, [60]));
    global.fetch = fetchSpy;

    const adapter = new SpotifyAdapter();
    await adapter.fetchSuggestions('a', 'de');
    await adapter.fetchSuggestions('b', 'de');

    // Exactly ONE token call + TWO search calls
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const tokenCall = fetchSpy.mock.calls[0][0] as string;
    expect(tokenCall).toContain('accounts.spotify.com/api/token');
  });

  test('401 response clears token cache', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(mockTokenResponse('token-1'))
      .mockResolvedValueOnce({ ok: false, status: 401 } as Response)
      .mockResolvedValueOnce(mockTokenResponse('token-2'))
      .mockResolvedValueOnce(mockSearchResponse(5, [50]));
    global.fetch = fetchSpy;

    const adapter = new SpotifyAdapter();
    const first = await adapter.fetchSuggestions('a', 'de');
    expect(first.suggestions).toEqual([]);

    // Next call should re-fetch token
    await adapter.fetchSuggestions('b', 'de');

    const tokenCalls = fetchSpy.mock.calls.filter(
      (c) => typeof c[0] === 'string' && c[0].includes('accounts.spotify.com')
    );
    expect(tokenCalls).toHaveLength(2);
  });

  test('missing credentials returns empty list and does not call the API', async () => {
    delete process.env.SPOTIFY_CLIENT_ID;
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;

    const adapter = new SpotifyAdapter();
    const result = await adapter.fetchSuggestions('drache', 'de');

    expect(result.suggestions).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('token endpoint failure degrades gracefully', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response);

    const adapter = new SpotifyAdapter();
    const result = await adapter.fetchSuggestions('drache', 'de');

    expect(result.suggestions).toEqual([]);
  });

  test('search endpoint network error returns empty list', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockTokenResponse('abc'))
      .mockRejectedValueOnce(new Error('ECONNRESET'));

    const adapter = new SpotifyAdapter();
    const result = await adapter.fetchSuggestions('drache', 'de');

    expect(result.suggestions).toEqual([]);
  });

  test('handles empty audiobooks.items (total 0)', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockTokenResponse('abc'))
      .mockResolvedValueOnce(mockSearchResponse(0, []));

    const adapter = new SpotifyAdapter();
    const result = await adapter.fetchSuggestions('xyzdoesntexist', 'de');

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].resultCount).toBe(0);
    expect(result.suggestions[0].topPopularity).toBeUndefined();
  });

  test('empty query returns empty list immediately', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;

    const adapter = new SpotifyAdapter();
    const result = await adapter.fetchSuggestions('   ', 'de');

    expect(result.suggestions).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
