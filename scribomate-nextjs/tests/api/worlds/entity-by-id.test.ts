/**
 * Entity by ID API Route Tests
 * GET /api/worlds/[worldId]/entities/[entityId] - Get entity
 * PUT /api/worlds/[worldId]/entities/[entityId] - Update entity
 * DELETE /api/worlds/[worldId]/entities/[entityId] - Delete entity
 *
 * @since Entity Schema Refactoring
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT, DELETE } from '@/app/api/worlds/[worldId]/entities/[entityId]/route';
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

import { createClient } from '@/lib/supabase/server';

const createRouteParams = (worldId: string, entityId: string) => ({
  params: Promise.resolve({ worldId, entityId }),
});

describe('GET /api/worlds/[worldId]/entities/[entityId]', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';
  const mockEntityId = 'entity-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`
    );

    // Act
    const response = await GET(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns entity when found', async () => {
    // Arrange
    const mockEntity = {
      id: mockEntityId,
      user_id: mockUserId,
      world_id: mockWorldId,
      entity_type: 'character',
      name: 'Hero',
      description: 'The protagonist',
      data: { appearance: 'tall', strengths: ['courage'] },
      tags: ['main'],
      display_order: 0,
      is_template: false,
      template_source_id: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: mockEntity, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`
    );

    // Act
    const response = await GET(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.entity.id).toBe(mockEntityId);
    expect(data.entity.name).toBe('Hero');
    expect(data.entity.entityType).toBe('character');
  });

  it('returns 404 when entity not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`
    );

    // Act
    const response = await GET(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Entity not found');
  });

  it('returns 404 when entity belongs to different world', async () => {
    // Arrange
    const mockEntity = {
      id: mockEntityId,
      user_id: mockUserId,
      world_id: 'different-world-id', // Different world!
      entity_type: 'character',
      name: 'Hero',
      description: null,
      data: {},
      tags: [],
      display_order: 0,
      is_template: false,
      template_source_id: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: mockEntity, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`
    );

    // Act
    const response = await GET(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Entity not found');
  });
});

describe('PUT /api/worlds/[worldId]/entities/[entityId]', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';
  const mockEntityId = 'entity-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ name: 'Updated Name' }),
      }
    );

    // Act
    const response = await PUT(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('updates entity successfully', async () => {
    // Arrange
    const existingEntity = {
      id: mockEntityId,
      user_id: mockUserId,
      world_id: mockWorldId,
      entity_type: 'character',
      name: 'Hero',
      description: null,
      data: {},
      tags: [],
      display_order: 0,
      is_template: false,
      template_source_id: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const updatedEntity = {
      ...existingEntity,
      name: 'Updated Hero',
      description: 'New description',
      data: { strength: 10 },
      tags: ['updated'],
      updated_at: '2024-01-03T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    // Mock loadById (first call) and update (second call)
    let callCount = 0;
    mockClient.from = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        // loadById
        return createMockQueryBuilder(existingEntity, null);
      } else {
        // update
        return createMockQueryBuilder(updatedEntity, null);
      }
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          name: 'Updated Hero',
          description: 'New description',
          data: { strength: 10 },
          tags: ['updated'],
        }),
      }
    );

    // Act
    const response = await PUT(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.entity.name).toBe('Updated Hero');
  });

  it('returns 404 when entity not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ name: 'Updated Name' }),
      }
    );

    // Act
    const response = await PUT(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Entity not found');
  });

  it('returns 404 when entity belongs to different world', async () => {
    // Arrange
    const mockEntity = {
      id: mockEntityId,
      user_id: mockUserId,
      world_id: 'different-world-id',
      entity_type: 'character',
      name: 'Hero',
      description: null,
      data: {},
      tags: [],
      display_order: 0,
      is_template: false,
      template_source_id: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: mockEntity, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ name: 'Updated Name' }),
      }
    );

    // Act
    const response = await PUT(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Entity not found');
  });
});

describe('DELETE /api/worlds/[worldId]/entities/[entityId]', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';
  const mockEntityId = 'entity-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      { method: 'DELETE' }
    );

    // Act
    const response = await DELETE(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('deletes entity successfully', async () => {
    // Arrange
    const existingEntity = {
      id: mockEntityId,
      user_id: mockUserId,
      world_id: mockWorldId,
      entity_type: 'character',
      name: 'Hero',
      description: null,
      data: {},
      tags: [],
      display_order: 0,
      is_template: false,
      template_source_id: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    // Mock loadById (first call) and delete (second call)
    let callCount = 0;
    mockClient.from = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        // loadById
        return createMockQueryBuilder(existingEntity, null);
      } else {
        // delete
        return {
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          }),
        };
      }
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      { method: 'DELETE' }
    );

    // Act
    const response = await DELETE(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
  });

  it('returns 404 when entity not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      { method: 'DELETE' }
    );

    // Act
    const response = await DELETE(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Entity not found');
  });

  it('returns 404 when entity belongs to different world', async () => {
    // Arrange
    const mockEntity = {
      id: mockEntityId,
      user_id: mockUserId,
      world_id: 'different-world-id',
      entity_type: 'character',
      name: 'Hero',
      description: null,
      data: {},
      tags: [],
      display_order: 0,
      is_template: false,
      template_source_id: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: mockEntity, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/worlds/${mockWorldId}/entities/${mockEntityId}`,
      { method: 'DELETE' }
    );

    // Act
    const response = await DELETE(request, createRouteParams(mockWorldId, mockEntityId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Entity not found');
  });
});
