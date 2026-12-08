/**
 * Live-LLM Flow Test — Idempotency
 *
 * Test F from the matrix: Two identical /initiate POSTs within the 60s
 * idempotency window must return the SAME jobId. The second call must NOT
 * trigger a new LLM call and must NOT charge credits a second time.
 *
 * One LLM call's worth of cost.
 */

import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';

import {
  TEST_MODEL,
  adminClient,
  fetchBalance,
} from '../_shared/initiate-route-helper';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  fixtureBookData,
} from '../_shared/test-fixture';
import { waitForLLMJobCompletion } from '@/../tests/helpers/jobWait';

setupLiveLLMSuite('idempotency');

function buildBody() {
  return {
    userInstruction: 'Idempotency-Test: Magische Tiere als Gefährten',
    model: TEST_MODEL,
    bookLanguage: 'de',
    scribomateBookData: fixtureBookData,
  };
}

describe('Idempotency — same input within 60s window returns existing jobId', () => {
  // F1 (Pipeline-level idempotency on the Story-Spark route) was removed during
  // the Story Spark Reimagined refactor. A new Pipeline-level idempotency test
  // will be re-added once /api/story-spark/<mode>/initiate ships in Plan 2.

  it('F — second POST returns same jobId, no second LLM call, no second charge', async () => {
    if (!shouldRun('idempotency F')) return;

    const balanceBefore = await fetchBalance(ctx.testUserId);
    const supabase = adminClient();

    // 1. First POST — creates the job and starts the worker.
    const { POST } = await import('@/app/api/ai/genre/create/initiate/route');
    const url = 'http://localhost/api/ai/genre/create/initiate';
    const body = buildBody();

    const res1 = await POST(
      new NextRequest(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
    expect(res1.status).toBe(200);
    const init1 = (await res1.json()) as {
      jobId: string;
      alreadyRunning?: boolean;
      estimatedCredits: number;
    };
    expect(init1.alreadyRunning ?? false).toBe(false);

    // 2. Second POST with the SAME body — should idem-hit and return same jobId.
    const res2 = await POST(
      new NextRequest(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
    expect(res2.status).toBe(200);
    const init2 = (await res2.json()) as { jobId: string; alreadyRunning?: boolean };
    expect(init2.jobId, 'second POST must return the same jobId').toBe(init1.jobId);
    expect(init2.alreadyRunning, 'second POST should be flagged alreadyRunning').toBe(true);

    // 3. Wait for the (single) worker to complete.
    const jobRow = await waitForLLMJobCompletion(init1.jobId, { timeoutMs: 60_000 });
    expect(jobRow.status).toBe('completed');
    const actual = jobRow.credits_actual ?? 0;

    // 4. Balance: dropped by EXACTLY one charge, not two.
    const balanceAfter = await fetchBalance(ctx.testUserId);
    const balanceDelta = balanceBefore.credits - balanceAfter.credits;
    expect(Math.abs(balanceDelta - actual)).toBeLessThanOrEqual(1);

    // 5. The single charge produces ONE bill_usage_logs entry. The
    //    deductions are tied to ledger entries via reference_id (which
    //    points to the usage_log id, not the job id), so the cleanest
    //    invariant is: balance dropped by exactly `actual` once. The
    //    after-balance check above already proved that.
    //    Additional sanity: there is exactly one usage log linked to a
    //    single ledger row whose amount_change equals `actual`.
    const { data: usageLog } = await supabase
      .from('bill_usage_logs')
      .select('id, ledger_id, credits_deducted')
      .eq('user_id', ctx.testUserId)
      .gte('created_at', new Date(Date.now() - 60_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .single();
    expect(usageLog?.credits_deducted).toBe(balanceDelta);

    console.log(
      `[idempotency F] jobId=${init1.jobId}, both calls returned same id, ` +
        `balance dropped by ${balanceDelta}, single ledger entry`,
    );
  });
});
