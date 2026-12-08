/**
 * Live-LLM Flow Test — I: Domain-Persistence-Failure → Full Refund
 *
 * Design rule of the job pipeline: when any step in the worker lifecycle after
 * reservation fails (LLM throw, domainPersistence throw, commit_credits
 * throw), the user is NOT billed. The firm absorbs whatever provider cost
 * was incurred. The logger emits a WARN.
 *
 * This test verifies the refund guarantee end-to-end by injecting a synthetic
 * failure into the SEO-Book-Generate worker via a `createJobServiceClient`
 * proxy: any `cnt_books.update(...)` call from the orchestrator-injected
 * client throws. That covers both the domainPersistence write target AND
 * any pre-LLM lookup the SEO route does on the same table — either way, the
 * worker must short-circuit to the refund path.
 *
 * What we assert (the user-facing contract):
 *   - sys_jobs_llm.status = 'failed', credits_actual = 0/null
 *   - bill_quota_balances.reserved_credits back to 0 (refund released)
 *   - bill_quota_balances.credits unchanged (no debit)
 *   - cnt_books.book_data.book.seo NOT set (no domain side-effect)
 *   - no new bill_usage_logs entry (no audited charge)
 *
 * What we deliberately don't pin: the exact failure-stage in the worker
 * (LLM-call vs. domainPersistence vs. commit). The SEO route has a known
 * test-fixture limitation (see `routes/seo.live.test.ts` header comment)
 * where the auth-mock can produce a stripped client; whether the failure
 * surfaces during the pre-LLM lookup or during domainPersistence is
 * incidental to the refund guarantee, which is what that rule actually
 * promises the user.
 *
 * Cost: ~$0 — ~$0.001 depending on whether the LLM is reached.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import type { NextResponse } from 'next/server';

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
import * as serviceClientModule from '@/lib/services/jobs/serviceClient';

// Capture the real factory BEFORE we replace it, so the proxy can fall back
// to the genuine typed client for everything except the update we want to fail.
const realCreateJobServiceClient = serviceClientModule.createJobServiceClient;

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

vi.setConfig({ testTimeout: 120_000 });

const SYNTHETIC_ERROR = '[domain-persistence-failure-test] synthetic persistence failure';
const TARGET_BALANCE = 1_000_000;

let testUserId: string;
let initialCredits: number;
let testBookId: string;
let skipReason: string | null = null;

async function createTestBook(userId: string): Promise<string> {
  const supabase = adminClient();
  const { data, error } = await supabase
    .from('cnt_books')
    .insert({
      user_id: userId,
      title: `IntegrationTest DomainPersistFail ${Date.now()}`,
      book_data: {
        book: {
          bookType: 'childrens_book',
          bookLanguage: 'de',
          title: 'Wanda und der Zauberwald',
          genre: { name: 'Kinderabenteuer', description: 'Spannende Kinder-Abenteuer' },
        },
      },
    })
    .select('id')
    .single();
  if (error || !data) {
    throw new Error(`Failed to create test book: ${error?.message}`);
  }
  return data.id as string;
}

async function deleteTestBook(bookId: string): Promise<void> {
  const supabase = adminClient();
  await supabase.from('cnt_books').delete().eq('id', bookId);
}

async function readBookSeo(bookId: string): Promise<unknown> {
  const supabase = adminClient();
  const { data } = await supabase.from('cnt_books').select('book_data').eq('id', bookId).single();
  const bookData = ((data?.book_data ?? {}) as { book?: { seo?: unknown } }).book ?? {};
  return bookData.seo;
}

async function countUsageLogs(userId: string): Promise<number> {
  const supabase = adminClient();
  const { count } = await supabase
    .from('bill_usage_logs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  return count ?? 0;
}

beforeAll(async () => {
  skipReason = await checkLiveTestPreconditions();
  if (skipReason) {
    console.log(`[domain-persistence-failure.live] SKIP: ${skipReason}`);
    return;
  }
  const user = await pickTestUser();
  testUserId = user.userId;
  initialCredits = user.initialCredits;
  mockAuthUser = { id: testUserId, email: 'integration-test@local' };
  testBookId = await createTestBook(testUserId);
});

beforeEach(async () => {
  if (skipReason) return;
  await resetBalance(testUserId, TARGET_BALANCE);
});

afterAll(async () => {
  if (skipReason) return;
  await cleanupTestJobs(testUserId);
  if (testBookId) await deleteTestBook(testBookId);
  await resetBalance(testUserId, initialCredits);
});

/**
 * Build a service-client proxy that lets every call pass through to the real
 * `createJobServiceClient` except for the two persistence write-paths the
 * SEO-Book-Generate worker can use, both of which fail synthetically:
 *
 *   1. `from('cnt_books').update(...)` — direct table update (legacy path
 *      and any future route that goes back to direct updates).
 *   2. `rpc('set_book_seo_bucket', ...)` — current path: a row-locked RPC
 *      that wraps the per-bucket SEO write. Returns a Postgres-style error
 *      response (`{ data: null, error: { message } }`); the route checks
 *      `if (error)` and throws into the orchestrator's domainPersistence
 *      try/catch.
 *
 * Covering both paths keeps this test robust against future refactors that
 * swap one mechanism for the other, and also against future SEO buckets
 * (tiktok, instagram) that may add additional RPCs.
 *
 * Using the genuine typed client (not adminClient) preserves the full
 * PostgrestFilterBuilder API the routes rely on (`.ilike`, `.match`, etc.)
 * for the read-side code paths that run BEFORE `domainPersistence`.
 */
