/**
 * R42 / lj05 — Smoke-tests for the 11 BookCreator initiate routes.
 *
 * These are NOT full end-to-end tests — the goal is to assert that each
 * route mounts, validates input, authenticates, and routes through the
 * `createBookCreatorInitiateRoute` factory correctly. Real schema-and-credit
 * comparison against the legacy path is the job of the Compare-Mode-Test
 * suite (R81 + lj05 follow-up tests, opt-in via RUN_LLM_LIVE).
 *
 * One parameterized test loop covers all 11 routes. We mock:
 *   - Auth (cookie-bound user client)
 *   - The underlying UseCase (so no real LLM call is fired)
 *   - The service-role client + RPCs (so no live DB needed)
 *   - Model-config-cache (deterministic pricing for credit estimation)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// --- Hoisted mocks (vi.mock factory hoists, so vars must be hoisted too) ---
const { mockGetUser, mockRpc } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

// Generic mock for every BookCreator UseCase used by the factory.
// Each route's UseCase will be auto-mocked to return the same shape.
const stubExecute = vi.fn().mockResolvedValue({
  // Generic — every consumer reads `result[resultKey]`, the resultKey
  // varies by route. We attach all known keys so the lookup always finds
  // an array (or, for worldLore, an object).
  genres: [{ name: 'g', description: 'd' }],
  characters: [{ name: 'c', description: 'd' }],
  settings: [{ name: 's', description: 'd' }],
  audiences: [{ name: 'a', description: 'd' }],
  plots: [{ name: 'p', description: 'd' }],
  narratives: [{ name: 'n', description: 'd' }],
  styles: [{ name: 's', description: 'd' }],
  titles: [{ title: 't' }],
  sections: [{ name: 's', description: 'd' }],
  ideas: [{ title: 'i' }],
  worldLore: { name: 'w', description: 'd' },
  model: 'gemini-3-flash-preview',
  provider: 'google',
  inputTokens: 100,
  outputTokens: 50,
  costDollars: 0.0001,
});

// Mock all UseCase exports the factory might reach for. Each route uses
// exactly one, but we mock them all so the tests stay route-agnostic.
vi.mock('@/usecases/ai-usecases/book-creator', () => ({
  createAudienceUseCase: { execute: stubExecute },
  createBookTitleUseCase: { execute: stubExecute },
  createCharacterUseCase: { execute: stubExecute },
  createGenreUseCase: { execute: stubExecute },
  createNarrativeUseCase: { execute: stubExecute },
  createPlotUseCase: { execute: stubExecute },
  createSectionUseCase: { execute: stubExecute },
  createSettingUseCase: { execute: stubExecute },
  createStyleUseCase: { execute: stubExecute },
}));
vi.mock('@/usecases/ai-usecases/world-lore', () => ({
  generateWorldLoreUseCase: { execute: stubExecute },
}));
vi.mock('@/usecases/ai-usecases/series-manager', () => ({
  createSeriesIdeasUseCase: { execute: stubExecute },
  createSeriesPlotUseCase: { execute: stubExecute },
}));

// Build a chainable Supabase mock that resolves to {data:null, error:null}
// for ALL terminal methods — keeps the background worker silent (it would
// otherwise call .update() and crash with "is not a function").
function makeChainableMock() {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'limit', 'update', 'insert', 'delete', 'upsert']) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  for (const t of ['maybeSingle', 'single']) {
    chain[t] = vi.fn().mockResolvedValue({ data: null, error: null });
  }
  // Allow `await chain` to resolve — needed for chains that don't terminate via single()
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

vi.mock('@/lib/api/validateModelAccess', () => ({
  validateModelAccess: vi.fn(async () => undefined),
}));

const VALID_BODY = {
  userInstruction: 'A wise wizard',
  model: 'gemini-3-flash-preview',
  bookLanguage: 'en',
  temperaturePreset: 'balanced',
};

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/ai/test/initiate', {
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
}> = [
  { name: 'audience', importPath: '@/app/api/ai/audience/create/initiate/route' },
  { name: 'book-title', importPath: '@/app/api/ai/book-title/create/initiate/route' },
  { name: 'character', importPath: '@/app/api/ai/character/create/initiate/route' },
  { name: 'narrative', importPath: '@/app/api/ai/narrative/create/initiate/route' },
  { name: 'plot', importPath: '@/app/api/ai/plot/create/initiate/route' },
  { name: 'section', importPath: '@/app/api/ai/section/create/initiate/route' },
  { name: 'setting', importPath: '@/app/api/ai/setting/create/initiate/route' },
  { name: 'style', importPath: '@/app/api/ai/style/create/initiate/route' },
  { name: 'world-lore', importPath: '@/app/api/ai/world-lore/create/initiate/route' },
  { name: 'series-ideas', importPath: '@/app/api/ai/series/ideas/initiate/route' },
  { name: 'series-plot', importPath: '@/app/api/ai/series/plot/initiate/route' },
];

describe.each(ROUTES)('POST $name (initiate)', ({ name, importPath }) => {
  it('returns 200 with jobId for valid input', async () => {
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(VALID_BODY));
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
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(401);
  });

  it('returns 400 for invalid body', async () => {
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest({ /* missing fields */ }));
    expect(response.status).toBe(400);
  });

  it('returns 402 when create_llm_job_with_reservation reports insufficient credits', async () => {
    mockRpc.mockImplementationOnce(async () => ({
      data: [
        { success: false, job_id: null, credits_remaining: 0, message: 'Insufficient credits' },
      ],
      error: null,
    }));
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(VALID_BODY));
    expect(response.status).toBe(402);
  });
});
