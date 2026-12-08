/**
 * Series API Route Tests
 * GET /api/series - List series
 * POST /api/series - Create series
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/series/route';
import { createMockSupabaseClient } from '../../mocks/supabase';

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

import { createClient } from '@/lib/supabase/server';

const mockUserId = 'user-123';
const mockWorldId = 'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5';

const mockSeriesRow = {
  id: 'series-1',
  user_id: mockUserId,
  world_id: mockWorldId,
  title: 'Dragon Chronicles',
  description: 'A fantasy series',
  status: 'draft',
  series_data: { genre: { name: 'Fantasy' } },
  display_order: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('GET /api/series', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET(new NextRequest("https://test/api/series"));
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('returns list of series', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: [mockSeriesRow], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET(new NextRequest("https://test/api/series"));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.series).toHaveLength(1);
    expect(data.series[0].title).toBe('Dragon Chronicles');
    expect(data.series[0].worldId).toBe(mockWorldId);
  });

  it('returns empty array when no series exist', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: [], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET(new NextRequest("https://test/api/series"));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.series).toEqual([]);
  });

  it('returns 500 when database error occurs', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: null, error: { message: 'Database error' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET(new NextRequest("https://test/api/series"));
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
  });
});

describe('POST /api/series', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/series', {
      method: 'POST',
      body: JSON.stringify({ worldId: mockWorldId, title: 'Test' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('creates series with worldId and title', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: mockSeriesRow, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/series', {
      method: 'POST',
      body: JSON.stringify({ worldId: mockWorldId, title: 'Dragon Chronicles' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.series.title).toBe('Dragon Chronicles');
  });

  it('returns 400 when worldId is missing', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/series', {
      method: 'POST',
      body: JSON.stringify({ title: 'No World' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
  });

  it('returns 400 when title is missing', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/series', {
      method: 'POST',
      body: JSON.stringify({ worldId: mockWorldId }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
  });
});
