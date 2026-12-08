/**
 * Live-LLM Integration Tests — Moment Video /initiate routes (Phase 2)
 *
 *   - moment-video/generate-prompt   (transforms moment → cinematic TTV prompt)
 *
 * Note: `/api/exports/moment-video/initiate` (the actual TTV generation
 * endpoint) is NOT covered here — it kicks off Veo video rendering which
 * costs significant credits and is covered by dedicated Veo integration
 * tests outside the live-LLM suite.
 *
 * Run:
 *   npm run test:integration:llm -- tests/integration/llm-routes/routes/moment-video.live.test.ts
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

setupLiveLLMSuite('moment-video');

// Self-contained fixture (R105) — moment-video/generate-prompt requires
// `bookId` only as FK to sys_jobs_llm.book_id; no DB read in the worker.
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

describe('moment-video /initiate (live)', () => {
  it('moment-video/generate-prompt — happy path', async () => {
    if (!shouldRun('moment-video/generate-prompt')) return;
    const mod = await import('@/app/api/exports/moment-video/generate-prompt/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/exports/moment-video/generate-prompt/initiate',
      body: {
        bookId: TEST_BOOK_ID,
        momentDescription: 'Ein Drache fliegt über den Wald, die Sonne geht hinter den Bergen unter.',
        visualElements: ['Drache', 'Wald', 'Sonnenuntergang'],
        mood: 'magisch und friedlich',
        characters: [
          { name: 'Drago', visualDescription: 'Roter Drache mit goldenen Schuppen und großen Flügeln' },
        ],
        storyTitle: 'Drachenflug',
        model: TEST_MODEL,
      },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[moment-video/generate-prompt] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });
});
