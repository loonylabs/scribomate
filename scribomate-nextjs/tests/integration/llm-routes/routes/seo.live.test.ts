/**
 * Live-LLM Integration Tests — SEO /initiate routes
 *
 *   - seo/book/generate     (loads book + sections + characters, runs LLM)
 *   - seo/book/tiktok       (compact context, runs LLM)
 *   - seo/book/instagram    (compact context, runs LLM)
 *   - seo/series/generate   (loads series + episodes, runs LLM)
 *
 * Run:
 *   npm run test:integration:llm -- tests/integration/llm-routes/routes/seo.live.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';

import { TEST_MODEL, runInitiateLiveTest } from '../_shared/initiate-route-helper';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  createSimpleLlmTestBook,
  deleteSimpleLlmTestBook,
  type SimpleLlmFixture,
} from '../_shared/test-fixture';

setupLiveLLMSuite('seo');

// Self-contained book fixture — replaces a formerly hardcoded dev-DB book id,
// which this file still had after the other suites were migrated.
let bookFixture: SimpleLlmFixture;

// Series owned by the developer account on the dev DB.
// Series fixture is harder to build (own RPC etc.) — keep hardcoded with
// the existing skip-on-not-owned guard.
const TEST_SERIES_ID = '00000000-0000-4000-8000-000000000101';

beforeAll(async () => {
  if (ctx.skipReason) return;
  bookFixture = await createSimpleLlmTestBook({ withCharacterEntities: true });
});

afterAll(async () => {
  if (ctx.skipReason || !bookFixture) return;
  await deleteSimpleLlmTestBook(bookFixture);
});

describe('seo /initiate (live)', () => {
  it('seo/book/generate — happy path', async () => {
    if (!shouldRun('seo/book/generate')) return;
    const mod = await import('@/app/api/ai/seo/book/generate/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/seo/book/generate/initiate',
      body: {
        bookId: bookFixture.bookId,
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[seo/book/generate] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('seo/book/tiktok — happy path', async () => {
    if (!shouldRun('seo/book/tiktok')) return;
    const mod = await import('@/app/api/ai/seo/book/tiktok/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/seo/book/tiktok/initiate',
      body: {
        bookId: bookFixture.bookId,
        model: TEST_MODEL,
        channelName: 'Scribomate Kids',
      },
      resultSchema: z.object({
        seo: z.object({
          overlayHook: z.string().min(1),
          overlayCta: z.string().min(1),
          caption: z.string().min(1),
          hashtags: z.array(z.string()).max(5).optional(),
          generatedAt: z.string(),
        }),
      }),
    });
    console.log(`[seo/book/tiktok] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('seo/book/instagram — happy path', async () => {
    if (!shouldRun('seo/book/instagram')) return;
    const mod = await import('@/app/api/ai/seo/book/instagram/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/ai/seo/book/instagram/initiate',
      body: {
        bookId: bookFixture.bookId,
        model: TEST_MODEL,
        channelName: 'Scribomate Kids',
      },
      resultSchema: z.object({
        seo: z.object({
          overlayHook: z.string().min(1),
          overlayCta: z.string().min(1),
          caption: z.string().min(1),
          hashtags: z.array(z.string()).max(5).optional(),
          generatedAt: z.string(),
        }),
      }),
    });
    console.log(`[seo/book/instagram] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('seo/series/generate — happy path (skips if dev series unavailable)', async () => {
    if (!shouldRun('seo/series/generate')) return;
    const mod = await import('@/app/api/ai/seo/series/generate/initiate/route');
    try {
      const report = await runInitiateLiveTest(ctx.testUserId, {
        handler: mod.POST,
        endpoint: '/api/ai/seo/series/generate/initiate',
        body: {
          seriesId: TEST_SERIES_ID,
          model: TEST_MODEL,
        },
        resultSchema: z.object({}).passthrough(),
      });
      console.log(`[seo/series/generate] reserved=${report.reserved}, actual=${report.actual}`);
      expect(report.actual).toBeGreaterThan(0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Series not found')) {
        console.log(`[seo/series/generate] SKIP: dev series ${TEST_SERIES_ID} not owned by test user`);
        return;
      }
      throw err;
    }
  });
});
