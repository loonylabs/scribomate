/**
 * R42 / lj09 — Smoke-tests for /api/agent/book-pipeline/initiate.
 *
 * Auth + body validation + happy-path mock. Pipeline-execution itself
 * (full whiteboardStoryPhase + whiteboardSectionWritingPhase with
 * spawnLLMJob children) is verified end-to-end via R100 (live DB +
 * mock LLM, RUN_LLM_LIVE-gated).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { MOCK_MODELS } from '../../helpers/test-models';

const { mockGetUser, mockRpc, mockUserClientFrom } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockRpc: vi.fn(),
  mockUserClientFrom: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockUserClientFrom,
  })),
}));

function makeChainableMock() {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'limit', 'update', 'insert', 'delete', 'upsert']) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  for (const t of ['maybeSingle', 'single']) {
    chain[t] = vi.fn().mockResolvedValue({ data: null, error: null });
  }
  (chain as { then: (cb: (v: unknown) => unknown) => Promise<unknown> }).then = (cb) =>
    Promise.resolve({ data: null, error: null }).then(cb);
  return chain;
}

vi.mock('@/lib/services/jobs/serviceClient', () => ({
  createJobServiceClient: vi.fn(() => ({
    from: vi.fn(() => makeChainableMock()),
    rpc: mockRpc,
  })),
}));

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(async () => ({
    getModelCost: async () => ({
      costPerMillionInputTokens: 0.075,
      costPerMillionOutputTokens: 0.3,
    }),
  })),
}));

const VALID_BODY = {
  bookId: '11111111-1111-4111-8111-111111111111',
  concept: 'A child explores an enchanted forest with a talking fox.',
  options: {
    pipelineMode: 'full' as const,
    conversationRounds: 3,
    sectionCount: 3,
    contentModel: MOCK_MODELS.superBudget,
  },
};

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/agent/book-pipeline/initiate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mockGetUser.mockResolvedValue({
    data: { user: { id: '22222222-2222-4222-8222-222222222222', email: 't@t.test' } },
    error: null,
  });
  // Default cnt_books read: returns a book owned by the test user (matches
  // bookId in VALID_BODY). PipelineJobOrchestrator's ownership gate
  // (added in commit fixing IDOR in adventure routes) uses this.
  mockUserClientFrom.mockImplementation((table: string) => {
    if (table === 'cnt_books') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: '11111111-1111-4111-8111-111111111111',
                user_id: '22222222-2222-4222-8222-222222222222',
                book_data: {},
              },
              error: null,
            }),
          }),
        }),
      };
    }
    return makeChainableMock();
  });
  mockRpc.mockImplementation(async (rpcName: string) => {
    if (rpcName === 'create_pipeline_with_reservation') {
      return {
        data: [
          {
            success: true,
            pipeline_id: '33333333-3333-4333-8333-333333333333',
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

describe('POST /api/agent/book-pipeline/initiate', () => {
  it('returns 200 + jobId for valid input', async () => {
    const mod = await import('@/app/api/agent/book-pipeline/initiate/route');
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBe('33333333-3333-4333-8333-333333333333');
    expect(json.status).toBe('pending');
    // estimatedCredits = (3 conv-rounds × adaptive) + (2 reflections) + concept + 3 × section,
    // all at superBudget tier (preview) pricing × 1.1 safety. Should be > 0.
    expect(json.estimatedCredits).toBeGreaterThan(0);
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'no user' } });
    const mod = await import('@/app/api/agent/book-pipeline/initiate/route');
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(401);
  });

  it('returns 400 on missing bookId', async () => {
    const mod = await import('@/app/api/agent/book-pipeline/initiate/route');
    const { bookId, ...invalidBody } = VALID_BODY;
    void bookId;
    const response = await mod.POST(buildRequest(invalidBody));
    expect(response.status).toBe(400);
  });

  it('returns 402 when reservation reports insufficient credits', async () => {
    mockRpc.mockImplementationOnce(async () => ({
      data: [
        {
          success: false,
          pipeline_id: null,
          credits_remaining: 0,
          message: 'Insufficient credits',
        },
      ],
      error: null,
    }));
    const mod = await import('@/app/api/agent/book-pipeline/initiate/route');
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(402);
  });

  it('returns alreadyRunning=true when RPC reports already_existed (race-loser path)', async () => {
    mockRpc.mockImplementationOnce(async () => ({
      data: [
        {
          success: true,
          pipeline_id: 'existing-id-55555555-5555-4555-8555-555555555555',
          credits_remaining: 0,
          message: 'Idempotency hit — existing pipeline returned',
          already_existed: true,
        },
      ],
      error: null,
    }));
    const mod = await import('@/app/api/agent/book-pipeline/initiate/route');
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBe('existing-id-55555555-5555-4555-8555-555555555555');
    expect(json.alreadyRunning).toBe(true);
    expect(json.estimatedCredits).toBe(0);
  });

  it('passes p_input_hash to create_pipeline_with_reservation RPC', async () => {
    const mod = await import('@/app/api/agent/book-pipeline/initiate/route');
    await mod.POST(buildRequest(VALID_BODY));
    const rpcCall = mockRpc.mock.calls.find(
      (c: unknown[]) => c[0] === 'create_pipeline_with_reservation',
    );
    expect(rpcCall).toBeDefined();
    const params = rpcCall![1] as { p_input_hash?: string };
    expect(params.p_input_hash).toBeDefined();
    expect(params.p_input_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
