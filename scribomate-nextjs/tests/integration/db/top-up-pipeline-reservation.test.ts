/**
 * Integration tests — `top_up_pipeline_reservation` RPC
 *
 * Defense-in-depth helper called by `PipelineJobOrchestrator.spawnChild` when
 * the parent pipeline's pre-reserved pool is too small to cover a child's
 * estimated worst-case (e.g. estimate-vs-actual drift bug).
 *
 * Same skip-strategy as `credit-reservation.test.ts`: opt-in via
 * `RUN_LOCAL_DB_TESTS=1` against a running local Docker-Supabase.
 *
 *     RUN_LOCAL_DB_TESTS=1 npm test -- tests/integration/db/top-up-pipeline-reservation.test.ts
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';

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
  testUser = createEphemeralTestUser('top-up', INITIAL_CREDITS);
  testUserId = testUser.id;
  initialCredits = INITIAL_CREDITS;
});

beforeEach(async () => {
  if (!liveDb) return;
  await admin
    .from('bill_quota_balances')
    .update({ credits: initialCredits, reserved_credits: 0 })
    .eq('user_id', testUserId)
    .gte('period_end_date', new Date().toISOString().split('T')[0]);

  await admin
    .from('sys_jobs_pipeline')
    .delete()
    .eq('user_id', testUserId)
    .like('kind', 'topup-test-%');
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

async function createTestPipeline(
  reservedCredits: number,
  status: 'pending' | 'running' | 'completed' | 'failed' = 'running',
): Promise<string> {
  // Reserve from balance
  await admin
    .from('bill_quota_balances')
    .update({ reserved_credits: reservedCredits })
    .eq('user_id', testUserId)
    .gte('period_end_date', new Date().toISOString().split('T')[0]);

  const { data, error } = await admin
    .from('sys_jobs_pipeline')
    .insert({
      user_id: testUserId,
      kind: 'topup-test-' + Math.random().toString(36).slice(2, 8),
      status,
      input_config: {},
      credits_reserved: reservedCredits,
    } as never)
    .select('id')
    .single();

  expect(error).toBeNull();
  return (data as { id: string }).id;
}

describe.skipIf(!process.env.RUN_LOCAL_DB_TESTS)('top_up_pipeline_reservation (live DB)', () => {
  it('rejects amount <= 0', async () => {
    const pid = await createTestPipeline(100);
    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: 0,
    });
    expect(data![0].success).toBe(false);
    expect(data![0].message).toContain('positive');
  });

  it('rejects amount < 0', async () => {
    const pid = await createTestPipeline(100);
    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: -50,
    });
    expect(data![0].success).toBe(false);
    expect(data![0].message).toContain('positive');
  });

  it('rejects unknown pipeline', async () => {
    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: '00000000-0000-0000-0000-000000000000',
      p_amount: 100,
    });
    expect(data![0].success).toBe(false);
    expect(data![0].message).toBe('Pipeline not found');
  });

  it('rejects when pipeline is in terminal state (completed)', async () => {
    const pid = await createTestPipeline(100, 'completed');
    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: 100,
    });
    expect(data![0].success).toBe(false);
    expect(data![0].message).toContain('terminal');
  });

  it('rejects when pipeline is in terminal state (failed)', async () => {
    const pid = await createTestPipeline(100, 'failed');
    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: 100,
    });
    expect(data![0].success).toBe(false);
    expect(data![0].message).toContain('terminal');
  });

  it('rejects when user lacks sufficient available credits', async () => {
    // Reserve almost everything → only 50 available, request 200
    const reserved = initialCredits - 50;
    const pid = await createTestPipeline(reserved);
    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: 200,
    });
    expect(data![0].success).toBe(false);
    expect(data![0].message).toContain('Insufficient');
    // Pipeline reservation unchanged
    expect(data![0].parent_credits_reserved).toBe(reserved);
  });

  it('successful top-up: parent reservation grows, user reserved grows, credits unchanged', async () => {
    const initialReserved = 1000;
    const topUpAmount = 500;
    const pid = await createTestPipeline(initialReserved);

    const before = await fetchBalance();
    expect(before.reserved_credits).toBe(initialReserved);

    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: topUpAmount,
    });

    expect(data![0].success).toBe(true);
    expect(data![0].parent_credits_reserved).toBe(initialReserved + topUpAmount);
    expect(data![0].user_credits_remaining).toBe(initialCredits - initialReserved - topUpAmount);

    // Verify side-effects: balance.reserved_credits grew, balance.credits stayed
    const after = await fetchBalance();
    expect(after.reserved_credits).toBe(initialReserved + topUpAmount);
    expect(after.credits).toBe(initialCredits);

    // Verify pipeline.credits_reserved grew
    const { data: pipe } = await admin
      .from('sys_jobs_pipeline')
      .select('credits_reserved')
      .eq('id', pid)
      .single();
    expect((pipe as { credits_reserved: number }).credits_reserved).toBe(initialReserved + topUpAmount);
  });

  it('multiple consecutive top-ups accumulate correctly', async () => {
    const pid = await createTestPipeline(1000);

    const t1 = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: 200,
    });
    expect(t1.data![0].success).toBe(true);
    expect(t1.data![0].parent_credits_reserved).toBe(1200);

    const t2 = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: testUserId,
      p_pipeline_id: pid,
      p_amount: 300,
    });
    expect(t2.data![0].success).toBe(true);
    expect(t2.data![0].parent_credits_reserved).toBe(1500);

    const final = await fetchBalance();
    expect(final.reserved_credits).toBe(1500);
  });

  it('rejects when caller user_id does not match pipeline owner', async () => {
    const pid = await createTestPipeline(1000);
    const { data } = await admin.rpc('top_up_pipeline_reservation', {
      p_user_id: '00000000-0000-0000-0000-000000000000',
      p_pipeline_id: pid,
      p_amount: 100,
    });
    expect(data![0].success).toBe(false);
    // Either "owner mismatch" (if the caller has no balance period) or
    // "no active quota period" — both are acceptable rejection paths.
    expect(['Pipeline owner mismatch', 'No active quota period for user']).toContain(
      data![0].message,
    );
  });
});
