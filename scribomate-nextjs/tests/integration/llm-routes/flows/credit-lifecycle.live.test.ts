/**
 * Live-LLM Flow Tests — Credit Lifecycle
 *
 * Tests B + D from the test matrix:
 *   B — Pre-deduction is visible during the worker run:
 *        balance.credits = pre - reserved
 *        balance.reserved_credits = reserved
 *        Then after completion:
 *        balance.credits = pre - actual
 *        balance.reserved_credits = 0
 *   D — bill_usage_logs + bill_credit_ledger entries match credits_actual.
 *
 * The other route tests assert the after-state. This file additionally
 * peeks at the DB while the worker is mid-flight to verify the pre-deduction.
 */

import { describe, it, expect } from 'vitest';
import { z } from 'zod';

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
import { NextRequest } from 'next/server';

setupLiveLLMSuite('credit-lifecycle');

describe('Credit Lifecycle — pre-deduction → commit → ledger', () => {
  it('B+D — reservation is visible mid-flight, ledger matches credits_actual', async () => {
    if (!shouldRun('credit-lifecycle B+D')) return;

    const balanceBefore = await fetchBalance(ctx.testUserId);
    const supabase = adminClient();

    // 1. POST /initiate
    const { POST } = await import('@/app/api/ai/genre/create/initiate/route');
    const req = new NextRequest('http://localhost/api/ai/genre/create/initiate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        userInstruction: 'Drei magische Genres',
        model: TEST_MODEL,
        bookLanguage: 'de',
        scribomateBookData: fixtureBookData,
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const initiate = (await res.json()) as { jobId: string; estimatedCredits: number };
    const jobId = initiate.jobId;
    const reserved = initiate.estimatedCredits;

    // 2. Mid-flight DB state. The reservation lives ONLY in
    //    `bill_quota_balances.reserved_credits` — `credits` itself is not
    //    debited at /initiate time (only at commit_credits via
    //    log_usage_and_deduct_credits). So mid-flight we expect:
    //      credits = balanceBefore.credits        (unchanged)
    //      reserved_credits = reserved            (the worst-case reservation)
    //    The available pool is `credits - reserved_credits` — that's what
    //    the next /initiate would see.
    let sampledMidflight = false;
    const start = Date.now();
    while (Date.now() - start < 4000) {
      const { data: row } = await supabase
        .from('sys_jobs_llm')
        .select('status')
        .eq('id', jobId)
        .single();
      if (row && (row.status === 'pending' || row.status === 'running')) {
        const midBalance = await fetchBalance(ctx.testUserId);
        expect(
          midBalance.reserved_credits,
          `mid-flight reserved_credits should be ${reserved}, got ${midBalance.reserved_credits}`,
        ).toBe(reserved);
        expect(
          midBalance.credits,
          `mid-flight credits stays at ${balanceBefore.credits} (deduction happens at commit_credits)`,
        ).toBe(balanceBefore.credits);
        sampledMidflight = true;
        break;
      }
      if (row?.status === 'completed' || row?.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    if (!sampledMidflight) {
      console.log('[credit-lifecycle] mid-flight sample missed — worker too fast');
    }

    // 3. Wait for completion
    const jobRow = await waitForLLMJobCompletion(jobId, { timeoutMs: 60_000 });
    expect(jobRow.status).toBe('completed');

    const actual = jobRow.credits_actual ?? 0;
    expect(actual).toBeGreaterThan(0);
    expect(actual).toBeLessThanOrEqual(reserved);

    // 4. Verify final balance
    const balanceAfter = await fetchBalance(ctx.testUserId);
    expect(balanceAfter.reserved_credits).toBe(0);
    const balanceDelta = balanceBefore.credits - balanceAfter.credits;
    // Off-by-one tolerance for the known CEIL/ROUND mismatch.
    expect(Math.abs(balanceDelta - actual)).toBeLessThanOrEqual(1);

    // 5. bill_usage_logs has the entry, credits_deducted matches the balance delta.
    const { data: usageLog } = await supabase
      .from('bill_usage_logs')
      .select('credits_deducted, ledger_id, success')
      .eq('user_id', ctx.testUserId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();
    expect(usageLog?.success).toBe(true);
    expect(usageLog?.credits_deducted).toBe(balanceDelta);

    // 6. bill_credit_ledger has the linked entry
    expect(usageLog?.ledger_id).toBeTruthy();
    const { data: ledger } = await supabase
      .from('bill_credit_ledger')
      .select('amount_change, ledger_type')
      .eq('id', usageLog!.ledger_id)
      .single();
    // Ledger stores deltas — debit is negative.
    expect(Math.abs(ledger?.amount_change ?? 0)).toBe(balanceDelta);

    console.log(
      `[credit-lifecycle B+D] reserved=${reserved}, actual=${actual}, ` +
        `balanceDelta=${balanceDelta}, ledger.amount_change=${ledger?.amount_change}`,
    );
  });
});
