/**
 * World Entities API Route Tests
 * GET /api/worlds/[worldId]/entities - List entities
 * POST /api/worlds/[worldId]/entities - Create entity
 *
 * @since Entity Schema Refactoring
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/worlds/[worldId]/entities/route';
import { createMockSupabaseClient } from '../../mocks/supabase';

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

const createRouteParams = (worldId: string) => ({
  params: Promise.resolve({ worldId }),
});

describe('GET /api/worlds/[worldId]/entities', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`);

    // Act
    const response = await GET(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns all entities for a world', async () => {
    // Arrange
    const mockEntities = [
      {
        id: 'entity-1',
        user_id: mockUserId,
        world_id: mockWorldId,
        entity_type: 'character',
        name: 'Hero',
        description: 'The protagonist',
        data: { appearance: 'tall' },
        tags: ['main'],
        display_order: 0,
        is_template: false,
        template_source_id: null,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-02T00:00:00Z',
      },
      {
        id: 'entity-2',
        user_id: mockUserId,
        world_id: mockWorldId,
        entity_type: 'location',
        name: 'Castle',
        description: 'A grand castle',
        data: {},
        tags: [],
        display_order: 1,
        is_template: false,
        template_source_id: null,
        created_at: '2024-01-03T00:00:00Z',
        updated_at: '2024-01-04T00:00:00Z',
      },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: mockEntities, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`);

    // Act
    const response = await GET(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.entities).toHaveLength(2);
    expect(data.entities[0].name).toBe('Hero');
    expect(data.entities[0].entityType).toBe('character');
  });

  it('filters entities by type when provided', async () => {
    // Arrange
    const mockEntities = [
      {
        id: 'entity-1',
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
      },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: mockEntities, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities?type=character`);

    // Act
    const response = await GET(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.entities).toHaveLength(1);
    expect(data.entities[0].entityType).toBe('character');
  });

  it('returns empty array when no entities exist', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: [], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`);

    // Act
    const response = await GET(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.entities).toEqual([]);
  });
});

describe('POST /api/worlds/[worldId]/entities', () => {
  const mockUserId = 'user-123';
  const mockWorldId = 'world-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`, {
      method: 'POST',
      body: JSON.stringify({ entityType: 'character', name: 'Hero' }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns 400 when entityType is missing', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`, {
      method: 'POST',
      body: JSON.stringify({ name: 'Hero' }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('entityType and name are required');
  });

  it('returns 400 when name is missing', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`, {
      method: 'POST',
      body: JSON.stringify({ entityType: 'character' }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('entityType and name are required');
  });

  it('returns 400 when entityType is invalid', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`, {
      method: 'POST',
      body: JSON.stringify({ entityType: 'invalid_type', name: 'Test' }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toContain('Invalid entityType');
  });

  it('creates entity with valid input', async () => {
    // Arrange
    const mockEntity = {
      id: 'new-entity-id',
      user_id: mockUserId,
      world_id: mockWorldId,
      entity_type: 'character',
      name: 'New Hero',
      description: 'A brave hero',
      data: { appearance: 'tall', strengths: ['courage'] },
      tags: ['protagonist'],
      display_order: 0,
      is_template: false,
      template_source_id: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: mockEntity, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`, {
      method: 'POST',
      body: JSON.stringify({
        entityType: 'character',
        name: 'New Hero',
        description: 'A brave hero',
        data: { appearance: 'tall', strengths: ['courage'] },
        tags: ['protagonist'],
      }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.entity.name).toBe('New Hero');
    expect(data.entity.entityType).toBe('character');
    expect(data.entity.id).toBe('new-entity-id');
  });

  it('creates entity for each valid type', async () => {
    const validTypes = ['character', 'location', 'faction', 'item', 'lore_rule', 'event'];

    for (const entityType of validTypes) {
      // Arrange
      const mockEntity = {
        id: `entity-${entityType}`,
        user_id: mockUserId,
        world_id: mockWorldId,
        entity_type: entityType,
        name: `Test ${entityType}`,
        description: null,
        data: {},
        tags: [],
        display_order: 0,
        is_template: false,
        template_source_id: null,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          entities: { data: mockEntity, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`, {
        method: 'POST',
        body: JSON.stringify({ entityType, name: `Test ${entityType}` }),
      });

      // Act
      const response = await POST(request, createRouteParams(mockWorldId));

      // Assert
      expect(response.status).toBe(201);
    }
  });

  it('returns 500 when database error occurs', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        entities: { data: null, error: { message: 'Insert failed' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/worlds/${mockWorldId}/entities`, {
      method: 'POST',
      body: JSON.stringify({ entityType: 'character', name: 'Hero' }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockWorldId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Internal server error');
  });
});
