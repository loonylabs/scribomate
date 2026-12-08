/**
 * R42 / lj02 — API tests for GET /api/jobs/llm/[id]/status
 *
 * The route relies on RLS for the "other user → 404" case (the cookie-bound
 * client is filtered automatically). We exercise the route's own logic:
 *   - 401 unauthenticated
 *   - 400 invalid UUID
 *   - 404 not-found / RLS-hidden
 *   - 200 own job
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/auth', async () => {
  const actual = await vi.importActual<object>('@/lib/api/auth');
  return {
    ...actual,
    requireAuthWithClient: vi.fn(),
  };
});

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { requireAuthWithClient, AuthenticationError } from '@/lib/api/auth';
import { GET } from '@/app/api/jobs/llm/[id]/status/route';

const mockRequireAuth = vi.mocked(requireAuthWithClient);

function makeChainableMock(finalResult: { data: unknown; error: unknown }) {
  // Supabase chain: from().select().eq().maybeSingle()
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq']) {
    (chain as Record<string, unknown>)[method] = vi.fn().mockReturnValue(chain);
  }
  (chain as Record<string, unknown>).maybeSingle = vi.fn().mockResolvedValue(finalResult);
  return chain;
}

function makeRequest(): NextRequest {
  return new NextRequest('http://localhost/api/jobs/llm/123/status', { method: 'GET' });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/jobs/llm/[id]/status', () => {
  it('returns 401 when unauthenticated', async () => {
    mockRequireAuth.mockRejectedValueOnce(new AuthenticationError());

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(401);
  });

  it('returns 400 for invalid UUID format', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      // SupabaseClient is unused on the early-return path; cast for the test
      supabase: {} as never,
    });

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: 'not-a-uuid' }),
    });

    expect(response.status).toBe(400);
  });

  it('returns 404 when job is not found (or RLS-hidden)', async () => {
    const chainMock = makeChainableMock({ data: null, error: null });
    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      supabase: { from: vi.fn().mockReturnValue(chainMock) } as never,
    });

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(404);
  });

  it('returns 200 with the job row when found', async () => {
    const jobRow = {
      id: '11111111-1111-1111-1111-111111111111',
      user_id: 'user-1',
      status: 'completed',
      result_data: { text: 'hello' },
      credits_actual: 100,
    };
    const chainMock = makeChainableMock({ data: jobRow, error: null });
    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      supabase: { from: vi.fn().mockReturnValue(chainMock) } as never,
    });

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.data).toEqual(jobRow);
  });

  it('returns 500 when supabase reports an error', async () => {
    const chainMock = makeChainableMock({
      data: null,
      error: { message: 'boom' },
    });
    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      supabase: { from: vi.fn().mockReturnValue(chainMock) } as never,
    });

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(500);
  });
});
