/**
 * POST /api/seo/keywords/meta — batch metadata lookup (kwi03 post-QA).
 *
 * Returns one row per requested keyword, with computed score +
 * confidence + per-platform raw signals. Keywords with no DB row
 * yield null-filled entries (the caller still wants to know they
 * were asked about).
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

import { POST } from '@/app/api/seo/keywords/meta/route';
import { createClient } from '@/lib/supabase/server';
import { createMockSupabaseClient } from '../../../mocks/supabase';

function buildRequest(body: unknown): Request {
  return new Request('http://localhost/api/seo/keywords/meta', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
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

describe('POST /api/seo/keywords/meta', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('returns 401 when unauthenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await POST(buildRequest({ keywords: ['x'], language: 'de' }) as never);
    expect(res.status).toBe(401);
  });

  it('returns 400 when keywords array is empty', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'u1' } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await POST(buildRequest({ keywords: [], language: 'de' }) as never);
    expect(res.status).toBe(400);
  });

  it('returns meta for each requested keyword with computed score', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [
            { ...baseRow, keyword: 'drache', yt_rank: 1 },
            { ...baseRow, keyword: 'einhorn', yt_rank: 5, spotify_result_count: 10 },
          ],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await POST(
      buildRequest({ keywords: ['drache', 'einhorn'], language: 'de', contentType: 'video' }) as never
    );
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.meta).toHaveLength(2);
    expect(body.meta[0]).toMatchObject({
      keyword: 'drache',
      opportunity_score: expect.any(Number),
      confidence: 33,
      source_platforms: ['youtube'],
      yt_rank: 1,
    });
    expect(body.meta[1]).toMatchObject({
      keyword: 'einhorn',
      confidence: 67,
      source_platforms: ['youtube', 'spotify'],
    });
  });

  it('returns null-filled rows for unknown keywords', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: [],
          error: null,
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await POST(
      buildRequest({ keywords: ['unknown'], language: 'de' }) as never
    );
    const body = await res.json();

    expect(body.meta).toHaveLength(1);
    expect(body.meta[0]).toMatchObject({
      keyword: 'unknown',
      opportunity_score: null,
      confidence: 0,
      source_platforms: [],
      yt_rank: null,
    });
  });

  it('normalises keywords to lowercase and dedups before querying', async () => {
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

    const res = await POST(
      buildRequest({ keywords: ['DRACHE', 'drache', 'Drache'], language: 'de' }) as never
    );
    const body = await res.json();

    // Dedup + lowercase → single result.
    expect(body.meta).toHaveLength(1);
    expect(body.meta[0].keyword).toBe('drache');
  });

  it('returns empty meta when DB errors (fail-soft)', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: 'u1' },
      tables: {
        seo_keyword_signals: {
          data: null,
          error: { message: 'boom' },
        },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const res = await POST(
      buildRequest({ keywords: ['x'], language: 'de' }) as never
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.meta).toEqual([]);
  });
});