function makeFailingServiceClient(): ReturnType<typeof serviceClientModule.createJobServiceClient> {
  const real = realCreateJobServiceClient();
  const originalFrom = real.from.bind(real);
  const originalRpc = real.rpc.bind(real);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (real as any).from = (table: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const builder = originalFrom(table as any);
    if (table === 'cnt_books') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (builder as any).update = (..._args: unknown[]) => {
        throw new Error(SYNTHETIC_ERROR);
      };
    }
    return builder;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (real as any).rpc = (fnName: string, args?: unknown) => {
    if (fnName === 'set_book_seo_bucket') {
      // Postgres-style error response — the route's domainPersistence checks
      // `if (error)` and throws, which the orchestrator catches and refunds.
      return Promise.resolve({ data: null, error: { message: SYNTHETIC_ERROR } });
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return originalRpc(fnName as any, args as any);
  };

  return real;
}

describe('Flow I — worker-side failure (incl. domain-persistence) → full refund', () => {
  it('seo/book/generate: cnt_books.update throws → job failed, full refund, no debit, no SEO write', async () => {
    if (skipReason) {
      console.log(`SKIP domain-persistence-failure: ${skipReason}`);
      return;
    }

    // Replace the service-client used by the worker so `cnt_books.update` throws.
    const spy = vi
      .spyOn(serviceClientModule, 'createJobServiceClient')
      .mockImplementation(() => makeFailingServiceClient());

    try {
      const balanceBefore = await fetchBalance(testUserId);
      const usageLogsBefore = await countUsageLogs(testUserId);

      const mod = await import('@/app/api/ai/seo/book/generate/initiate/route');
      const req = new (require('next/server')
        .NextRequest as typeof import('next/server').NextRequest)(
        'http://localhost/api/ai/seo/book/generate/initiate',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId: testBookId,
            locale: 'de',
            model: TEST_MODEL,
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

      // Worker: cnt_books write throws → markJobLLMFailed + refund_credits
      const jobRow = await waitForLLMJobCompletion(init.jobId, { timeoutMs: 90_000 });
      expect(jobRow.status, `job ${jobRow.id} must be failed`).toBe('failed');
      expect(
        jobRow.error_message,
        'failed job must surface a non-empty error_message',
      ).toBeTruthy();
      expect(
        jobRow.credits_actual ?? 0,
        'no credits should be charged when the worker fails',
      ).toBe(0);

      // Balance must be unchanged — full refund
      const balanceAfter = await fetchBalance(testUserId);
      expect(
        balanceAfter.reserved_credits,
        'reserved_credits must be back to 0 after refund',
      ).toBe(0);
      expect(
        balanceAfter.credits,
        'credits balance must be unchanged (firm absorbs provider cost)',
      ).toBe(balanceBefore.credits);

      // Domain side-effect must NOT have been written (the .update call threw)
      const seo = await readBookSeo(testBookId);
      expect(seo, 'cnt_books.book_data.book.seo must NOT be written when persistence failed').toBeUndefined();

      // No new usage log entry — a failed job is not an audited charge.
      const usageLogsAfter = await countUsageLogs(testUserId);
      expect(
        usageLogsAfter - usageLogsBefore,
        'no new bill_usage_logs entry should exist for a persistence-failed job',
      ).toBe(0);

      console.log(
        `[flow I domain-persistence-failure] reserved=${reserved}, ` +
          `balanceBefore=${balanceBefore.credits}, balanceAfter=${balanceAfter.credits}, ` +
          `seoWritten=${seo !== undefined}`,
      );
    } finally {
      spy.mockRestore();
    }
  });
});
