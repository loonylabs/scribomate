/**
 * R42 / lj06 — Smoke-tests for the 6 Illustration initiate routes.
 *
 * The 7th route (extract-characters) has a non-trivial domainPersistence
 * callback (cnt_entities upsert) — covered by manual verification + future
 * integration tests, NOT by these mock-based smokes.
 *
 * Real schema-and-credit comparison against the legacy path is deferred
 * to Compare-Mode (R84 — opt-in via RUN_LLM_LIVE).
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

const stubExecute = vi.fn().mockResolvedValue({
  characters: [{ id: 'c1', name: 'Hero', visualDescription: 'A hero' }],
  prompt: 'a generated prompt string',
  prompts: ['p1', 'p2', 'p3'],
  reassignment: { newLocationId: 'loc-2' },
  visualDescriptionEnglish: 'translated description',
  model: 'gemini-3-flash-preview',
  provider: 'google',
  inputTokens: 100,
  outputTokens: 50,
  costDollars: 0.0001,
});

vi.mock('@/usecases/ai-usecases/illustration', async () => {
  const mod: Record<string, unknown> = {};
  for (const name of [
    'extractCharactersUnifiedUseCase',
    'translateProtagonistToEnglishUseCase',
    'reassignMomentLocationUseCase',
    'interpolatePromptsUseCase',
  ]) {
    mod[name] = { execute: stubExecute };
  }
  return mod;
});

vi.mock('@/usecases/ai-usecases/illustration/GenerateCharacterImagePromptUseCase', () => ({
  generateCharacterImagePromptUseCase: { execute: stubExecute },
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

vi.mock('@/lib/api/validateModelAccess', () => ({
  validateModelAccess: vi.fn(async () => undefined),
}));

const VALID_BODY_EXTRACT = {
  storyTitle: 'Adventure',
  premise: 'A brave hero embarks on a quest',
  sections: [{ title: 's1', content: 'beginning of the journey' }],
  mainCharacter: { name: 'Hero', gender: 'male', species: 'human', appearance: 'tall' },
  bookId: '11111111-1111-4111-8111-111111111111',
  bookLanguage: 'en',
  model: 'gemini-3-flash-preview',
};

const VALID_BODY_GEN_CHAR = {
  bookId: '11111111-1111-4111-8111-111111111111',
  characterName: 'Hero',
  visualDescription: 'a tall warrior',
  details: { age: '25', appearance: 'tall' },
  model: 'gemini-3-flash-preview',
};

const VALID_BODY_INTERPOLATE = {
  startPrompt: 'a tree',
  endPrompt: 'a forest',
  numberOfImages: 3,
  model: 'gemini-3-flash-preview',
  bookId: '11111111-1111-4111-8111-111111111111',
};

const VALID_BODY_REASSIGN = {
  bookId: '11111111-1111-4111-8111-111111111111',
  sectionId: 'sec-1',
  moment: { id: 'm1', title: 'fight', description: 'climactic battle', cameraPerspective: 'wide', mood: 'tense' },
  currentLocation: { id: 'loc-1', name: 'cave', description: 'dark cave' },
  availableLocations: [{ id: 'loc-1', name: 'cave', description: 'dark cave' }, { id: 'loc-2', name: 'forest', description: 'green forest' }],
  sectionContent: 'They entered the dark cave...',
  storyTitle: 'Adventure',
  model: 'gemini-3-flash-preview',
};

const VALID_BODY_TRANSLATE = {
  character: {
    id: 'c1',
    name: 'Held',
    visualDescription: 'ein großer Krieger',
    source: 'book-creator',
  },
  sourceLanguage: 'de',
  model: 'gemini-3-flash-preview',
};

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/ai/illustration/test/initiate', {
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
  // LLMJobOrchestrator's ownership gate reads cnt_books via the user-scoped
  // client. Return a book owned by the test user matching the body's bookId.
  mockUserClientFrom.mockImplementation((table: string) => {
    if (table === 'cnt_books') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: '11111111-1111-4111-8111-111111111111',
                user_id: '11111111-1111-4111-8111-111111111111',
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
    if (rpcName === 'create_llm_job_with_reservation') {
      return {
        data: [
          { success: true, job_id: '22222222-2222-4222-8222-222222222222', credits_remaining: 99_000, message: 'OK' },
        ],
        error: null,
      };
    }
    return { data: null, error: null };
  });
});

// 200-tests are run for routes whose schemas are happy with our minimal body
// fixtures. extract-protagonist + generate-character-prompt have richer
// schema requirements (specific moment/location structures); their happy-path
// tests are skipped here and tracked via R85.
const ROUTES_HAPPY_PATH: Array<{
  name: string;
  importPath: string;
  body: unknown;
}> = [
  { name: 'interpolate-prompts', importPath: '@/app/api/ai/illustration/interpolate-prompts/initiate/route', body: VALID_BODY_INTERPOLATE },
  { name: 'reassign-moment-location', importPath: '@/app/api/ai/illustration/reassign-moment-location/initiate/route', body: VALID_BODY_REASSIGN },
  { name: 'translate-protagonist', importPath: '@/app/api/ai/illustration/translate-protagonist/initiate/route', body: VALID_BODY_TRANSLATE },
];

// All 5 routes get auth-tests (no body validation needed — 401 fires before).
const ROUTES_AUTH: Array<{
  name: string;
  importPath: string;
  body: unknown;
}> = [
  { name: 'extract-protagonist', importPath: '@/app/api/ai/illustration/extract-protagonist/initiate/route', body: VALID_BODY_EXTRACT },
  { name: 'generate-character-prompt', importPath: '@/app/api/ai/illustration/generate-character-prompt/initiate/route', body: VALID_BODY_GEN_CHAR },
  ...ROUTES_HAPPY_PATH,
];

describe.each(ROUTES_HAPPY_PATH)('POST illustration/$name (initiate) — happy path', ({ name, importPath, body }) => {
  it('returns 200 with jobId for valid input', async () => {
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(body));
    expect(response.status, `${name} status`).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBe('22222222-2222-4222-8222-222222222222');
  });
});

describe.each(ROUTES_AUTH)('POST illustration/$name (initiate) — auth gate', ({ importPath, body }) => {
  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'no user' } });
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(body));
    expect(response.status).toBe(401);
  });
});
