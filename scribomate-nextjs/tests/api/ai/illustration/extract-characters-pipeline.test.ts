/**
 * Smoke-tests for the new character-extraction pipeline initiate route.
 *
 * Auth + body validation + happy-path mock. Pipeline-execution itself
 * (Visual phase, Persona-Pass-2 phase, child commits) is unit-tested via
 * the orchestrator helpers — this layer only verifies that the initiate
 * surface contract still holds:
 *   - 200 + pipeline jobId for a valid request
 *   - 401 when the user is unauthenticated
 *   - 400 on schema violations
 *   - 402 when the reservation RPC reports insufficient credits
 *   - alreadyRunning=true on the race-loser path
 *
 * Mirrors `tests/api/story-spark/initiate-pipeline.test.ts` — same mocking
 * pattern, same RPC stubs.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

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

// Tier → model name lookup sourced from MOCK_MODELS so model swaps stay
// to a one-line change in tests/helpers/test-models.ts.
vi.mock('@/lib/quota/model-config-cache', async () => {
  const { MOCK_MODELS } = await import('../../../helpers/test-models');
  return {
    getModelConfigCached: vi.fn(async () => ({
      getModelCost: async () => ({
        costPerMillionInputTokens: 0.075,
        costPerMillionOutputTokens: 0.3,
      }),
      getDefaultModelForTier: async (modelType: string, tier: string) => {
        if (modelType !== 'llm') return null;
        return MOCK_MODELS[tier as keyof typeof MOCK_MODELS] ?? null;
      },
    })),
  };
});

const VALID_BODY = {
  bookId: '11111111-1111-4111-8111-111111111111',
  storyTitle: 'Zibbo und das Flüstern der Stille',
  premise: 'Eine wilde Maus trifft einen weisen Fuchs.',
  sections: [
    { title: 'Section 1', content: 'Zibbo flitzte durch den Wald.' },
    { title: 'Section 2', content: 'Frau Flink schrie empört.' },
  ],
  mode: 'all-characters' as const,
  source: 'whiteboard' as const,
  bookLanguage: 'de' as const,
  model: 'gemini-3.1-flash-lite-preview',
};

function buildRequest(body: unknown): NextRequest {
  return new NextRequest(
    'http://localhost/api/ai/illustration/extract-characters/pipeline/initiate',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUser.mockResolvedValue({
    data: { user: { id: '22222222-2222-4222-8222-222222222222', email: 't@t.test' } },
    error: null,
  });
  // Default cnt_books read: returns a book owned by the test user (matches
  // bookId in VALID_BODY). PipelineJobOrchestrator's ownership gate uses this.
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

describe('POST /api/ai/illustration/extract-characters/pipeline/initiate', () => {
  it('returns 200 + jobId for valid input', async () => {
    const mod = await import(
      '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
    );
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBe('33333333-3333-4333-8333-333333333333');
    expect(json.status).toBe('pending');
    expect(json.estimatedCredits).toBeGreaterThan(0);
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'no user' },
    });
    const mod = await import(
      '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
    );
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(401);
  });

  it('returns 400 when bookId is missing', async () => {
    const mod = await import(
      '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
    );
    const { bookId, ...invalidBody } = VALID_BODY;
    void bookId;
    const response = await mod.POST(buildRequest(invalidBody));
    expect(response.status).toBe(400);
  });

  it('returns 400 when sections array is empty', async () => {
    const mod = await import(
      '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
    );
    const response = await mod.POST(buildRequest({ ...VALID_BODY, sections: [] }));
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
    const mod = await import(
      '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
    );
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(402);
  });

  it('returns alreadyRunning=true on RPC race-loser path', async () => {
    mockRpc.mockImplementationOnce(async () => ({
      data: [
        {
          success: true,
          pipeline_id: 'existing-id-44444444-4444-4444-8444-444444444444',
          credits_remaining: 0,
          message: 'Idempotency hit — existing pipeline returned',
          already_existed: true,
        },
      ],
      error: null,
    }));
    const mod = await import(
      '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
    );
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBe('existing-id-44444444-4444-4444-8444-444444444444');
    expect(json.alreadyRunning).toBe(true);
    expect(json.estimatedCredits).toBe(0);
  });

  it('passes input_hash to create_pipeline_with_reservation RPC', async () => {
    const mod = await import(
      '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
    );
    await mod.POST(buildRequest(VALID_BODY));
    const rpcCall = mockRpc.mock.calls.find(
      (c: unknown[]) => c[0] === 'create_pipeline_with_reservation',
    );
    expect(rpcCall).toBeDefined();
    const params = rpcCall![1] as { p_input_hash?: string; p_kind?: string };
    expect(params.p_input_hash).toBeDefined();
    expect(params.p_input_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(params.p_kind).toBe('character-extraction');
  });
});
