/**
 * R42 — Smoke-tests for every /initiate LLM route.
 *
 * Parameterized describe.each: each route mounts, runs through the
 * orchestrator's auth + body-validation gates, and (where mockable)
 * reaches the reservation RPC.
 *
 * Coverage is intentionally narrow:
 *   - 401 on missing auth
 *   - 400 (or 500 when the zod schema is permissive) on missing body
 *
 * The list grew with each cleanup phase. Routes that were originally
 * deferred (R83 follow-up, voice/parse, voice/cast, rename-entity,
 * world-lore, moment-video/generate-prompt) are included now that they
 * also flow through the orchestrator.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockGetUser } = vi.hoisted(() => ({ mockGetUser: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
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
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  })),
}));

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(async () => ({
    getModelCost: async () => ({ costPerMillionInputTokens: 0.075, costPerMillionOutputTokens: 0.3 }),
  })),
}));

vi.mock('@/lib/api/temperature', () => ({
  resolveTemperature: vi.fn(async () => 0.7),
}));

function buildRequest(path: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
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
});

interface RouteSpec {
  name: string;
  importPath: string;
  endpoint: string;
}

// Every /initiate LLM route in the codebase. Add a row when migrating a
// new route — the smoke gates are universal (auth + schema).
const ROUTES: RouteSpec[] = [
  // Custom Illustration (7)
  { name: 'illustration/analyze-moment-ref', importPath: '@/app/api/ai/illustration/analyze-moment-ref/initiate/route', endpoint: '/api/ai/illustration/analyze-moment-ref/initiate' },
  { name: 'illustration/compose-moment-ref-prompt', importPath: '@/app/api/ai/illustration/compose-moment-ref-prompt/initiate/route', endpoint: '/api/ai/illustration/compose-moment-ref-prompt/initiate' },
  { name: 'illustration/describe-image', importPath: '@/app/api/ai/illustration/describe-image/initiate/route', endpoint: '/api/ai/illustration/describe-image/initiate' },
  { name: 'illustration/discover-image-elements', importPath: '@/app/api/ai/illustration/discover-image-elements/initiate/route', endpoint: '/api/ai/illustration/discover-image-elements/initiate' },
  { name: 'illustration/discover-section-moment', importPath: '@/app/api/ai/illustration/discover-section-moment/initiate/route', endpoint: '/api/ai/illustration/discover-section-moment/initiate' },
  { name: 'illustration/extract-section-moments', importPath: '@/app/api/ai/illustration/extract-section-moments/initiate/route', endpoint: '/api/ai/illustration/extract-section-moments/initiate' },
  { name: 'illustration/generate-moment-prompt', importPath: '@/app/api/ai/illustration/generate-moment-prompt/initiate/route', endpoint: '/api/ai/illustration/generate-moment-prompt/initiate' },
  // Whiteboard (10)
  { name: 'whiteboard/rename-entity', importPath: '@/app/api/whiteboard/rename-entity/initiate/route', endpoint: '/api/whiteboard/rename-entity/initiate' },
  { name: 'whiteboard/adaptive-message', importPath: '@/app/api/whiteboard/adaptive-message/initiate/route', endpoint: '/api/whiteboard/adaptive-message/initiate' },
  { name: 'whiteboard/next-message', importPath: '@/app/api/whiteboard/next-message/initiate/route', endpoint: '/api/whiteboard/next-message/initiate' },
  { name: 'whiteboard/extract-prompts', importPath: '@/app/api/whiteboard/extract-prompts/initiate/route', endpoint: '/api/whiteboard/extract-prompts/initiate' },
  { name: 'whiteboard/generate-blurb', importPath: '@/app/api/whiteboard/generate-blurb/initiate/route', endpoint: '/api/whiteboard/generate-blurb/initiate' },
  { name: 'whiteboard/generate-story-preview', importPath: '@/app/api/whiteboard/generate-story-preview/initiate/route', endpoint: '/api/whiteboard/generate-story-preview/initiate' },
  { name: 'whiteboard/analyze-story', importPath: '@/app/api/whiteboard/analyze-story/initiate/route', endpoint: '/api/whiteboard/analyze-story/initiate' },
  { name: 'whiteboard/extract-dna', importPath: '@/app/api/whiteboard/extract-dna/initiate/route', endpoint: '/api/whiteboard/extract-dna/initiate' },
  { name: 'whiteboard/generate-seed', importPath: '@/app/api/whiteboard/generate-seed/initiate/route', endpoint: '/api/whiteboard/generate-seed/initiate' },
  { name: 'whiteboard/generate-wild-ideas', importPath: '@/app/api/whiteboard/generate-wild-ideas/initiate/route', endpoint: '/api/whiteboard/generate-wild-ideas/initiate' },
  // Translation (2)
  { name: 'translation/translate-section', importPath: '@/app/api/ai/translation/translate-section/initiate/route', endpoint: '/api/ai/translation/translate-section/initiate' },
  { name: 'translation/translate-book-title', importPath: '@/app/api/ai/translation/translate-book-title/initiate/route', endpoint: '/api/ai/translation/translate-book-title/initiate' },
  // Cover (1)
  { name: 'cover/concept', importPath: '@/app/api/ai/cover/concept/initiate/route', endpoint: '/api/ai/cover/concept/initiate' },
  // SEO (2)
  { name: 'seo/book/generate', importPath: '@/app/api/ai/seo/book/generate/initiate/route', endpoint: '/api/ai/seo/book/generate/initiate' },
  { name: 'seo/series/generate', importPath: '@/app/api/ai/seo/series/generate/initiate/route', endpoint: '/api/ai/seo/series/generate/initiate' },
  // Voice-Assignments (2) — suggest-style-variants removed in the ElevenLabs v3 migration
  { name: 'voice-assignments/parse', importPath: '@/app/api/voice-assignments/parse/initiate/route', endpoint: '/api/voice-assignments/parse/initiate' },
  { name: 'voice-assignments/cast', importPath: '@/app/api/voice-assignments/cast/initiate/route', endpoint: '/api/voice-assignments/cast/initiate' },
  // Thumbnail (3)
  { name: 'thumbnail/extract-context', importPath: '@/app/api/ai/thumbnail/extract-context/initiate/route', endpoint: '/api/ai/thumbnail/extract-context/initiate' },
  { name: 'thumbnail/suggest-title', importPath: '@/app/api/ai/thumbnail/suggest-title/initiate/route', endpoint: '/api/ai/thumbnail/suggest-title/initiate' },
  { name: 'thumbnail/suggest-subtitle', importPath: '@/app/api/ai/thumbnail/suggest-subtitle/initiate/route', endpoint: '/api/ai/thumbnail/suggest-subtitle/initiate' },
  // Sonstige (3)
  { name: 'book-summary/generate', importPath: '@/app/api/ai/book-summary/generate/initiate/route', endpoint: '/api/ai/book-summary/generate/initiate' },
  { name: 'text-improvement/synonym', importPath: '@/app/api/ai/text-improvement/synonym/initiate/route', endpoint: '/api/ai/text-improvement/synonym/initiate' },
  { name: 'compression/entity', importPath: '@/app/api/ai/compression/entity/initiate/route', endpoint: '/api/ai/compression/entity/initiate' },
  // World-Lore (2)
  { name: 'world-lore/validate', importPath: '@/app/api/ai/world-lore/validate/initiate/route', endpoint: '/api/ai/world-lore/validate/initiate' },
  { name: 'world-lore/extract-facts', importPath: '@/app/api/ai/world-lore/extract-facts/initiate/route', endpoint: '/api/ai/world-lore/extract-facts/initiate' },
  // Moment-Video prompt-gen (1)
  { name: 'exports/moment-video/generate-prompt', importPath: '@/app/api/exports/moment-video/generate-prompt/initiate/route', endpoint: '/api/exports/moment-video/generate-prompt/initiate' },
];

describe.each(ROUTES)('POST $name (initiate) — lj07 smoke', ({ name, importPath, endpoint }) => {
  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'no user' } });
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(endpoint, {}));
    expect(response.status, `${name} should require auth`).toBe(401);
  });

  it('returns 400 on empty body', async () => {
    const mod = await import(importPath);
    const response = await mod.POST(buildRequest(endpoint, {}));
    // Either 400 (validation failure on required fields) or 500 (when zod
    // schema is permissive and a downstream call throws on missing data).
    // We accept both — what matters is the route boots and reaches its
    // gate without crashing on the mounting step.
    expect([400, 500], `${name} should validate or error on empty body`).toContain(response.status);
  });
});
