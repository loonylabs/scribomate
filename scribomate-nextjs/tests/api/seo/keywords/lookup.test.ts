/**
 * GET /api/seo/keywords/lookup — route tests (Story kwi03).
 *
 * The lookup route is intentionally fail-soft: validation errors and
 * DB errors both return `{ suggestions: [] }` rather than 4xx/5xx,
 * because the route is hit on every keystroke in an autocomplete and
 * transient failures should not flash red error UI at the user.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { GET } from '@/app/api/seo/keywords/lookup/route';
import { createClient } from '@/lib/supabase/server';
import { createMockSupabaseClient } from '../../../mocks/supabase';

function buildRequest(queryString: string): Request {
  return new Request(`http://localhost/api/seo/keywords/lookup?${queryString}`);
}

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

describe('GET /api/seo/keywords/lookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await GET(buildRequest('q=drache&language=de') as never);
    expect(res.status).toBe(401);
  });

  it('returns empty suggestions when query is missing', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await GET(buildRequest('language=de') as never);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestions).toEqual([]);
  });

  it('returns empty suggestions when query is too short', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await GET(buildRequest('q=a&language=de') as never);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestions).toEqual([]);
  });

  it('returns empty suggestions on invalid language', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await GET(buildRequest('q=drache&language=fr') as never);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestions).toEqual([]);
  });

  it('returns suggestions with computed scores', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [
            { ...baseRow, keyword: 'drache', yt_rank: 1 },
            { ...baseRow, keyword: 'drachen kinder', yt_rank: 3 },
          ],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await GET(buildRequest('q=drache&language=de&contentType=video') as never);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.suggestions).toHaveLength(2);
    expect(body.suggestions[0]).toMatchObject({
      keyword: 'drache',
      opportunity_score: expect.any(Number),
      confidence: 33,
      source_platforms: ['youtube'],
    });
  });

  it('defaults contentType to video when not provided', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [{ ...baseRow, keyword: 'drache', yt_rank: 1 }],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await GET(buildRequest('q=drache&language=de') as never);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestions).toHaveLength(1);
  });

  it('fails soft when DB query errors', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: null,
          error: { message: 'connection refused' },
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await GET(buildRequest('q=drache&language=de') as never);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestions).toEqual([]);
  });
});
