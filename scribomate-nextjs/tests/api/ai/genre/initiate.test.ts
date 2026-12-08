/**
 * R42 / lj04 — Pilot: API tests for POST /api/ai/genre/create/initiate
 *
 * Mocked-mode tests — verify auth + validation behavior without hitting
 * the real LLM provider. Live-LLM Compare-Mode tests live in
 * tests/integration/db/ and run with RUN_LOCAL_DB_TESTS=1.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Mock cookie-bound user client BEFORE the route module import
const mockGetUser = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

// Mock the underlying createGenreUseCase to avoid real LLM calls
vi.mock('@/usecases/ai-usecases/book-creator', () => ({
  createGenreUseCase: {
    execute: vi.fn().mockResolvedValue({
      genres: [{ name: 'Mock Genre', description: 'd' }],
      model: 'gemini-3-flash-preview',
      provider: 'google',
      inputTokens: 100,
      outputTokens: 50,
      costDollars: 0.0001,
    }),
  },
}));

// Mock the orchestrator's service-role client + RPCs at module level so we
// don't need a live DB just to verify auth/validation behavior.
const mockRpc = vi.fn();
vi.mock('@/lib/services/jobs/serviceClient', () => ({
  createJobServiceClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    rpc: mockRpc,
  })),
}));

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(async () => ({
    getModelCost: async () => ({
      costPerMillionInputTokens: 0.075,
      costPerMillionOutputTokens: 0.30,
    }),
  })),
}));

import { POST } from '@/app/api/ai/genre/create/initiate/route';

const VALID_BODY = {
  userInstruction: 'Fantasy with dragons',
  model: 'gemini-3-flash-preview',
  bookLanguage: 'en',
  temperaturePreset: 'balanced',
};

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/ai/genre/create/initiate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUser.mockResolvedValue({
    data: { user: { id: '11111111-1111-4111-8111-111111111111', email: 't@t.test' } },
    error: null,
  });
  // Default RPC behavior: create_llm_job_with_reservation returns success
  mockRpc.mockImplementation(async (rpcName: string) => {
    if (rpcName === 'create_llm_job_with_reservation') {
      return {
        data: [
          {
            success: true,
            job_id: '22222222-2222-4222-8222-222222222222',
            credits_remaining: 99_000,
            message: 'OK',
          },
        ],
        error: null,
      };
    }
    return { data: null, error: null };
  });
});

describe('POST /api/ai/genre/create/initiate', () => {
  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'no user' } });
    const response = await POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(401);
  });

  it('returns 400 when body is invalid', async () => {
    const response = await POST(buildRequest({ /* missing required fields */ }));
    expect(response.status).toBe(400);
  });

  it('returns 200 with jobId when valid', async () => {
    const response = await POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBe('22222222-2222-4222-8222-222222222222');
    expect(json.status).toBe('pending');
    expect(json.estimatedCredits).toBeGreaterThan(0);
  });

  it('returns 402 when create_llm_job_with_reservation reports insufficient credits', async () => {
    mockRpc.mockImplementationOnce(async () => ({
      data: [
        {
          success: false,
          job_id: null,
          credits_remaining: 0,
          message: 'Insufficient credits',
        },
      ],
      error: null,
    }));

    const response = await POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(402);
  });
});
