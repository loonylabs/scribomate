/**
 * Tests for GET /api/users/usage
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/users/usage/route';
import { createMockSupabaseClient } from '../../mocks/supabase';
import { NextRequest } from 'next/server';

// Mock createClient
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Mock getAdminClient
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(),
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Helper to create mock request with query params
function createMockRequest(params: Record<string, string> = {}): NextRequest {
  const url = new URL('http://localhost:3000/api/users/usage');
  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });
  return new NextRequest(url);
}

// Helper to create chainable Supabase query mock
function createChainableMock(data: unknown[], count: number | null = null, error: unknown = null) {
  const chainable = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data, error, count }),
  };
  return chainable;
}

describe('GET /api/users/usage', () => {
  const mockUserId = 'test-user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when user is not authenticated', async () => {
    // Arrange
    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: null })
    );

    const request = createMockRequest();

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('returns usage data with model_family column when authenticated', async () => {
    // Arrange - Mock usage logs with model_family (the fixed column name)
    const mockUsageLogs = [
      {
        id: 'log-1',
        created_at: '2024-01-15T10:00:00Z',
        operation_type: 'llm_call',
        endpoint: '/api/ai/character/create',
        model_name: 'claude-sonnet-4-5-20250902',
        model_family: 'claude-sonnet', // This is the key column we're testing
        provider: 'anthropic',
        input_tokens: 1000,
        output_tokens: 500,
        credits_deducted: 150,
        success: true,
        error_message: null,
      },
      {
        id: 'log-2',
        created_at: '2024-01-14T15:00:00Z',
        operation_type: 'tts',
        endpoint: '/api/tts/generate',
        model_name: 'tts-1',
        model_family: 'tts', // Fallback to operation_type when no model config
        provider: 'openai',
        input_tokens: 0,
        output_tokens: 0,
        credits_deducted: 50,
        success: true,
        error_message: null,
      },
    ];

    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    // Create chainable mock for filtered query
    const filteredQueryMock = createChainableMock(mockUsageLogs, 2);
    // Create chainable mock for all-time stats query
    const allTimeQueryMock = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ data: mockUsageLogs, error: null }),
    };

    const { getAdminClient } = await import('@/lib/supabase/admin');
    let callCount = 0;
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      from: vi.fn().mockImplementation(() => {
        callCount++;
        // First call is for filtered logs with pagination, second is for all-time stats
        return callCount === 1 ? filteredQueryMock : allTimeQueryMock;
      }),
    });

    const request = createMockRequest({ limit: '50', offset: '0' });

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.data).toBeDefined();
    expect(data.data.usage_logs).toHaveLength(2);

    // Verify model_family is present in response (the fix we're testing)
    expect(data.data.usage_logs[0].model_family).toBe('claude-sonnet');
    expect(data.data.usage_logs[1].model_family).toBe('tts');

    // Verify other fields
    expect(data.data.usage_logs[0].timestamp).toBe('2024-01-15T10:00:00Z');
    expect(data.data.usage_logs[0].operation_type).toBe('llm_call');
    expect(data.data.usage_logs[0].credits_deducted).toBe(150);

    // Verify pagination
    expect(data.data.pagination.total_count).toBe(2);
    expect(data.data.pagination.limit).toBe(50);
    expect(data.data.pagination.offset).toBe(0);
    expect(data.data.pagination.has_more).toBe(false);

    // Verify stats
    expect(data.data.stats.filtered_period.total_operations).toBe(2);
    expect(data.data.stats.filtered_period.total_credits_deducted).toBe(200);
    expect(data.data.stats.filtered_period.breakdown_by_model_family).toEqual({
      'claude-sonnet': 1,
      tts: 1,
    });
  });

  it('returns 500 when database query fails', async () => {
    // Arrange
    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    // Create failing chainable mock
    const failingMock = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'column "model_family" does not exist' },
        count: null,
      }),
    };

    const { getAdminClient } = await import('@/lib/supabase/admin');
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      from: vi.fn().mockReturnValue(failingMock),
    });

    const request = createMockRequest();

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to fetch usage history');
  });

  it('validates date parameters', async () => {
    // Arrange
    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const request = createMockRequest({ dateFrom: 'invalid-date' });

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
  });

  it('respects pagination parameters', async () => {
    // Arrange
    const mockLogs = Array.from({ length: 5 }, (_, i) => ({
      id: `log-${i}`,
      created_at: `2024-01-${15 - i}T10:00:00Z`,
      operation_type: 'llm_call',
      endpoint: '/api/ai/test',
      model_name: 'test-model',
      model_family: 'test-family',
      provider: 'test',
      input_tokens: 100,
      output_tokens: 50,
      credits_deducted: 10,
      success: true,
      error_message: null,
    }));

    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const filteredMock = createChainableMock(mockLogs.slice(0, 2), 5);
    const allTimeMock = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ data: mockLogs, error: null }),
    };

    const { getAdminClient } = await import('@/lib/supabase/admin');
    let callCount = 0;
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      from: vi.fn().mockImplementation(() => {
        callCount++;
        return callCount === 1 ? filteredMock : allTimeMock;
      }),
    });

    const request = createMockRequest({ limit: '2', offset: '0' });

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.data.usage_logs).toHaveLength(2);
    expect(data.data.pagination.total_count).toBe(5);
    expect(data.data.pagination.has_more).toBe(true);
  });

  it('returns empty array when no usage logs exist', async () => {
    // Arrange
    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const emptyMock = createChainableMock([], 0);
    const allTimeMock = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ data: [], error: null }),
    };

    const { getAdminClient } = await import('@/lib/supabase/admin');
    let callCount = 0;
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      from: vi.fn().mockImplementation(() => {
        callCount++;
        return callCount === 1 ? emptyMock : allTimeMock;
      }),
    });

    const request = createMockRequest();

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.data.usage_logs).toHaveLength(0);
    expect(data.data.stats.filtered_period.total_operations).toBe(0);
    expect(data.data.stats.filtered_period.total_credits_deducted).toBe(0);
  });
});
