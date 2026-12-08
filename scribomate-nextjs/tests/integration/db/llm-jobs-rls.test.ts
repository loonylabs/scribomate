/**
 * R42 / lj01 — RLS Tests for sys_jobs_llm and sys_jobs_pipeline
 *
 * Verifies that:
 *   - Authenticated users can SELECT their own jobs
 *   - Authenticated users CANNOT SELECT other users' jobs
 *   - Service-role bypasses RLS
 *
 * Skipped unless RUN_LOCAL_DB_TESTS is set. With the local Docker-Supabase up:
 *
 *     RUN_LOCAL_DB_TESTS=1 npm test -- tests/integration/db/llm-jobs-rls.test.ts
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHmac } from 'node:crypto';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

let admin: SupabaseClient;
let liveDb = false;
let ownerA: EphemeralTestUser | undefined;
let ownerB: EphemeralTestUser | undefined;
let userA: string;
let userB: string;
let jobIdOfA: string;
let pipelineIdOfA: string;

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
  // Creating the users needs Docker — only behind the flag that runs these tests.
  if (!process.env.RUN_LOCAL_DB_TESTS) return;
  liveDb = await probeDb();
  if (!liveDb) return;

  admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
    auth: { persistSession: false },
  });

  // Two users of this file's own. The suite used to pick two existing users
  // with a running quota period — and failed every test once the local
  // periods ran out in May, leaving only one (measured 2026-10-15).
  ownerA = createEphemeralTestUser('rls-a', 0);
  ownerB = createEphemeralTestUser('rls-b', 0);
  userA = ownerA.id;
  userB = ownerB.id;

  // Create one LLM job and one pipeline job owned by user A
  const { data: llmRow } = await admin
    .from('sys_jobs_llm')
    .insert({
      user_id: userA,
      use_case: 'lj01-rls-test',
      prompt_input: { rls: true } as any,
      status: 'pending',
    })
    .select('id')
    .single();
  jobIdOfA = llmRow!.id;

  const { data: pipelineRow } = await admin
    .from('sys_jobs_pipeline')
    .insert({
      user_id: userA,
      kind: 'lj01-rls-test',
      input_config: { rls: true } as any,
      status: 'pending',
    })
    .select('id')
    .single();
  pipelineIdOfA = pipelineRow!.id;
});

afterAll(() => {
  // cleanup() also removes the jobs created for user A.
  ownerA?.cleanup();
  ownerB?.cleanup();
});

/**
 * Build an authenticated client by stamping JWT claims directly with the
 * local Supabase demo JWT secret (well-known constant). We sign HS256
 * manually via node:crypto to avoid jose-in-jsdom edge cases.
 */
function signLocalJwt(userId: string): string {
  // Local Supabase demo JWT_SECRET — public constant, same one signs anon/service keys
  const JWT_SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: userId,
    role: 'authenticated',
    aud: 'authenticated',
    iat: now,
    exp: now + 3600,
  };
  const enc = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString('base64url');
  const message = `${enc(header)}.${enc(payload)}`;
  const sig = createHmac('sha256', JWT_SECRET).update(message).digest('base64url');
  return `${message}.${sig}`;
}

function clientForUser(userId: string): SupabaseClient {
  const token = signLocalJwt(userId);
  return createClient(LOCAL_URL, LOCAL_ANON_KEY, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

describe.skipIf(!process.env.RUN_LOCAL_DB_TESTS)('sys_jobs_llm RLS', () => {
  it.skipIf(!process.env.RUN_LOCAL_DB_TESTS)('liveDb setup ok', () => {
    expect(liveDb).toBe(true);
    expect(jobIdOfA).toBeDefined();
    expect(pipelineIdOfA).toBeDefined();
  });

  it('user can read own job', async () => {
    const client = clientForUser(userA);
    const { data, error } = await client
      .from('sys_jobs_llm')
      .select('id, use_case')
      .eq('id', jobIdOfA);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data![0].id).toBe(jobIdOfA);
  });

  it('user cannot read other users job', async () => {
    const client = clientForUser(userB);
    const { data, error } = await client
      .from('sys_jobs_llm')
      .select('id')
      .eq('id', jobIdOfA);
    expect(error).toBeNull();
    expect(data).toHaveLength(0); // RLS hides the row
  });

  it('service role bypasses RLS', async () => {
    const { data } = await admin
      .from('sys_jobs_llm')
      .select('id')
      .eq('id', jobIdOfA);
    expect(data).toHaveLength(1);
  });
});

describe.skipIf(!process.env.RUN_LOCAL_DB_TESTS)('sys_jobs_pipeline RLS', () => {
  it('user can read own pipeline', async () => {
    const client = clientForUser(userA);
    const { data, error } = await client
      .from('sys_jobs_pipeline')
      .select('id')
      .eq('id', pipelineIdOfA);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it('user cannot read other users pipeline', async () => {
    const client = clientForUser(userB);
    const { data } = await client
      .from('sys_jobs_pipeline')
      .select('id')
      .eq('id', pipelineIdOfA);
    expect(data).toHaveLength(0);
  });
});
