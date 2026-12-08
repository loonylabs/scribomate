/**
 * Live-LLM Integration Tests — Simple LLM /initiate routes (Phase 2)
 *
 * Pure LLM routes that need only minimal DB pre-state (existing book row),
 * no fixture builder. Each test exercises one /initiate endpoint end-to-end
 * and asserts the orchestrator credit + result-data invariants.
 *
 * Includes:
 *   - thumbnail/extract-context        (loads sections, runs LLM, persists)
 *   - thumbnail/suggest-title          (pure LLM)
 *   - thumbnail/suggest-subtitle       (pure LLM)
 *   - text-improvement/synonym         (pure LLM)
 *   - compression/entity               (pure LLM)
 *   - cover/concept                    (loads book, runs LLM)
 *   - book-summary/generate            (loads sections + summaries, runs LLM)
 *
 * Run:
 *   npm run test:integration:llm -- tests/integration/llm-routes/routes/simple-llm.live.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';

import { TEST_MODEL, runInitiateLiveTest } from '../_shared/initiate-route-helper';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  createSimpleLlmTestBook,
  deleteTestBook,
} from '../_shared/test-fixture';

setupLiveLLMSuite('simple-llm');

// Self-contained test fixture (R105) — book + 3 sections with draft / summary
// / voice_assignments live-built in beforeAll, cleaned up in afterAll.
let TEST_BOOK_ID: string;

beforeAll(async () => {
  if (ctx.skipReason) return;
  const fixture = await createSimpleLlmTestBook();
  TEST_BOOK_ID = fixture.bookId;
});

afterAll(async () => {
  if (ctx.skipReason || !TEST_BOOK_ID) return;
  await deleteTestBook(TEST_BOOK_ID);
});

describe('simple-llm /initiate (live)', () => {
  it('thumbnail/extract-context — happy path (loads sections from DB)', async () => {
    if (!shouldRun('thumbnail/extract-context')) return;
    const mod = await import('@/app/api/ai/thumbnail/extract-context/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/thumbnail/extract-context/initiate',
      body: {
        bookId: TEST_BOOK_ID,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[thumbnail/extract-context] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('thumbnail/suggest-title — happy path', async () => {
    if (!shouldRun('thumbnail/suggest-title')) return;
    const mod = await import('@/app/api/ai/thumbnail/suggest-title/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/thumbnail/suggest-title/initiate',
      body: {
        bookId: TEST_BOOK_ID,
        bookTitle: 'Der Schatten von Rasmus',
        genre: 'Kinderabenteuer',
        audience: 'Grundschulkinder',
        targetAgeGroup: '6-9',
        mood: 'magical',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[thumbnail/suggest-title] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('thumbnail/suggest-subtitle — happy path', async () => {
    if (!shouldRun('thumbnail/suggest-subtitle')) return;
    const mod = await import('@/app/api/ai/thumbnail/suggest-subtitle/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/thumbnail/suggest-subtitle/initiate',
      body: {
        bookId: TEST_BOOK_ID,
        bookTitle: 'Der Schatten von Rasmus',
        genre: 'Kinderabenteuer',
        audience: 'Grundschulkinder',
        targetAgeGroup: '6-9',
        mood: 'cozy',
        thumbnailTitle: 'Magischer Schatten',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[thumbnail/suggest-subtitle] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('text-improvement/synonym — happy path', async () => {
    if (!shouldRun('text-improvement/synonym')) return;
    const mod = await import('@/app/api/ai/text-improvement/synonym/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/text-improvement/synonym/initiate',
      body: {
        text: 'An der Wand hängt ein Bild.',
        wordToReplace: 'Wand',
        context: 'Beschreibung eines Zimmers in einer Kindergeschichte',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[text-improvement/synonym] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('compression/entity — happy path', async () => {
    if (!shouldRun('compression/entity')) return;
    const mod = await import('@/app/api/ai/compression/entity/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/compression/entity/initiate',
      body: {
        entityType: 'character',
        entityData: {
          name: 'Wanda',
          description:
            'Wanda ist ein sechsjähriges Mädchen mit roten Zöpfen und grauen Augen. Sie liebt Abenteuer und ihren kleinen Hund Bello, mit dem sie täglich durch den verzauberten Wald streift. Sie ist mutig, neugierig und immer bereit zu helfen.',
          traits: ['mutig', 'neugierig', 'hilfsbereit'],
          age: 9,
        },
        compressionLevel: 'mid',
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[compression/entity] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('cover/concept — happy path', async () => {
    if (!shouldRun('cover/concept')) return;
    const mod = await import('@/app/api/ai/cover/concept/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/cover/concept/initiate',
      body: {
        bookId: TEST_BOOK_ID,
        bookLanguage: 'de',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[cover/concept] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('book-summary/generate — happy path (requires section summaries)', async () => {
    if (!shouldRun('book-summary/generate')) return;
    const mod = await import('@/app/api/ai/book-summary/generate/initiate/route');
    // The fixture seeds at least one section with summary.hasData=true so
    // the worker has something to summarise. We assert success here — the
    // fixture controls this invariant, so a failure is a real regression.
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/book-summary/generate/initiate',
      body: {
        bookId: TEST_BOOK_ID,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[book-summary/generate] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });
});
