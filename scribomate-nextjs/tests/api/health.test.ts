/**
 * Health Endpoint Tests
 * GET /api/health
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/health/route';
import { createMockSupabaseClient } from '../mocks/supabase';

// Mock the server Supabase client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

import { createClient } from '@/lib/supabase/server';

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns healthy status when database is accessible', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        books: { data: { count: 1 }, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.status).toBe('healthy');
    expect(data.checks.database).toBe(true);
    expect(data.timestamp).toBeDefined();
    expect(data.responseTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('returns unhealthy status when database fails', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        books: { data: null, error: { message: 'Connection refused' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(503);
    expect(data.status).toBe('unhealthy');
    expect(data.checks.database).toBe(false);
    expect(data.errors?.database).toBe('Connection refused');
  });

  it('returns healthy when no rows exist (empty table)', async () => {
    // Arrange - "No rows" error is OK, means DB is accessible
    const mockClient = createMockSupabaseClient({
      tables: {
        books: { data: null, error: { message: 'No rows returned' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert - "No rows" is treated as healthy (DB is accessible)
    expect(response.status).toBe(200);
    expect(data.status).toBe('healthy');
  });

  it('includes environment and version info', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: { books: { data: { count: 0 }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(data.environment).toBeDefined();
    expect(data.version).toBeDefined();
  });

  it('sets no-cache headers', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: { books: { data: { count: 0 }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();

    // Assert
    expect(response.headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate');
  });
});
