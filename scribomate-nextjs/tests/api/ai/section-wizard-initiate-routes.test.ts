/**
 * R42 / lj06 — Smoke-tests for the 6 Section-Wizard initiate routes.
 *
 * Mirrors the lj05 pattern (book-creator-initiate-routes.test.ts):
 * parameterized via describe.each, mocks all dependencies so each route
 * boots, validates input, authenticates, and reaches `create_llm_job_with_
 * reservation`. Real schema-and-credit comparison against the legacy path
 * is deferred to Compare-Mode (R84 — opt-in via RUN_LLM_LIVE).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGetUser, mockRpc } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

const stubExecute = vi.fn().mockResolvedValue({
  suggestions: [{ id: 'b1', text: 'beat' }],
  draft: { content: 'draft text', wordCount: 100 },
  categories: [{ name: 'pacing', issues: [] }],
  summaries: [{ id: 's1', text: 'summary' }],
  metadata: {},
  draftId: 'd1',
  beatId: 'b1',
  sectionIndex: 0,
  sectionId: 'sec-1',
  model: 'gemini-3-flash-preview',
  provider: 'google',
  inputTokens: 100,
  outputTokens: 50,
  costDollars: 0.0001,
});

vi.mock('@/usecases/ai-usecases/book-section-creator/create-section-beats.usecase', () => ({
  createSectionBeatsUseCase: { execute: stubExecute },
}));
vi.mock('@/usecases/ai-usecases/book-section-creator/create-section-drafts.usecase', () => ({
  createSectionDraftsUseCase: { execute: stubExecute },
}));
vi.mock('@/usecases/ai-usecases/book-section-creator/create-section-critique.usecase', () => ({
  createSectionCritiqueUseCase: { execute: stubExecute },
}));
vi.mock('@/usecases/ai-usecases/book-section-creator/create-section-rewrite.usecase', () => ({
  createSectionRewriteUseCase: { execute: stubExecute },
}));
vi.mock('@/usecases/ai-usecases/book-section-creator/create-section-summary.usecase', () => ({
  createSectionSummaryUseCase: { execute: stubExecute },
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
      costPerMillionOutputTokens: 0.30,
    }),
  })),
}));

vi.mock('@/lib/api/temperature', () => ({
  resolveTemperature: vi.fn(async () => 0.7),
}));

const VALID_BODY_BEATS = {
  model: 'gemini-3-flash-preview',
  bookLanguage: 'en',
  temperaturePreset: 'balanced',
  sectionContext: { foo: 'bar' },
  sections: [{ name: 's1', description: 'd1' }],
  currentSectionIndex: 0,
  pagesPerSection: 1,
};

const VALID_BODY_DRAFT_LIKE = {
  ...VALID_BODY_BEATS,
  beat: { id: 'b1', text: 'beat text' },
  draft: { content: 'draft', wordCount: 100 },
  selectedCategory: 'pacing',
  userPrompt: 'rewrite please',
  styleGuide: 'simple',
  sectionText: 'section content goes here',
  sectionId: '11111111-1111-4111-8111-111111111111',
  sectionData: {},
};

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/ai/section-wizard/test/initiate', {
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

const ROUTES: Array<{
  name: string;
  importPath: string;
  body: typeof VALID_BODY_BEATS | typeof VALID_BODY_DRAFT_LIKE;
}> = [
  { name: 'beats', importPath: '@/app/api/ai/section-wizard/beats/initiate/route', body: VALID_BODY_BEATS },
  { name: 'drafts', importPath: '@/app/api/ai/section-wizard/drafts/initiate/route', body: VALID_BODY_DRAFT_LIKE },
  { name: 'critique', importPath: '@/app/api/ai/section-wizard/critique/initiate/route', body: VALID_BODY_DRAFT_LIKE },
  { name: 'rewrite', importPath: '@/app/api/ai/section-wizard/rewrite/initiate/route', body: VALID_BODY_DRAFT_LIKE },
  { name: 'rewrite-focused', importPath: '@/app/api/ai/section-wizard/rewrite-focused/initiate/route', body: VALID_BODY_DRAFT_LIKE },
  { name: 'summary', importPath: '@/app/api/ai/section-wizard/summary/initiate/route', body: VALID_BODY_DRAFT_LIKE },
];

describe.each(ROUTES)('POST section-wizard/$name (initiate)', ({ name, importPath, body }) => {
  it('returns 200 with jobId for valid input', async () => {
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(body));
    expect(response.status, `${name} status`).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBe('22222222-2222-4222-8222-222222222222');
    expect(json.status).toBe('pending');
    expect(json.estimatedCredits).toBeGreaterThan(0);
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'no user' } });
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(body));
    expect(response.status).toBe(401);
  });

  it('returns 402 when reservation reports insufficient credits', async () => {
    mockRpc.mockImplementationOnce(async () => ({
      data: [{ success: false, job_id: null, credits_remaining: 0, message: 'Insufficient credits' }],
      error: null,
    }));
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(body));
    expect(response.status).toBe(402);
  });
});
