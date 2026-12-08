/**
 * Live-LLM Integration Tests — Book-Creator /initiate routes
 *
 * Covers all 11 book-creator entity routes (genre, character, setting, plot,
 * narrative, audience, style, section, book-title, world-lore, series-ideas,
 * series-plot). All share `bookCreatorRequestSchema` so they can be
 * parameterized.
 *
 * Run:
 *   npm run test:integration:llm -- tests/integration/llm-routes/routes/book-creator.live.test.ts
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { z } from 'zod';

import {
  LOCAL_URL,
  LOCAL_SERVICE_KEY,
  TEST_MODEL,
  checkLiveTestPreconditions,
  pickTestUser,
  resetBalance,
  cleanupTestJobs,
  runInitiateLiveTest,
} from '../_shared/initiate-route-helper';

process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

let mockAuthUser: { id: string; email?: string } | null = null;
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: async () =>
        mockAuthUser
          ? { data: { user: mockAuthUser }, error: null }
          : { data: { user: null }, error: { message: 'no user' } },
    },
  })),
}));

vi.setConfig({ testTimeout: 180_000 });

let testUserId: string;
let initialCredits: number;
let skipReason: string | null = null;

const TARGET_BALANCE = 1_000_000;

beforeAll(async () => {
  skipReason = await checkLiveTestPreconditions();
  if (skipReason) {
    console.log(`[book-creator.live] SKIP: ${skipReason}`);
    return;
  }
  const user = await pickTestUser();
  testUserId = user.userId;
  initialCredits = user.initialCredits;
  mockAuthUser = { id: testUserId, email: 'integration-test@local' };
});

beforeEach(async () => {
  if (skipReason) return;
  await resetBalance(testUserId, TARGET_BALANCE);
});

afterAll(async () => {
  if (skipReason) return;
  await cleanupTestJobs(testUserId);
  await resetBalance(testUserId, initialCredits);
});

const baseBookData = {
  book: {
    bookType: 'childrens_book',
    bookLanguage: 'de',
    genre: { name: 'Kinderabenteuer', description: 'Spannende Kinder-Abenteuer' },
    setting: { name: 'Magischer Wald', description: 'Ein zauberhafter Wald' },
    audience: { ageRange: '6-9', name: 'Grundschulkinder', description: 'Junge Leser' },
    plot: { name: 'Klassische Heldenreise', description: 'Held bricht auf, kämpft, siegt' },
    narrative: { name: 'Personal-Erzähler', description: 'Aus Sicht des Helden' },
    style: { name: 'Locker-leicht', description: 'Einfache, lebendige Sprache' },
    mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen' },
  },
};

interface RouteSpec {
  name: string;
  importPath: string;
  endpoint: string;
  userInstruction: string;
  resultKey: string;
}

const ROUTES: RouteSpec[] = [
  { name: 'genre', importPath: '@/app/api/ai/genre/create/initiate/route', endpoint: '/api/ai/genre/create/initiate', userInstruction: 'Magische Abenteuer für Kinder', resultKey: 'genres' },
  { name: 'character', importPath: '@/app/api/ai/character/create/initiate/route', endpoint: '/api/ai/character/create/initiate', userInstruction: 'Ein mutiges Mädchen mit Hund', resultKey: 'characters' },
  { name: 'setting', importPath: '@/app/api/ai/setting/create/initiate/route', endpoint: '/api/ai/setting/create/initiate', userInstruction: 'Ein verzauberter Wald', resultKey: 'settings' },
  { name: 'plot', importPath: '@/app/api/ai/plot/create/initiate/route', endpoint: '/api/ai/plot/create/initiate', userInstruction: 'Heldenreise mit zwei Wendepunkten', resultKey: 'plots' },
  { name: 'narrative', importPath: '@/app/api/ai/narrative/create/initiate/route', endpoint: '/api/ai/narrative/create/initiate', userInstruction: 'Personal-Erzähler in der dritten Person', resultKey: 'narratives' },
  { name: 'audience', importPath: '@/app/api/ai/audience/create/initiate/route', endpoint: '/api/ai/audience/create/initiate', userInstruction: 'Grundschulkinder zwischen 6 und 9', resultKey: 'audiences' },
  { name: 'style', importPath: '@/app/api/ai/style/create/initiate/route', endpoint: '/api/ai/style/create/initiate', userInstruction: 'Lebendiger, einfacher Stil', resultKey: 'styles' },
  { name: 'section', importPath: '@/app/api/ai/section/create/initiate/route', endpoint: '/api/ai/section/create/initiate', userInstruction: '5 Kapitel-Skizzen für ein kurzes Abenteuer', resultKey: 'sections' },
  { name: 'book-title', importPath: '@/app/api/ai/book-title/create/initiate/route', endpoint: '/api/ai/book-title/create/initiate', userInstruction: 'Magischer Titel für ein Kinder-Abenteuer', resultKey: 'titles' },
  { name: 'world-lore', importPath: '@/app/api/ai/world-lore/create/initiate/route', endpoint: '/api/ai/world-lore/create/initiate', userInstruction: 'Magisches Königreich mit drei Regeln', resultKey: 'worldLore' },
];

describe('book-creator /initiate (live)', () => {
  for (const route of ROUTES) {
    it(`${route.name} — happy path`, async () => {
      if (skipReason) {
        console.log(`SKIP ${route.name}: ${skipReason}`);
        return;
      }
      const mod = await import(/* @vite-ignore */ route.importPath);

      const report = await runInitiateLiveTest(testUserId, {
        handler: mod.POST,
        endpoint: route.endpoint,
        body: {
          userInstruction: route.userInstruction,
          model: TEST_MODEL,
          bookLanguage: 'de',
          scribomateBookData: baseBookData,
        },
        // Permissive schema — every entity creator returns at least one item
        // under the route's result key. We don't pin the per-item shape here;
        // the route's own Zod schema in the worker enforces that.
        resultSchema: z.object({}).passthrough(),
      });

      console.log(`[book-creator/${route.name}] reserved=${report.reserved}, actual=${report.actual}`);
      expect(report.actual).toBeGreaterThan(0);
      expect(report.actual).toBeLessThanOrEqual(report.reserved);
    });
  }

  it('series-ideas — happy path (expects channel context)', async () => {
    if (skipReason) {
      console.log(`SKIP series-ideas: ${skipReason}`);
      return;
    }
    const mod = await import('@/app/api/ai/series/ideas/initiate/route');
    const report = await runInitiateLiveTest(testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/series/ideas/initiate',
      body: {
        userInstruction: 'Drei Serienideen für Kinder-Detektive',
        model: TEST_MODEL,
        bookLanguage: 'de',
        scribomateBookData: {
          ...baseBookData,
          channelContext: { name: 'Kids Mystery', focus: 'Detektivgeschichten' },
        },
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[book-creator/series-ideas] reserved=${report.reserved}, actual=${report.actual}`);
  });

  it('series-plot — happy path', async () => {
    if (skipReason) {
      console.log(`SKIP series-plot: ${skipReason}`);
      return;
    }
    const mod = await import('@/app/api/ai/series/plot/initiate/route');
    const report = await runInitiateLiveTest(testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/series/plot/initiate',
      body: {
        userInstruction: 'Übergreifender Plot für eine 5-teilige Detektiv-Serie',
        model: TEST_MODEL,
        bookLanguage: 'de',
        scribomateBookData: {
          ...baseBookData,
          channelContext: { name: 'Kids Mystery', focus: 'Detektivgeschichten' },
        },
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[book-creator/series-plot] reserved=${report.reserved}, actual=${report.actual}`);
  });
});
