/**
 * Tests for GET /api/users/quota
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/users/quota/route';
import { createMockSupabaseClient } from '../../mocks/supabase';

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

describe('GET /api/users/quota', () => {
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

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns quota data when user is authenticated', async () => {
    // Arrange
    const mockQuotaData = {
      tier: 'registered',
      display_name: 'Registered User',
      period_start_date: '2024-01-01T00:00:00Z',
      period_end_date: '2024-02-01T00:00:00Z',
      credits_total: 100000,
      credits_remaining: 75000,
      credits_used: 25000,
      allowed_providers: ['openai', 'anthropic', 'google'],
    };

    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const { getAdminClient } = await import('@/lib/supabase/admin');
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      rpc: vi.fn(() => Promise.resolve({ data: [mockQuotaData], error: null })),
    });

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.quota).toBeDefined();
    expect(data.quota.tier).toBe('registered');
    expect(data.quota.displayName).toBe('Registered User');
    expect(data.quota.credits.total).toBe(100000);
    expect(data.quota.credits.remaining).toBe(75000);
    expect(data.quota.credits.used).toBe(25000);
    expect(data.quota.credits.percentage).toBe(75);
    expect(data.quota.allowedProviders).toEqual(['openai', 'anthropic', 'google']);
    // Legacy fields should be 0
    expect(data.quota.llm.budget).toBe(0);
    expect(data.quota.tts.limit).toBe(0);
  });

  it('returns 404 when no quota found', async () => {
    // Arrange
    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const { getAdminClient } = await import('@/lib/supabase/admin');
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      rpc: vi.fn(() => Promise.resolve({ data: [], error: null })),
    });

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Active quota not found');
  });

  it('returns 500 when RPC call fails', async () => {
    // Arrange
    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const { getAdminClient } = await import('@/lib/supabase/admin');
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      rpc: vi.fn(() => Promise.resolve({ data: null, error: { message: 'Database error' } })),
    });

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to fetch quota');
  });

  it('handles zero credits correctly', async () => {
    // Arrange
    const mockQuotaData = {
      tier: 'free',
      display_name: 'Free User',
      period_start_date: '2024-01-01T00:00:00Z',
      period_end_date: '2024-02-01T00:00:00Z',
      credits_total: 10000,
      credits_remaining: 0,
      credits_used: 10000,
      allowed_providers: ['openai'],
    };

    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const { getAdminClient } = await import('@/lib/supabase/admin');
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      rpc: vi.fn(() => Promise.resolve({ data: [mockQuotaData], error: null })),
    });

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.quota.credits.remaining).toBe(0);
    expect(data.quota.credits.percentage).toBe(0);
  });

  it('handles null values in quota data gracefully', async () => {
    // Arrange
    const mockQuotaData = {
      tier: 'registered',
      display_name: 'Test User',
      period_start_date: '2024-01-01T00:00:00Z',
      period_end_date: '2024-02-01T00:00:00Z',
      credits_total: null,
      credits_remaining: null,
      credits_used: null,
      allowed_providers: null,
    };

    const { createClient } = await import('@/lib/supabase/server');
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(
      createMockSupabaseClient({ user: { id: mockUserId } })
    );

    const { getAdminClient } = await import('@/lib/supabase/admin');
    (getAdminClient as ReturnType<typeof vi.fn>).mockReturnValue({
      rpc: vi.fn(() => Promise.resolve({ data: [mockQuotaData], error: null })),
    });

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.quota.credits.total).toBe(0);
    expect(data.quota.credits.remaining).toBe(0);
    expect(data.quota.credits.used).toBe(0);
    expect(data.quota.credits.percentage).toBe(0);
  });
});
