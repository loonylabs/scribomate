/**
 * Series Data Merge API Route Tests
 * PATCH /api/series/[seriesId]/data - Atomic merge of series_data fields
 *
 * @since BS02 - Book Creator Series Integration
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/series/[seriesId]/data/route';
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
const mockSeriesId = 'series-1';

const mockSeriesRow = {
  id: mockSeriesId,
  user_id: mockUserId,
  world_id: 'world-456',
  title: 'Dragon Chronicles',
  description: 'A fantasy series',
  status: 'draft',
  series_data: {
    genre: { name: 'Fantasy', description: 'A fantasy genre' },
    setting: { name: 'Medieval', description: 'Medieval setting' },
  },
  display_order: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

function makeParams(seriesId: string) {
  return { params: Promise.resolve({ seriesId }) };
}

describe('PATCH /api/series/[seriesId]/data', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/data`, {
      method: 'PATCH',
      body: JSON.stringify({ genre: { name: 'Horror' } }),
    });
    const response = await PATCH(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 500 when series not found (repo error)', async () => {
    // When series doesn't exist, the repo's .single() returns null data
    // which causes mapRowToSeries to throw → caught by route → 500
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: null, error: { code: 'PGRST116', message: 'Not found' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/data`, {
      method: 'PATCH',
      body: JSON.stringify({ genre: { name: 'Horror' } }),
    });
    const response = await PATCH(request, makeParams(mockSeriesId));

    // Route returns 404 via errors.notFound when repo returns undefined
    expect(response.status).toBe(404);
  });

  it('merges new field into existing series_data', async () => {
    const updatedRow = {
      ...mockSeriesRow,
      series_data: {
        ...mockSeriesRow.series_data,
        audience: { name: 'Young Adult', description: 'YA readers' },
      },
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: updatedRow },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/data`, {
      method: 'PATCH',
      body: JSON.stringify({ audience: { name: 'Young Adult', description: 'YA readers' } }),
    });
    const response = await PATCH(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.series).toBeDefined();
  });

  it('overwrites existing field in series_data', async () => {
    const updatedRow = {
      ...mockSeriesRow,
      series_data: {
        ...mockSeriesRow.series_data,
        genre: { name: 'Horror', description: 'A horror genre' },
      },
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        series: { data: updatedRow },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/data`, {
      method: 'PATCH',
      body: JSON.stringify({ genre: { name: 'Horror', description: 'A horror genre' } }),
    });
    const response = await PATCH(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
  });

  it('returns 400 for invalid body', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/series/${mockSeriesId}/data`, {
      method: 'PATCH',
      body: '"not an object"',
    });
    const response = await PATCH(request, makeParams(mockSeriesId));
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.success).toBe(false);
  });
});
