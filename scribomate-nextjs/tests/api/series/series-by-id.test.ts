/**
 * Series by ID API Route Tests
 * GET /api/series/[seriesId] - Get series with episodes
 * PUT /api/series/[seriesId] - Update series
 * DELETE /api/series/[seriesId] - Delete series
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT, DELETE } from '@/app/api/series/[seriesId]/route';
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

vi.mock('@/lib/services/entityCascade.service', () => ({
  EntityCascadeService: {
    deleteSeries: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

const mockUserId = 'user-123';
const mockSeriesId = 'series-1';

const mockSeriesRow = {
  id: mockSeriesId,
  user_id: mockUserId,
  world_id: 'world-456',
  title: 'Dragon Chronicles',
  description: 'A fantasy series',
  status: 'draft',
  series_data: { genre: { name: 'Fantasy' } },
  display_order: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const mockEpisodeRow = {
  id: 'episode-1',
  series_id: mockSeriesId,
  book_id: null,
  whiteboard_session_id: null,
  episode_number: 1,
  title: 'The Beginning',
  description: 'Episode one',
  status: 'idea',
  display_order: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

function makeParams(seriesId: string) {
  return { params: Promise.resolve({ seriesId }) };
}

describe('GET /api/series/[seriesId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`);
    const response = await GET(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('returns series with episodes', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: mockSeriesRow, error: null },
        series_episodes: { data: [mockEpisodeRow], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`);
    const response = await GET(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.series.title).toBe('Dragon Chronicles');
    expect(data.episodes).toHaveLength(1);
    expect(data.episodes[0].title).toBe('The Beginning');
  });

  it('returns 404 when series not found', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: null, error: { code: 'PGRST116', message: 'Not found' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/nonexistent`);
    const response = await GET(request, makeParams('nonexistent'));
    const data = await response.json();

    expect(response.status).toBe(404);
  });
});

describe('PUT /api/series/[seriesId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Updated' }),
    });
    const response = await PUT(request, makeParams(mockSeriesId));

    expect(response.status).toBe(401);
  });

  it('updates series title', async () => {
    const updatedRow = { ...mockSeriesRow, title: 'Updated Title' };
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: updatedRow, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Updated Title' }),
    });
    const response = await PUT(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.series.title).toBe('Updated Title');
  });

  it('updates series_data', async () => {
    const updatedRow = { ...mockSeriesRow, series_data: { genre: { name: 'Sci-Fi' } } };
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: updatedRow, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`, {
      method: 'PUT',
      body: JSON.stringify({ seriesData: { genre: { name: 'Sci-Fi' } } }),
    });
    const response = await PUT(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.series.seriesData.genre.name).toBe('Sci-Fi');
  });

  it('returns 400 when no fields provided', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`, {
      method: 'PUT',
      body: JSON.stringify({}),
    });
    const response = await PUT(request, makeParams(mockSeriesId));

    expect(response.status).toBe(400);
  });
});

describe('DELETE /api/series/[seriesId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`, { method: 'DELETE' });
    const response = await DELETE(request, makeParams(mockSeriesId));

    expect(response.status).toBe(401);
  });

  it('deletes series successfully', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: { series: { data: { id: mockSeriesId }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    vi.mocked(EntityCascadeService.deleteSeries).mockResolvedValue({
      success: true,
      deleted: { episodes: 1, books: 0, world: false },
      errors: [],
    });

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}`, { method: 'DELETE' });
    const response = await DELETE(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(EntityCascadeService.deleteSeries).toHaveBeenCalledWith(
      mockSeriesId, mockUserId, undefined
    );
  });
});
