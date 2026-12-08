/**
 * Live-LLM Flow Tests — Insufficient Credits
 *
 * Tests C from the test matrix: when the user balance < worstCaseCredits,
 * /initiate returns 402 IMMEDIATELY, no sys_jobs_llm row is created, and
 * the balance stays untouched.
 *
 * Two paths:
 *   - Single-LLM /initiate (Book-Creator/genre)
 *   - Pipeline /initiate (Story-Spark, sum of N+1 worst-case calls)
 *
 * No real LLM calls fire here — the orchestrator rejects synchronously
 * before reservation succeeds. So this is fast (~100ms per test).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';

import {
  TEST_MODEL,
  adminClient,
  fetchBalance,
  resetBalance,
} from '../_shared/initiate-route-helper';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  fixtureBookData,
  createSimpleLlmTestBook,
  deleteTestBook,
} from '../_shared/test-fixture';

setupLiveLLMSuite('insufficient-credits');

// Self-contained pipeline-fixture book (R105) — needed by C2 to satisfy the
// FK on sys_jobs_pipeline.book_id without depending on dev DB state.
let PIPELINE_BOOK_ID: string;

beforeAll(async () => {
  if (ctx.skipReason) return;
  const fixture = await createSimpleLlmTestBook();
  PIPELINE_BOOK_ID = fixture.bookId;
});

afterAll(async () => {
  if (ctx.skipReason || !PIPELINE_BOOK_ID) return;
  await deleteTestBook(PIPELINE_BOOK_ID);
});

describe('Insufficient Credits — 402 before any LLM call or reservation', () => {
  it('C1 — Single-LLM /initiate returns 402 when balance < worstCase, no job created', async () => {
    if (!shouldRun('insufficient-credits C1')) return;

    // Set balance to 1 credit — well below any worst-case reservation.
    await resetBalance(ctx.testUserId, 1);
    const supabase = adminClient();
    const { count: jobsBeforeCount } = await supabase
      .from('sys_jobs_llm')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ctx.testUserId);

    const { POST } = await import('@/app/api/ai/genre/create/initiate/route');
    const req = new NextRequest('http://localhost/api/ai/genre/create/initiate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        userInstruction: 'Magische Genres',
        model: TEST_MODEL,
        bookLanguage: 'de',
        scribomateBookData: fixtureBookData,
      }),
    });
    const res = await POST(req);
    expect(res.status, 'should return 402 when balance insufficient').toBe(402);

    // No sys_jobs_llm row created.
    const { count: jobsAfterCount } = await supabase
      .from('sys_jobs_llm')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ctx.testUserId);
    expect(jobsAfterCount).toBe(jobsBeforeCount);

    // Balance untouched.
    const balance = await fetchBalance(ctx.testUserId);
    expect(balance.credits).toBe(1);
    expect(balance.reserved_credits).toBe(0);
  });

  // C2 (Pipeline-level 402 on Story-Spark route) was removed during the Story
  // Spark Reimagined refactor. A new Pipeline-level test will be re-added once
  // /api/story-spark/<mode>/initiate ships in Plan 2.
});
