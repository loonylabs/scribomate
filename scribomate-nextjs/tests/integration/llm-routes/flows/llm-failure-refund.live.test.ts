/**
 * Live-LLM Flow Test — E: LLM-Failure → Full Refund
 *
 * Design goal of the job pipeline: a connection kill / container crash between
 * the LLM response and the credit deduction must be closed universally — a
 * failed LLM call never costs the user credits. This is the test that proves it.
 *
 * Flow:
 *   1. /api/ai/genre/create/initiate posts a fresh job (status=pending,
 *      reserved_credits > 0).
 *   2. We `vi.spyOn` `createGenreUseCase.execute` to throw a synthetic error
 *      BEFORE any real LLM call hits the provider — this models a
 *      provider-side failure (token budget exceeded, content-policy reject,
 *      transient 5xx) where no completion is returned.
 *   3. The orchestrator's worker catches the throw, marks the job `failed`,
 *      calls `refund_credits` to release the reservation, never calls
 *      `commit_credits`, and never writes to a domain table.
 *
 * Expected end state:
 *   - sys_jobs_llm.status = 'failed', credits_actual = 0/null
 *   - sys_jobs_llm.error_message contains the synthetic error text
 *   - bill_quota_balances.reserved_credits back to 0 (refund released)
 *   - bill_quota_balances.credits unchanged from before /initiate (no debit)
 *   - bill_usage_logs has NO entry for this job (no charge happened)
 *
 * Cost: $0 (no provider call).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import type { NextRequest, NextResponse } from 'next/server';

import {
  LOCAL_URL,
  LOCAL_SERVICE_KEY,
  TEST_MODEL,
  adminClient,
  checkLiveTestPreconditions,
  pickTestUser,
  resetBalance,
  cleanupTestJobs,
  fetchBalance,
} from '../_shared/initiate-route-helper';
import { waitForLLMJobCompletion } from '@/../tests/helpers/jobWait';
import { createGenreUseCase } from '@/usecases/ai-usecases/book-creator';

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

vi.setConfig({ testTimeout: 60_000 });

const SYNTHETIC_ERROR = '[llm-failure-refund-test] synthetic LLM provider failure';
const TARGET_BALANCE = 1_000_000;

let testUserId: string;
let initialCredits: number;
let skipReason: string | null = null;

beforeAll(async () => {
  skipReason = await checkLiveTestPreconditions();
  if (skipReason) {
    console.log(`[llm-failure-refund.live] SKIP: ${skipReason}`);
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

async function countUsageLogs(userId: string): Promise<number> {
  const supabase = adminClient();
  const { count } = await supabase
    .from('bill_usage_logs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  return count ?? 0;
}

describe('Flow E — LLM failure → full refund', () => {
  it('genre/create: usecase throws synthetic error → job failed, full refund, no commit', async () => {
    if (skipReason) {
      console.log(`SKIP llm-failure-refund: ${skipReason}`);
      return;
    }

    // Spy on the UseCase that the genre/create worker will invoke. Throwing
    // here mimics any failure mode where the LLM never returns a usable
    // result (provider 5xx, content-policy reject, token-budget overrun,
    // network blip mid-response). The worker's try/catch must:
    //   - Mark the job failed (status='failed', error_message captures throw)
    //   - Refund the reservation (reserved_credits → 0)
    //   - NOT debit credits (no commit_credits call)
    //   - NOT touch the domain table
    const spy = vi
      .spyOn(createGenreUseCase, 'execute')
      .mockRejectedValue(new Error(SYNTHETIC_ERROR));

    try {
      const balanceBefore = await fetchBalance(testUserId);
      const usageLogsBefore = await countUsageLogs(testUserId);

      const mod = await import('@/app/api/ai/genre/create/initiate/route');
      const req = new (require('next/server')
        .NextRequest as typeof import('next/server').NextRequest)(
        'http://localhost/api/ai/genre/create/initiate',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            userInstruction: 'Magische Abenteuer für Kinder',
            model: TEST_MODEL,
            bookLanguage: 'de',
            scribomateBookData: {
              book: { bookType: 'childrens_book', bookLanguage: 'de' },
            },
          }),
        },
      );
      const res: NextResponse = await mod.POST(req);
      expect(res.status).toBe(200);
      const init = (await res.json()) as {
        success: boolean;
        jobId: string;
        status: string;
        estimatedCredits: number;
      };
      expect(init.success).toBe(true);
      expect(init.jobId).toBeTruthy();
      expect(init.status).toBe('pending');
      const reserved = init.estimatedCredits;
      expect(reserved).toBeGreaterThan(0);

      // Reservation must be visible mid-flight
      const balanceMid = await fetchBalance(testUserId);
      expect(
        balanceMid.reserved_credits,
        'reservation should be visible after /initiate',
      ).toBeGreaterThan(0);

      // Worker hits the spy → throws → job ends as failed
      const jobRow = await waitForLLMJobCompletion(init.jobId, {
        timeoutMs: 30_000,
      });
      expect(jobRow.status, `job ${jobRow.id} must be failed`).toBe('failed');
      expect(jobRow.error_message ?? '').toContain('synthetic LLM provider failure');
      expect(jobRow.credits_actual ?? 0, 'no credits should be charged on failure').toBe(0);

      // Reservation released, no balance debit
      const balanceAfter = await fetchBalance(testUserId);
      expect(
        balanceAfter.reserved_credits,
        'reserved_credits must be back to 0 after refund',
      ).toBe(0);
      expect(
        balanceAfter.credits,
        'credits balance must be unchanged on full refund',
      ).toBe(balanceBefore.credits);

      // No new usage log row — `bill_usage_logs` is the audit trail for
      // actual charges. A failed-before-LLM job must produce zero new entries
      // for this user since the test started.
      const usageLogsAfter = await countUsageLogs(testUserId);
      expect(
        usageLogsAfter - usageLogsBefore,
        'no new bill_usage_logs entry should exist for a failed job',
      ).toBe(0);

      console.log(
        `[flow E llm-failure-refund] reserved=${reserved}, ` +
          `balanceBefore=${balanceBefore.credits}, balanceAfter=${balanceAfter.credits}, ` +
          `newUsageLogs=${usageLogsAfter - usageLogsBefore}`,
      );
    } finally {
      spy.mockRestore();
    }
  });
});
