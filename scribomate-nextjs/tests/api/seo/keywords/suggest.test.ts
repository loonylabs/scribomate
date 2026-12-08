/**
 * POST /api/seo/keywords/suggest — route tests (Story kwi01 + kwi02).
 *
 * Focus:
 *  - Zod validation happy path + failure
 *  - All three adapters fire; their results merge into DB upserts
 *  - Response preserves YouTube rank order
 *  - Spotify/iTunes failure (empty list) does not crash the route
 *  - 401 when unauthenticated
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock Supabase BEFORE importing the route so requireAuth's internal
// createClient() picks up the mocked module (auth check).
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Mock the admin client too — writes + readbacks use it since Story 3
// introduced the RLS policy (users can SELECT but not INSERT).
const { mockAdminClient } = vi.hoisted(() => ({
  mockAdminClient: { from: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => mockAdminClient),
}));

// Mock all three adapters. vi.hoisted is required because vi.mock is
// hoisted above top-level consts.
const { mockYt, mockSpotify, mockItunes } = vi.hoisted(() => ({
  mockYt: vi.fn(),
  mockSpotify: vi.fn(),
  mockItunes: vi.fn(),
}));

vi.mock('@/lib/keyword-intelligence/adapters/YouTubeAutocompleteAdapter', () => ({
  YouTubeAutocompleteAdapter: class {
    readonly platform = 'youtube' as const;
    fetchSuggestions = mockYt;
  },
}));

vi.mock('@/lib/keyword-intelligence/adapters/SpotifyAdapter', () => ({
  SpotifyAdapter: class {
    readonly platform = 'spotify' as const;
    fetchSuggestions = mockSpotify;
  },
}));

vi.mock('@/lib/keyword-intelligence/adapters/iTunesAdapter', () => ({
  ITunesAdapter: class {
    readonly platform = 'itunes' as const;
    fetchSuggestions = mockItunes;
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { POST } from '@/app/api/seo/keywords/suggest/route';
import { createClient } from '@/lib/supabase/server';
import { createMockSupabaseClient } from '../../../mocks/supabase';

function buildRequest(body: unknown): Request {
  return new Request('http://localhost/api/seo/keywords/suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function emptyAdapterResult(platform: 'youtube' | 'spotify' | 'itunes') {
  return { platform, suggestions: [] };
}

const now = new Date().toISOString();
const baseSignalRow = {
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

/**
 * Wire up both the user-scoped auth client (for requireAuth) and the
 * admin client (for DB writes + readback) so tests don't have to do it
 * twice. Both point at the same mock so assertions on `.from` still work.
 */
function setupClients(options: Parameters<typeof createMockSupabaseClient>[0]) {
  const mockClient = createMockSupabaseClient(options);
  vi.mocked(createClient).mockResolvedValue(mockClient as never);
  mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;
  return mockClient;
}

