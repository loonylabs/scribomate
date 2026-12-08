/**
 * Credits by Book API Tests
 * GET /api/usage/credits/by-book
 *
 * Aggregation runs server-side via the `get_credits_by_book` RPC, so the
 * mock returns the post-aggregation shape: `{ book_id, total_credits }[]`.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/usage/credits/by-book/route';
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

describe('GET /api/usage/credits/by-book', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns aggregated credits by book', async () => {
    const mockRpcResult = [
      { book_id: 'book-1', total_credits: 175 },
      { book_id: 'book-2', total_credits: 200 },
      { book_id: 'book-3', total_credits: 75 },
    ];

    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    mockClient.rpc = vi.fn().mockResolvedValue({ data: mockRpcResult, error: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({
      'book-1': 175,
      'book-2': 200,
      'book-3': 75,
    });
    expect(mockClient.rpc).toHaveBeenCalledWith('get_credits_by_book', {
      p_user_id: mockUserId,
    });
  });

  it('returns empty object when RPC returns no rows', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    mockClient.rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({});
  });

  it('coerces bigint-as-string total_credits to number', async () => {
    // PostgREST serializes BIGINT as a string in JSON. The route must coerce.
    const mockRpcResult = [
      { book_id: 'book-1', total_credits: '21582' },
    ];

    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    mockClient.rpc = vi.fn().mockResolvedValue({ data: mockRpcResult, error: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({ 'book-1': 21582 });
  });

  it('skips rows with null book_id defensively', async () => {
    // The RPC filters `book_id IS NOT NULL`, but the route guards anyway.
    const mockRpcResult = [
      { book_id: 'book-1', total_credits: 100 },
      { book_id: null, total_credits: 50 },
    ];

    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    mockClient.rpc = vi.fn().mockResolvedValue({ data: mockRpcResult, error: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({ 'book-1': 100 });
  });

  it('returns 500 when RPC errors', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    mockClient.rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'Database error', code: '42P01' },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to fetch credits data');
  });
});
