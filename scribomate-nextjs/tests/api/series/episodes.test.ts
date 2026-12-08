/**
 * Series Episodes API Route Tests
 * POST /api/series/[seriesId]/episodes - Create episode
 * PUT /api/series/[seriesId]/episodes/[episodeId] - Update episode
 * DELETE /api/series/[seriesId]/episodes/[episodeId] - Delete episode
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/series/[seriesId]/episodes/route';
import { PUT, DELETE } from '@/app/api/series/[seriesId]/episodes/[episodeId]/route';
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
    deleteEpisode: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

const mockUserId = 'user-123';
const mockSeriesId = 'series-1';
const mockEpisodeId = 'episode-1';

const mockSeriesRow = {
  id: mockSeriesId,
  user_id: mockUserId,
  world_id: 'world-456',
  title: 'Dragon Chronicles',
  description: '',
  status: 'draft',
  series_data: {},
  display_order: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const mockEpisodeRow = {
  id: mockEpisodeId,
  series_id: mockSeriesId,
  book_id: null,
  whiteboard_session_id: null,
  episode_number: 1,
  title: 'Episode 2',
  description: 'The sequel',
  status: 'idea',
  display_order: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

function makeEpisodeParams(seriesId: string) {
  return { params: Promise.resolve({ seriesId }) };
}

function makeEpisodeByIdParams(seriesId: string, episodeId: string) {
  return { params: Promise.resolve({ seriesId, episodeId }) };
}

describe('POST /api/series/[seriesId]/episodes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/episodes`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Episode 2' }),
    });
    const response = await POST(request, makeEpisodeParams(mockSeriesId));

    expect(response.status).toBe(401);
  });

  it('creates episode with idea status', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: mockSeriesRow, error: null },
        series_episodes: { data: mockEpisodeRow, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/episodes`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Episode 2', description: 'The sequel' }),
    });
    const response = await POST(request, makeEpisodeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.episode.status).toBe('idea');
    expect(data.episode.bookId).toBeNull();
  });

  it('returns 400 when title is missing', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: mockSeriesRow, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/episodes`, {
      method: 'POST',
      body: JSON.stringify({ description: 'No title' }),
    });
    const response = await POST(request, makeEpisodeParams(mockSeriesId));

    expect(response.status).toBe(400);
  });
});

describe('PUT /api/series/[seriesId]/episodes/[episodeId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/series/${mockSeriesId}/episodes/${mockEpisodeId}`,
      { method: 'PUT', body: JSON.stringify({ status: 'in_progress' }) }
    );
    const response = await PUT(request, makeEpisodeByIdParams(mockSeriesId, mockEpisodeId));

    expect(response.status).toBe(401);
  });

  it('links book to episode', async () => {
    const updatedEpisode = { ...mockEpisodeRow, book_id: 'b2c3d4e5-f6a7-4b8c-9d0e-f1a2b3c4d5e6', status: 'in_progress' };
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: mockSeriesRow, error: null },
        series_episodes: { data: updatedEpisode, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/series/${mockSeriesId}/episodes/${mockEpisodeId}`,
      { method: 'PUT', body: JSON.stringify({ bookId: 'b2c3d4e5-f6a7-4b8c-9d0e-f1a2b3c4d5e6', status: 'in_progress' }) }
    );
    const response = await PUT(request, makeEpisodeByIdParams(mockSeriesId, mockEpisodeId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.episode.bookId).toBe('b2c3d4e5-f6a7-4b8c-9d0e-f1a2b3c4d5e6');
    expect(data.episode.status).toBe('in_progress');
  });

  it('returns 400 when no fields provided', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: mockSeriesRow, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/series/${mockSeriesId}/episodes/${mockEpisodeId}`,
      { method: 'PUT', body: JSON.stringify({}) }
    );
    const response = await PUT(request, makeEpisodeByIdParams(mockSeriesId, mockEpisodeId));

    expect(response.status).toBe(400);
  });
});

describe('DELETE /api/series/[seriesId]/episodes/[episodeId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/series/${mockSeriesId}/episodes/${mockEpisodeId}`,
      { method: 'DELETE' }
    );
    const response = await DELETE(request, makeEpisodeByIdParams(mockSeriesId, mockEpisodeId));

    expect(response.status).toBe(401);
  });

  it('deletes episode successfully', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: mockSeriesRow, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    vi.mocked(EntityCascadeService.deleteEpisode).mockResolvedValue({
      success: true,
      deleted: { book: false, series: false },
      errors: [],
    });

    const request = new NextRequest(
      `http://localhost/api/series/${mockSeriesId}/episodes/${mockEpisodeId}`,
      { method: 'DELETE' }
    );
    const response = await DELETE(request, makeEpisodeByIdParams(mockSeriesId, mockEpisodeId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(EntityCascadeService.deleteEpisode).toHaveBeenCalledWith(
      mockEpisodeId, mockSeriesId, mockUserId, undefined
    );
  });
});
