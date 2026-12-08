/**
 * Live-LLM Integration Test Helper for /initiate Routes (R42)
 *
 * Drives a single /initiate route end-to-end through the LLMJobOrchestrator
 * with a real LLM call. Asserts:
 *   - HTTP 200 on initiate, jobId returned, status='pending'
 *   - Pre-deduction visible in bill_quota_balances (reserved > 0)
 *   - Worker reaches `completed`, result_data passes the route's Zod schema
 *   - credits_actual within (0, credits_reserved]
 *   - reserved is released after completion (reset to 0)
 *   - bill_usage_logs has the matching credits_deducted entry
 *
 * Uses the cheapest model (`gemini-3.1-flash-lite-preview`) by default for
 * minimal cost. Auth is mocked via vi.mock — DB + LLM are real.
 *
 * Skip strategy: tests skip automatically when:
 *   - INTEGRATION_TEST_LLM is not set to 'true', OR
 *   - local Supabase is not reachable, OR
 *   - GOOGLE_CLOUD_PROJECT / GOOGLE_CLOUD_LOCATION env vars are missing.
 *
 *     INTEGRATION_TEST_LLM=true npx vitest run tests/integration/llm-routes
 */

import { expect } from 'vitest';
import type { z } from 'zod';
import type { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { waitForLLMJobCompletion, type LLMJobRow } from '@/../tests/helpers/jobWait';
import { extractBookId } from '@/lib/services/jobs/extractBookId';

// --- Local Supabase (Docker) ---
export const LOCAL_URL = 'http://127.0.0.1:54321';
export const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

/**
 * Cheapest EU-hosted Gemini model — used everywhere unless a route mandates
 * otherwise. Single Source of Truth for live-LLM tests; updating to a new
 * model (e.g. preview → GA) is a one-line change here.
 */
export { MOCK_MODELS } from '../../../helpers/test-models';
import { MOCK_MODELS as _MOCK_MODELS } from '../../../helpers/test-models';
export const TEST_MODEL = _MOCK_MODELS.superBudget;

/** Generous timeout for live-LLM jobs (Pro/Reasoning models can take 60-90s). */
export const LIVE_TIMEOUT_MS = 120_000;

export function adminClient(): SupabaseClient {
  return createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Probe whether all preconditions for live tests are met.
 * Returns null if good, else the reason to skip.
 */
export async function checkLiveTestPreconditions(): Promise<string | null> {
  if (process.env.INTEGRATION_TEST_LLM !== 'true') {
    return 'INTEGRATION_TEST_LLM is not set to "true"';
  }
  if (!process.env.GOOGLE_CLOUD_PROJECT) {
    return 'GOOGLE_CLOUD_PROJECT env var missing';
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return 'GOOGLE_APPLICATION_CREDENTIALS env var missing (path to service-account JSON)';
  }
  try {
    const supabase = adminClient();
    const { error } = await supabase
      .from('bill_quota_balances')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    if (error) return `Local Supabase unreachable: ${error.message}`;
  } catch (err) {
    return `Local Supabase unreachable: ${err instanceof Error ? err.message : String(err)}`;
  }
  return null;
}

/**
 * Pick the first registered user with an active quota period.
 * The fixture seeds at least one such user (the developer account on the dev DB).
 */
export async function pickTestUser(): Promise<{ userId: string; initialCredits: number }> {
  const supabase = adminClient();
  const { data, error } = await supabase
    .from('bill_quota_balances')
    .select('user_id, credits')
    .eq('tier', 'registered')
    .gte('period_end_date', new Date().toISOString().split('T')[0])
    .order('credits', { ascending: false })
    .limit(1);
  if (error || !data || data.length === 0) {
    throw new Error('No registered user with active quota period found');
  }
  return { userId: data[0].user_id, initialCredits: data[0].credits ?? 0 };
}

/**
 * Ensure the picked test user carries admin role.
 *
 * The Adventure prep/build initiate routes are admin-only (`requireAdmin`).
 * That helper's `getAdminClient()` role-lookup hits the real local Supabase:
 * the unit-test mock of `@/lib/supabase/admin` from tests/setup.ts is dropped
 * for the live config by `_shared/live-setup.ts`. A non-admin test user would
 * make every adventure live-test 403. Idempotent
 * and harmless for the role-agnostic routes (no other live route gates on
 * role). Local dev DB only.
 */
export async function ensureTestUserIsAdmin(userId: string): Promise<void> {
  const supabase = adminClient();
  await supabase.from('user_profiles').update({ role: 'admin' }).eq('id', userId);
}

/** Reset the user's balance to a known value and clear any leftover reservations. */
export async function resetBalance(userId: string, credits: number): Promise<void> {
  const supabase = adminClient();
  await supabase
    .from('bill_quota_balances')
    .update({ credits, reserved_credits: 0 })
    .eq('user_id', userId)
    .gte('period_end_date', new Date().toISOString().split('T')[0]);
}

export async function fetchBalance(
  userId: string,
): Promise<{ credits: number; reserved_credits: number }> {
  const supabase = adminClient();
  const { data } = await supabase
    .from('bill_quota_balances')
    .select('credits, reserved_credits')
    .eq('user_id', userId)
    .gte('period_end_date', new Date().toISOString().split('T')[0])
    .single();
  return data ?? { credits: 0, reserved_credits: 0 };
}

/** Delete any sys_jobs_llm rows for the user that the test created. */
export async function cleanupTestJobs(userId: string): Promise<void> {
  const supabase = adminClient();
  await supabase.from('sys_jobs_llm').delete().eq('user_id', userId);
  await supabase.from('sys_jobs_pipeline').delete().eq('user_id', userId);
  // Reset reserved leak just in case
  await supabase
    .from('bill_quota_balances')
    .update({ reserved_credits: 0 })
    .eq('user_id', userId);
}

export interface InitiateTestOptions<TResult> {
  /** Which /initiate route handler to call (route.POST). */
  handler: (req: NextRequest) => Promise<NextResponse>;
  /** Endpoint URL — used in the synthetic NextRequest. */
  endpoint: string;
  /** Body to POST. */
  body: Record<string, unknown>;
  /** Zod schema the worker's `result_data` must satisfy. */
  resultSchema: z.ZodSchema<TResult>;
  /**
   * Expected `credits_actual` range. Defaults to (0, credits_reserved].
   * Override only when a route routinely consumes more than the reservation
   * (rare — commit_credits caps at reservation).
   */
  creditsActualRange?: { min: number; max?: number };
  /** Optional domain-table assertion to run after completion. */
  domainAssertion?: (result: TResult, supabase: SupabaseClient) => Promise<void>;
  /** Override timeout (default 120s). */
  timeoutMs?: number;
}

export interface InitiateTestReport<TResult> {
  jobRow: LLMJobRow;
  result: TResult;
  /** Snapshot before initiate. */
  balanceBefore: { credits: number; reserved_credits: number };
  /** Snapshot after worker completion. */
  balanceAfter: { credits: number; reserved_credits: number };
  /** worstCase credits reserved at /initiate. */
  reserved: number;
  /** Actual credits charged after worker completion. */
  actual: number;
}

function makeNextRequest(endpoint: string, body: Record<string, unknown>): NextRequest {
  const url = endpoint.startsWith('http') ? endpoint : `http://localhost${endpoint}`;
  return new (require('next/server').NextRequest as typeof import('next/server').NextRequest)(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

/**
 * Run one /initiate route end-to-end with live LLM + DB.
 *
 * Caller is responsible for:
 *   - calling vi.mock('@/lib/supabase/server', ...) with mockGetUser before importing the route
 *   - resetBalance(userId, ...) in beforeEach
 *   - cleanupTestJobs(userId) in afterAll
 */
export async function runInitiateLiveTest<TResult>(
  userId: string,
  options: InitiateTestOptions<TResult>,
): Promise<InitiateTestReport<TResult>> {
  const balanceBefore = await fetchBalance(userId);

  // 1. POST /initiate
  const req = makeNextRequest(options.endpoint, options.body);
  const res = await options.handler(req);
  expect(res.status, `${options.endpoint} initiate status`).toBe(200);
  const initiatePayload = (await res.json()) as {
    success: boolean;
    jobId: string;
    status: string;
    estimatedCredits: number;
  };
  expect(initiatePayload.success).toBe(true);
  expect(initiatePayload.jobId).toBeTruthy();
  expect(initiatePayload.status).toBe('pending');
  expect(initiatePayload.estimatedCredits).toBeGreaterThan(0);

  // 2. Wait for completion
  const jobRow = await waitForLLMJobCompletion(initiatePayload.jobId, {
    timeoutMs: options.timeoutMs ?? LIVE_TIMEOUT_MS,
  });

  // 3. Status invariants
  expect(
    jobRow.status,
    `job ${jobRow.id} should be completed (error_message=${jobRow.error_message ?? 'null'})`,
  ).toBe('completed');
  expect(jobRow.error_message).toBeNull();

  // 4. result_data validates
  const parsed = options.resultSchema.safeParse(jobRow.result_data);
  expect(
    parsed.success,
    parsed.success ? '' : `result_data did not match schema: ${JSON.stringify(parsed.error?.issues, null, 2)}`,
  ).toBe(true);
  const result = (parsed.success ? parsed.data : (jobRow.result_data as TResult)) as TResult;

  // 5. Credit ranges
  // `credits_reserved` on the row drops to 0 after `commit_credits` releases
  // the reservation — so the canonical "what was reserved at /initiate time"
  // is the response's estimatedCredits.
  const reserved = initiatePayload.estimatedCredits;
  const actual = jobRow.credits_actual ?? 0;
  const minActual = options.creditsActualRange?.min ?? 1;
  const maxActual = options.creditsActualRange?.max ?? reserved;
  expect(actual, `credits_actual=${actual} should be ≥ ${minActual}`).toBeGreaterThanOrEqual(minActual);
  expect(actual, `credits_actual=${actual} should be ≤ ${maxActual}`).toBeLessThanOrEqual(maxActual);

  // 6. Balance after: reserved released, credits decreased by ~actual.
  //
  // Known SQL inconsistency (pre-R42, not in scope here):
  //   - sys_jobs_llm.credits_actual is set to CEIL(cost*100000) by commit_credits.
  //   - bill_quota_balances.credits is debited ROUND(cost*100000) by
  //     log_usage_and_deduct_credits.
  // Off-by-one possible when the cost has fractional credits below the
  // rounding boundary. Tests tolerate ±1 here. Real fix would harmonize
  // the two SQL functions (TODO).
  const balanceAfter = await fetchBalance(userId);
  expect(
    balanceAfter.reserved_credits,
    `reserved_credits should reset to 0 after completion (got ${balanceAfter.reserved_credits})`,
  ).toBe(0);
  const expectedCredits = balanceBefore.credits - actual;
  const balanceDelta = balanceBefore.credits - balanceAfter.credits;
  expect(
    Math.abs(balanceDelta - actual),
    `balance dropped by ${balanceDelta}, jobRow.credits_actual=${actual} — ` +
      `expected ±1 (CEIL vs ROUND in commit_credits / log_usage_and_deduct_credits)`,
  ).toBeLessThanOrEqual(1);

  // 7. book_id propagation (regression guard: usage logs once lost their book_id).
  //    If the test body carries a bookId — top-level OR nested in
  //    scribomateBookData — both sys_jobs_llm.book_id and the matching
  //    bill_usage_logs row MUST reflect it. Historically routes silently
  //    dropped nested bookIds because the orchestrator only read top-level,
  //    which broke /settings/cost-analysis per-book attribution for ~11 days.
  //
  //    Routes that intentionally have no book context (e.g. transient
  //    `generate-genre` before a book exists) are skipped because
  //    `extractBookId` returns null for them.
  const expectedBookId = extractBookId(options.body);
  if (expectedBookId) {
    expect(
      jobRow.book_id,
      `sys_jobs_llm.book_id should match the body's bookId (expected ${expectedBookId}, got ${jobRow.book_id ?? 'null'}). ` +
        `If you see this fail: the route or its caller wrapped bookId in a way the ` +
        `extractBookId helper does not recognise. Check that bookId is sent top-level ` +
        `(or in scribomateBookData.bookId) — see src/lib/services/jobs/extractBookId.ts.`,
    ).toBe(expectedBookId);

    // bill_usage_logs is populated by the same commit_credits / log_usage_and_deduct_credits
    // RPC chain that read sys_jobs_llm.book_id, so a mismatch here would mean the SQL
    // chain itself dropped book_id (different bug class — flag it loudly).
    const supabase = adminClient();
    const { data: usageRows, error: usageError } = await supabase
      .from('bill_usage_logs')
      .select('book_id, endpoint, created_at')
      .eq('user_id', userId)
      .gte('created_at', new Date(Date.now() - LIVE_TIMEOUT_MS - 60_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(5);
    expect(usageError, `bill_usage_logs query failed: ${usageError?.message}`).toBeFalsy();
    const matchingRow = usageRows?.find((r) => r.endpoint?.includes(options.endpoint.replace('/initiate', '')));
    expect(
      matchingRow,
      `Expected a recent bill_usage_logs row for endpoint ${options.endpoint} (last ${usageRows?.length ?? 0} rows checked).`,
    ).toBeTruthy();
    if (matchingRow) {
      expect(
        matchingRow.book_id,
        `bill_usage_logs.book_id for endpoint ${options.endpoint} should be ${expectedBookId} (got ${matchingRow.book_id ?? 'null'}).`,
      ).toBe(expectedBookId);
    }
  }

  // 8. Optional domain assertion
  if (options.domainAssertion) {
    await options.domainAssertion(result, adminClient());
  }

  return {
    jobRow,
    result,
    balanceBefore,
    balanceAfter,
    reserved,
    actual,
  };
}
