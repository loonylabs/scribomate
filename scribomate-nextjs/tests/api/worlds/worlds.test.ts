/**
 * Worlds API Route Tests
 * GET /api/worlds - List worlds
 * POST /api/worlds - Create world
 *
 * @since Entity Schema Refactoring
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/worlds/route';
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

describe('GET /api/worlds', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns list of worlds', async () => {
    // Arrange
    const mockWorlds = [
      {
        id: 'world-1',
        user_id: mockUserId,
        name: 'Fantasy World',
        description: 'A magical realm',
        default_genre: null,
        default_tone: null,
        cover_image_url: null,
        tags: ['fantasy', 'magic'],
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-02T00:00:00Z',
      },
      {
        id: 'world-2',
        user_id: mockUserId,
        name: 'Sci-Fi Universe',
        description: null,
        default_genre: 'science_fiction',
        default_tone: 'dramatic',
        cover_image_url: null,
        tags: [],
        created_at: '2024-01-03T00:00:00Z',
        updated_at: '2024-01-04T00:00:00Z',
      },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: mockWorlds, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.worlds).toHaveLength(2);
    expect(data.worlds[0].name).toBe('Fantasy World');
    expect(data.worlds[0].tags).toEqual(['fantasy', 'magic']);
  });

  it('returns empty array when no worlds exist', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: [], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.worlds).toEqual([]);
  });

  it('returns 500 when database error occurs', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: null, error: { message: 'Database error' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Internal server error');
  });
});

describe('POST /api/worlds', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/worlds', {
      method: 'POST',
      body: JSON.stringify({ name: 'New World' }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('creates world with name', async () => {
    // Arrange
    const mockWorld = {
      id: 'new-world-id',
      user_id: mockUserId,
      name: 'My New World',
      description: null,
      default_genre: null,
      default_tone: null,
      cover_image_url: null,
      tags: [],
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: mockWorld, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/worlds', {
      method: 'POST',
      body: JSON.stringify({ name: 'My New World' }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.world.name).toBe('My New World');
    expect(data.world.id).toBe('new-world-id');
  });

  it('creates world with default name when not provided', async () => {
    // Arrange
    const mockWorld = {
      id: 'new-world-id',
      user_id: mockUserId,
      name: 'Untitled World',
      description: null,
      default_genre: null,
      default_tone: null,
      cover_image_url: null,
      tags: [],
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: mockWorld, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/worlds', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
  });

  it('returns 500 when database error occurs', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        worlds: { data: null, error: { message: 'Insert failed' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/worlds', {
      method: 'POST',
      body: JSON.stringify({ name: 'New World' }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Internal server error');
  });
});
