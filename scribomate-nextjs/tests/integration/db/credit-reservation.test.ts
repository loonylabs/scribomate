/**
 * R42 / lj01 — Credit Reservation RPC Integration Tests
 *
 * Tests reserve_credits / commit_credits / refund_credits / atomic create
 * helpers against a real local Supabase instance.
 *
 * Skipped unless RUN_LOCAL_DB_TESTS is set — without it every test skips and
 * the run still looks green. With the local Docker-Supabase up:
 *
 *     RUN_LOCAL_DB_TESTS=1 npm test -- tests/integration/db/credit-reservation.test.ts
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';

// --- Local Supabase defaults (public demo keys, safe to commit) ---
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const INITIAL_CREDITS = 1_000_000;

let admin: SupabaseClient;
let liveDb = false;
let testUser: EphemeralTestUser | undefined;
let testUserId: string;
let initialCredits = 0;

vi.setConfig({ testTimeout: 15000 });

async function probeDb(): Promise<boolean> {
  try {
    const client = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
      auth: { persistSession: false },
    });
    const { error } = await client
      .from('bill_quota_balances')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    return !error;
  } catch {
    return false;
  }
}

beforeAll(async () => {
  // Creating the user needs Docker — only behind the flag that runs these tests.
  if (!process.env.RUN_LOCAL_DB_TESTS) return;
  liveDb = await probeDb();
  if (!liveDb) return;

  admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
    auth: { persistSession: false },
  });

  // A user of this file's own — never the developer's account, never shared
  // with another file running in parallel.
  testUser = createEphemeralTestUser('credit-reservation', INITIAL_CREDITS);
  testUserId = testUser.id;
  initialCredits = INITIAL_CREDITS;
});

beforeEach(async () => {
  if (!liveDb) return;

  // Reset balance to known state and clear any leftover reservations / test rows
  await admin
    .from('bill_quota_balances')
    .update({ credits: initialCredits, reserved_credits: 0 })
    .eq('user_id', testUserId)
    .gte('period_end_date', new Date().toISOString().split('T')[0]);

  await admin
    .from('sys_jobs_llm')
    .delete()
    .eq('user_id', testUserId)
    .like('use_case', 'lj01-cr-%');

  await admin
    .from('sys_jobs_pipeline')
    .delete()
    .eq('user_id', testUserId)
    .like('kind', 'lj01-cr-%');
});

afterAll(() => {
  testUser?.cleanup();
});

async function fetchBalance() {
  const { data } = await admin
    .from('bill_quota_balances')
    .select('credits, reserved_credits')
    .eq('user_id', testUserId)
    .gte('period_end_date', new Date().toISOString().split('T')[0])
    .single();
  return data!;
}

async function createLLMJob(useCase: string, estimatedCredits: number, hash: string) {
  const { data, error } = await admin.rpc('create_llm_job_with_reservation', {
    p_user_id: testUserId,
    p_book_id: null as any,
    p_use_case: useCase,
    p_endpoint: '/api/test',
    p_module: 'Test',
    p_action: 'Test',
    p_prompt_input: { hash } as any,
    p_prompt_hash: hash,
    p_estimated_credits: estimatedCredits,
  });
  expect(error).toBeNull();
  return data![0];
}

describe.skipIf(!process.env.RUN_LOCAL_DB_TESTS)('credit-reservation RPCs (live DB)', () => {
  it('reserve_credits succeeds when sufficient credits available', async () => {
    const { data: createRes } = await admin.rpc('create_llm_job_with_reservation', {
      p_user_id: testUserId,
      p_book_id: null as any,
      p_use_case: 'lj01-cr-reserve',
      p_endpoint: '/api/test',
      p_module: 'Test',
      p_action: 'Reserve',
      p_prompt_input: { foo: 'bar' } as any,
      p_prompt_hash: 'lj01-h-1',
      p_estimated_credits: 200,
    });

    expect(createRes![0].success).toBe(true);
    expect(createRes![0].credits_remaining).toBe(initialCredits - 200);

    const balance = await fetchBalance();
    expect(balance.reserved_credits).toBe(200);
    expect(balance.credits).toBe(initialCredits);
  });

  it('reserve_credits fails when insufficient credits', async () => {
    const { data } = await admin.rpc('reserve_credits', {
      p_user_id: testUserId,
      p_amount: initialCredits + 1_000_000,
      p_ref_table: 'sys_jobs_llm',
      p_ref_id: '00000000-0000-0000-0000-000000000000',
    });

    expect(data![0].success).toBe(false);
    expect(data![0].message).toContain('Insufficient');
  });

  it('reserve_credits fails when amount is non-positive', async () => {
    const { data } = await admin.rpc('reserve_credits', {
      p_user_id: testUserId,
      p_amount: 0,
      p_ref_table: 'sys_jobs_llm',
      p_ref_id: '00000000-0000-0000-0000-000000000000',
    });
    expect(data![0].success).toBe(false);
    expect(data![0].message).toContain('positive');
  });

  it('atomic create rolls back row when reservation fails', async () => {
    const { data } = await admin.rpc('create_llm_job_with_reservation', {
      p_user_id: testUserId,
      p_book_id: null as any,
      p_use_case: 'lj01-cr-rollback',
      p_endpoint: '/api/test',
      p_module: 'Test',
      p_action: 'Rollback',
      p_prompt_input: { foo: 'bar' } as any,
      p_prompt_hash: 'lj01-h-rb',
      p_estimated_credits: initialCredits + 1_000_000,
    });

    expect(data![0].success).toBe(false);
    expect(data![0].job_id).toBeNull();

    // No orphan row was left behind
    const { data: jobs } = await admin
      .from('sys_jobs_llm')
      .select('id')
      .eq('user_id', testUserId)
      .eq('use_case', 'lj01-cr-rollback');
    expect(jobs).toHaveLength(0);
  });

  it('commit_credits commits actual amount and refunds the difference', async () => {
    const job = await createLLMJob('lj01-cr-commit', 200, 'lj01-h-commit');
    expect(job.success).toBe(true);

    const { data } = await admin.rpc('commit_credits', {
      p_user_id: testUserId,
      p_ref_table: 'sys_jobs_llm',
      p_ref_id: job.job_id,
      p_actual_cost_dollars: 0.0010, // 100 credits actual → refund 100
      p_provider: 'google',
      p_model: 'gemini-3-flash',
      p_endpoint: '/api/test',
      p_input_tokens: 100,
      p_output_tokens: 50,
    });

    expect(data![0].success).toBe(true);
    expect(data![0].credits_committed).toBe(100);
    expect(data![0].credits_refunded).toBe(100);

    const balance = await fetchBalance();
    expect(balance.reserved_credits).toBe(0);
    expect(balance.credits).toBe(initialCredits - 100);

    const { data: jobRow } = await admin
      .from('sys_jobs_llm')
      .select('credits_actual, credits_reserved')
      .eq('id', job.job_id)
      .single();
    expect(jobRow!.credits_actual).toBe(100);
    expect(jobRow!.credits_reserved).toBe(0);
  });

  it('commit_credits caps committed at reserved (overcharge protection)', async () => {
    const job = await createLLMJob('lj01-cr-cap', 100, 'lj01-h-cap');

    const { data } = await admin.rpc('commit_credits', {
      p_user_id: testUserId,
      p_ref_table: 'sys_jobs_llm',
      p_ref_id: job.job_id,
      p_actual_cost_dollars: 0.005, // 500 credits → would overcharge
      p_provider: 'google',
      p_model: 'gemini-3-flash',
      p_endpoint: '/api/test',
      p_input_tokens: 0,
      p_output_tokens: 0,
    });

    expect(data![0].credits_committed).toBe(100); // capped at reserved
    expect(data![0].credits_refunded).toBe(0);
  });

  it('refund_credits returns full reservation', async () => {
    const job = await createLLMJob('lj01-cr-refund', 300, 'lj01-h-refund');

    const { data } = await admin.rpc('refund_credits', {
      p_user_id: testUserId,
      p_ref_table: 'sys_jobs_llm',
      p_ref_id: job.job_id,
      p_reason: 'LLM call failed',
    });

    expect(data![0].success).toBe(true);
    expect(data![0].credits_refunded).toBe(300);

    const balance = await fetchBalance();
    expect(balance.reserved_credits).toBe(0);
    expect(balance.credits).toBe(initialCredits); // never deducted

    const { data: jobRow } = await admin
      .from('sys_jobs_llm')
      .select('credits_reserved, error_message')
      .eq('id', job.job_id)
      .single();
    expect(jobRow!.credits_reserved).toBe(0);
    expect(jobRow!.error_message).toBe('LLM call failed');
  });

  it('refund_credits is idempotent — second call refunds 0', async () => {
    const job = await createLLMJob('lj01-cr-refund-idem', 100, 'lj01-h-idem');

    await admin.rpc('refund_credits', {
      p_user_id: testUserId,
      p_ref_table: 'sys_jobs_llm',
      p_ref_id: job.job_id,
      p_reason: 'first refund',
    });
    const { data } = await admin.rpc('refund_credits', {
      p_user_id: testUserId,
      p_ref_table: 'sys_jobs_llm',
      p_ref_id: job.job_id,
      p_reason: 'second refund (should be no-op)',
    });
    expect(data![0].success).toBe(true);
    expect(data![0].credits_refunded).toBe(0);
  });

  it('handles concurrent reservations atomically', async () => {
    // Set balance to a known small value so we can predict outcome
    await admin
      .from('bill_quota_balances')
      .update({ credits: 1000, reserved_credits: 0 })
      .eq('user_id', testUserId)
      .gte('period_end_date', new Date().toISOString().split('T')[0]);

    // Fire 10 parallel reservations of 150 each (total 1500, exceeds 1000)
    const calls = Array.from({ length: 10 }, (_, i) =>
      admin.rpc('create_llm_job_with_reservation', {
        p_user_id: testUserId,
        p_book_id: null as any,
        p_use_case: `lj01-cr-concurrent-${i}`,
        p_endpoint: '/api/test',
        p_module: 'Test',
        p_action: 'Concurrent',
        p_prompt_input: { i } as any,
        p_prompt_hash: `lj01-h-c-${i}`,
        p_estimated_credits: 150,
      })
    );

    const results = await Promise.all(calls);
    const successes = results.filter(r => r.data?.[0]?.success === true);
    // Exactly 6 should succeed (6 × 150 = 900 ≤ 1000)
    expect(successes).toHaveLength(6);

    const balance = await fetchBalance();
    expect(balance.reserved_credits).toBe(900);
  });

  it('recover_stuck_jobs marks running jobs as failed and refunds', async () => {
    const job = await createLLMJob('lj01-cr-stuck', 75, 'lj01-h-stuck');

    // Force the job into 'running' state with old started_at (stale)
    await admin
      .from('sys_jobs_llm')
      .update({
        status: 'running',
        started_at: new Date(Date.now() - 15 * 60_000).toISOString(),
      })
      .eq('id', job.job_id);

    const { data } = await admin.rpc('recover_stuck_jobs', {
      p_threshold: '10 minutes',
    });

    expect((data as any)![0].recovered_llm).toBeGreaterThanOrEqual(1);

    const { data: jobRow } = await admin
      .from('sys_jobs_llm')
      .select('status, credits_reserved, error_message')
      .eq('id', job.job_id)
      .single();
    expect(jobRow!.status).toBe('failed');
    expect(jobRow!.credits_reserved).toBe(0);
    expect(jobRow!.error_message).toContain('Stuck job');

    const balance = await fetchBalance();
    expect(balance.reserved_credits).toBe(0);
  });

  it('get_current_quota subtracts reserved_credits from credits_remaining', async () => {
    await createLLMJob('lj01-cr-quota', 250, 'lj01-h-quota');

    const { data } = await admin.rpc('get_current_quota', { p_user_id: testUserId });
    const quota = (data as any[])[0];
    expect(quota.credits_reserved).toBe(250);
    expect(quota.credits_remaining).toBe(initialCredits - 250);
  });
});
