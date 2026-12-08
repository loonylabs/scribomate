/**
 * World by ID API Route Tests
 * GET /api/worlds/[worldId] - Get world
 * PUT /api/worlds/[worldId] - Update world
 * DELETE /api/worlds/[worldId] - Delete world
 *
 * @since Entity Schema Refactoring
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT, DELETE } from '@/app/api/worlds/[worldId]/route';
import { createMockSupabaseClient, createMockQueryBuilder } from '../../mocks/supabase';

// Mock dependencies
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
    deleteWorld: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

const createRouteParams = (worldId: string) => ({
  params: Promise.resolve({ worldId }),
});

describe('GET /api/worlds/[worldId]', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`);

    // Act
    const response = await GET(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns world when found', async () => {
    // Arrange
    const mockWorld = {
      id: mockWorldId,
      user_id: mockUserId,
      name: 'Fantasy World',
      description: 'A magical realm',
      default_genre: 'fantasy',
      default_tone: 'dramatic',
      cover_image_url: null,
      tags: ['fantasy'],
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: mockWorld, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`);

    // Act
    const response = await GET(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.world.id).toBe(mockWorldId);
    expect(data.world.name).toBe('Fantasy World');
  });

  it('returns 404 when world not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`);

    // Act
    const response = await GET(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('World not found');
  });
});

describe('PUT /api/worlds/[worldId]', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`, {
      method: 'PUT',
      body: JSON.stringify({ name: 'Updated Name' }),
    });

    // Act
    const response = await PUT(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('updates world successfully', async () => {
    // Arrange
    const updatedWorld = {
      id: mockWorldId,
      user_id: mockUserId,
      name: 'Updated World',
      description: 'New description',
      default_genre: 'science_fiction',
      default_tone: 'humorous',
      cover_image_url: null,
      tags: ['scifi', 'comedy'],
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-03T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: updatedWorld, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: 'Updated World',
        description: 'New description',
        defaultGenre: 'science_fiction',
        defaultTone: 'humorous',
        tags: ['scifi', 'comedy'],
      }),
    });

    // Act
    const response = await PUT(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.world.name).toBe('Updated World');
  });

  it('returns 500 when update fails', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: null, error: { message: 'Update failed' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`, {
      method: 'PUT',
      body: JSON.stringify({ name: 'Updated Name' }),
    });

    // Act
    const response = await PUT(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Internal server error');
  });
});

describe('DELETE /api/worlds/[worldId]', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('cascade deletes world and its books', async () => {
    // Arrange — pre-check SELECT returns existing world
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: { worlds: { data: { id: mockWorldId }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    vi.mocked(EntityCascadeService.deleteWorld).mockResolvedValue({
      success: true,
      deleted: { books: 1, series: 0, entities: 3 },
      errors: [],
    });

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.deleted.books).toBe(1);
    expect(EntityCascadeService.deleteWorld).toHaveBeenCalledWith(
      mockWorldId, mockUserId, undefined
    );
  });

  it('cascade deletes world with no books', async () => {
    // Arrange — pre-check SELECT returns existing world
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: { worlds: { data: { id: mockWorldId }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    vi.mocked(EntityCascadeService.deleteWorld).mockResolvedValue({
      success: true,
      deleted: { books: 0, series: 0, entities: 0 },
      errors: [],
    });

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.deleted.books).toBe(0);
  });
});