describe('POST /api/seo/keywords/suggest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: Spotify + iTunes return empty; individual tests override.
    mockSpotify.mockResolvedValue(emptyAdapterResult('spotify'));
    mockItunes.mockResolvedValue(emptyAdapterResult('itunes'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 400 on missing query', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ language: 'de' }) as never);
    expect(res.status).toBe(400);
  });

  it('returns 400 on query too short', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ query: 'a', language: 'de' }) as never);
    expect(res.status).toBe(400);
  });

  it('returns 400 on invalid language code', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ query: 'dinosaurier', language: 'fr' }) as never);
    expect(res.status).toBe(400);
  });

  it('returns 400 on invalid contentType', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(
      buildRequest({ query: 'dinosaurier', language: 'de', contentType: 'magazine' }) as never
    );
    expect(res.status).toBe(400);
  });

  it('happy path with YouTube + Spotify + iTunes data', async () => {
    mockYt.mockResolvedValue({
      platform: 'youtube',
      suggestions: [
        { keyword: 'dinosaurier kinderbuch', rank: 1 },
        { keyword: 'dinosaurier hörbuch', rank: 2 },
      ],
    });
    mockSpotify.mockResolvedValue({
      platform: 'spotify',
      suggestions: [{ keyword: 'dinosaurier kinderbuch', resultCount: 50, topPopularity: 40 }],
    });
    mockItunes.mockResolvedValue({
      platform: 'itunes',
      suggestions: [
        {
          keyword: 'dinosaurier kinderbuch',
          resultCount: 30,
          itunesBookCount: 20,
          itunesAudiobookCount: 10,
          topPopularity: 25,
        },
      ],
    });

    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [
            {
              ...baseSignalRow,
              keyword: 'dinosaurier kinderbuch',
              yt_rank: 1,
              spotify_result_count: 50,
              spotify_top_popularity: 40,
              itunes_book_count: 20,
              itunes_audiobook_count: 10,
              itunes_top_popularity: 25,
            },
            { keyword: 'dinosaurier hörbuch', yt_rank: 2, ...baseSignalRow },
          ],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ query: 'dinosaurier', language: 'de' }) as never);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.suggestions).toHaveLength(2);
    expect(body.suggestions[0].keyword).toBe('dinosaurier kinderbuch');
    expect(body.suggestions[0].confidence).toBe(100); // all 3 platforms
    expect(body.suggestions[0].source_platforms).toEqual(['youtube', 'spotify', 'itunes']);
  });

  it('Spotify/iTunes failures do not crash the route (YouTube still works)', async () => {
    mockYt.mockResolvedValue({
      platform: 'youtube',
      suggestions: [{ keyword: 'drache', rank: 1 }],
    });
    mockSpotify.mockRejectedValue(new Error('spotify 503'));
    mockItunes.mockRejectedValue(new Error('itunes timeout'));

    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [{ keyword: 'drache', yt_rank: 1, ...baseSignalRow }],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ query: 'drache', language: 'de' }) as never);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.suggestions).toHaveLength(1);
    expect(body.suggestions[0].confidence).toBe(33); // only YouTube
    expect(body.suggestions[0].source_platforms).toEqual(['youtube']);
  });

  it('preserves YouTube rank order in the response', async () => {
    mockYt.mockResolvedValue({
      platform: 'youtube',
      suggestions: [
        { keyword: 'drache', rank: 1 },
        { keyword: 'zauberer', rank: 2 },
        { keyword: 'fee', rank: 3 },
      ],
    });

    // DB returns rows in reversed order — route must re-sort.
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [
            { keyword: 'fee', yt_rank: 3, ...baseSignalRow },
            { keyword: 'drache', yt_rank: 1, ...baseSignalRow },
            { keyword: 'zauberer', yt_rank: 2, ...baseSignalRow },
          ],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ query: 'fantasy', language: 'de' }) as never);
    const body = await res.json();

    expect(body.suggestions.map((s: { keyword: string }) => s.keyword)).toEqual([
      'drache',
      'zauberer',
      'fee',
    ]);
  });

  it('when YouTube is empty, falls back to bare query for Spotify/iTunes', async () => {
    mockYt.mockResolvedValue(emptyAdapterResult('youtube'));
    mockSpotify.mockResolvedValue({
      platform: 'spotify',
      suggestions: [{ keyword: 'drache', resultCount: 10 }],
    });

    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [
            {
              ...baseSignalRow,
              keyword: 'drache',
              spotify_result_count: 10,
            },
          ],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ query: 'drache', language: 'de' }) as never);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.suggestions).toHaveLength(1);
    expect(body.suggestions[0].keyword).toBe('drache');
    expect(body.suggestions[0].source_platforms).toEqual(['spotify']);
  });

  it('returns 401 when user is not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(buildRequest({ query: 'test', language: 'de' }) as never);
    expect(res.status).toBe(401);
  });

  it('accepts contentType parameter', async () => {
    mockYt.mockResolvedValue({
      platform: 'youtube',
      suggestions: [{ keyword: 'drache', rank: 1 }],
    });
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [{ keyword: 'drache', yt_rank: 1, ...baseSignalRow }],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);
    mockAdminClient.from = mockClient.from as typeof mockAdminClient.from;

    const res = await POST(
      buildRequest({ query: 'drache', language: 'de', contentType: 'audio' }) as never
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestions[0]).toHaveProperty('opportunity_score');
    expect(body.suggestions[0]).toHaveProperty('confidence');
  });
});
