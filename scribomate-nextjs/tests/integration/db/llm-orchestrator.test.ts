/**
 * R42 / lj02 — LLMJobOrchestrator Integration Tests
 *
 * Full lifecycle tests: orchestrator.handle() → worker → commit/refund → DB state.
 *
 * Skipped unless RUN_LOCAL_DB_TESTS is set — without it every test skips and
 * the run still looks green. With the local Docker-Supabase up:
 *
 *     RUN_LOCAL_DB_TESTS=1 npm test -- tests/integration/db/llm-orchestrator.test.ts
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { z } from 'zod';
import { NextRequest } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// --- Reset the test-runner's mock env-vars to point at local Supabase ---
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_ANON_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

// --- Mock the cookie-bound user client (used by the orchestrator's auth check) ---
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

// --- Mock the model-config cache so calculateWorstCaseCredits is deterministic ---
// getDefaultModelForTier: the estimate resolves the use case's model through
// resolveModelForUseCase since the tier refactor (2026-05-09). Without it the
// orchestrator answered 500 and this suite was red for five months unnoticed,
// because RUN_LOCAL_DB_TESTS keeps it out of every default run.
vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(async () => ({
    getDefaultModelForTier: async () => 'gemini-3-flash-preview',
    getModelCost: async () => ({
      costPerMillionInputTokens: 0.075,
      costPerMillionOutputTokens: 0.30,
    }),
  })),
}));

import { LLMJobOrchestrator } from '@/lib/services/jobs/LLMJobOrchestrator';
import type { LLMCallResult } from '@/lib/services/jobs/types';
import { createEphemeralTestUser, type EphemeralTestUser } from '../../helpers/testUserFactory';

vi.setConfig({ testTimeout: 20000 });

const INITIAL_CREDITS = 1_000_000;

let admin: SupabaseClient;
let liveDb = false;
let testUser: EphemeralTestUser | undefined;
let testUserId: string;
let initialCredits = 0;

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
  testUser = createEphemeralTestUser('llm-orchestrator', INITIAL_CREDITS);
  testUserId = testUser.id;
  initialCredits = INITIAL_CREDITS;
});

beforeEach(async () => {
  if (!liveDb) return;
  mockAuthUser = { id: testUserId, email: 'test@scribomate.test' };

  // Reset balance + clear test rows
  await admin
    .from('bill_quota_balances')
    .update({ credits: initialCredits, reserved_credits: 0 })
    .eq('user_id', testUserId)
    .gte('period_end_date', new Date().toISOString().split('T')[0]);

  await admin.from('sys_jobs_llm').delete().eq('user_id', testUserId).eq('use_case', 'generate-genre');
});

afterAll(() => {
  testUser?.cleanup();
});

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

const requestSchema = z.object({
  prompt: z.string(),
  bookId: z.string().nullable().optional(),
  model: z.string().optional(),
});

type Input = z.infer<typeof requestSchema>;

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeOrchestrator(overrides: {
  executeLLMCall?: (input: Input) => Promise<LLMCallResult<{ text: string }>>;
  domainPersistence?: (
    result: LLMCallResult<{ text: string }>,
    input: Input
  ) => Promise<{ text: string }>;
} = {}) {
  return new LLMJobOrchestrator<Input, { text: string }>({
    useCase: 'generate-genre',
    module: 'Book Creator',
    action: 'Genre Create',
    endpoint: '/api/test/initiate',
    requestSchema,
    executeLLMCall:
      overrides.executeLLMCall ??
      (async () => ({
        data: { text: 'Generated genre text' },
        model: 'gemini-3-flash-preview',
        provider: 'google',
        inputTokens: 100,
        outputTokens: 50,
        costDollars: 0.0001,
      })),
    domainPersistence:
      overrides.domainPersistence ?? (async (result) => result.data),
  });
}

async function waitForJobStatus(
  jobId: string,
  expected: 'completed' | 'failed',
  timeoutMs = 5000
): Promise<{ status: string; credits_actual: number | null; error_message: string | null; result_data: unknown }> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { data } = await admin
      .from('sys_jobs_llm')
      .select('status, credits_actual, error_message, result_data')
      .eq('id', jobId)
      .single();
    if (data && (data.status === expected || data.status === 'completed' || data.status === 'failed')) {
      return data as { status: string; credits_actual: number | null; error_message: string | null; result_data: unknown };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Job ${jobId} did not reach ${expected} within ${timeoutMs}ms`);
}

async function fetchBalance() {
  const { data } = await admin
    .from('bill_quota_balances')
    .select('credits, reserved_credits')
    .eq('user_id', testUserId)
    .gte('period_end_date', new Date().toISOString().split('T')[0])
    .single();
  return data!;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.skipIf(!process.env.RUN_LOCAL_DB_TESTS)('LLMJobOrchestrator (live DB)', () => {
  it('full lifecycle: handle → worker → commit → completed', async () => {
    const orchestrator = makeOrchestrator();
    const response = await orchestrator.handle(buildRequest({ prompt: 'Fantasy' }));
    expect(response.status).toBe(200);

    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBeDefined();
    expect(json.status).toBe('pending');
    expect(json.estimatedCredits).toBeGreaterThan(0);

    const finalJob = await waitForJobStatus(json.jobId, 'completed');
    expect(finalJob.status).toBe('completed');
    expect(finalJob.credits_actual).toBeGreaterThan(0);
    expect(finalJob.result_data).toEqual({ text: 'Generated genre text' });

    const balance = await fetchBalance();
    expect(balance.reserved_credits).toBe(0);
    // credits decreased by the actual amount
    expect(balance.credits).toBeLessThan(initialCredits);
    expect(balance.credits).toBeGreaterThanOrEqual(initialCredits - json.estimatedCredits);
  });

  it('LLM call failure → worker marks failed, refunds reservation', async () => {
    const orchestrator = makeOrchestrator({
      executeLLMCall: async () => {
        throw new Error('Simulated LLM crash');
      },
    });

    const response = await orchestrator.handle(buildRequest({ prompt: 'Fantasy crash' }));
    const json = await response.json();
    expect(json.jobId).toBeDefined();

    const finalJob = await waitForJobStatus(json.jobId, 'failed');
    expect(finalJob.status).toBe('failed');
    expect(finalJob.error_message).toContain('Simulated LLM crash');

    const balance = await fetchBalance();
    expect(balance.reserved_credits).toBe(0); // refunded
    expect(balance.credits).toBe(initialCredits); // never deducted
  });

  it('domain persistence failure → marked failed, no charge', async () => {
    const orchestrator = makeOrchestrator({
      domainPersistence: async () => {
        throw new Error('Disk full');
      },
    });

    const response = await orchestrator.handle(buildRequest({ prompt: 'Fantasy persist-fail' }));
    const json = await response.json();
    const finalJob = await waitForJobStatus(json.jobId, 'failed');
    expect(finalJob.error_message).toContain('Domain persistence failed');

    const balance = await fetchBalance();
    expect(balance.credits).toBe(initialCredits); // not charged — platform absorbs cost
  });

  it('insufficient credits → 402 + no job row', async () => {
    // Set balance below estimated reservation
    await admin
      .from('bill_quota_balances')
      .update({ credits: 1, reserved_credits: 0 })
      .eq('user_id', testUserId)
      .gte('period_end_date', new Date().toISOString().split('T')[0]);

    const orchestrator = makeOrchestrator();
    const response = await orchestrator.handle(buildRequest({ prompt: 'Too expensive' }));
    expect(response.status).toBe(402);

    const { data: jobs } = await admin
      .from('sys_jobs_llm')
      .select('id')
      .eq('user_id', testUserId)
      .eq('use_case', 'generate-genre');
    expect(jobs).toHaveLength(0);
  });

  it('idempotency: sequential identical click → returns same jobId (alreadyRunning=true)', async () => {
    // Realistic scenario: user double-clicks, second click arrives ~10-50ms after first.
    // The first request creates the job (pending → running); the second hits idempotency.
    // (Truly-parallel calls are best-effort — covered separately by the unique-idempotency
    // index; full race-protection lands in a future story if needed.)
    //
    // Use a slow-running first call so the second one arrives while job is still running.
    let releaseFirst!: () => void;
    const firstStarted = new Promise<void>((resolve) => (releaseFirst = resolve));

    const orchestrator = makeOrchestrator({
      executeLLMCall: async () => {
        // Block here until the second request has had a chance to fire
        await new Promise((r) => setTimeout(r, 200));
        return {
          data: { text: 'first call result' },
          model: 'gemini-3-flash-preview',
          provider: 'google',
          inputTokens: 100,
          outputTokens: 50,
          costDollars: 0.0001,
        };
      },
    });

    const r1Promise = orchestrator.handle(buildRequest({ prompt: 'Idempotent click' }));
    // Tick: give the orchestrator a moment to insert the row
    await new Promise((r) => setTimeout(r, 50));
    releaseFirst();
    const r2 = await orchestrator.handle(buildRequest({ prompt: 'Idempotent click' }));
    const r1 = await r1Promise;

    const j1 = await r1.json();
    const j2 = await r2.json();

    expect(j1.jobId).toBeDefined();
    expect(j2.jobId).toBeDefined();
    expect(j2.jobId).toBe(j1.jobId);
    expect(j2.alreadyRunning).toBe(true);

    await waitForJobStatus(j1.jobId, 'completed');

    const { data: jobs } = await admin
      .from('sys_jobs_llm')
      .select('id')
      .eq('user_id', testUserId)
      .eq('use_case', 'generate-genre');
    expect(jobs).toHaveLength(1);
  });

  it('unauthenticated request → 401 + no job', async () => {
    mockAuthUser = null;
    const orchestrator = makeOrchestrator();

    const response = await orchestrator.handle(buildRequest({ prompt: 'No auth' }));
    expect(response.status).toBe(401);

    const { data: jobs } = await admin
      .from('sys_jobs_llm')
      .select('id')
      .eq('user_id', testUserId)
      .eq('use_case', 'generate-genre');
    expect(jobs).toHaveLength(0);
  });

  it('invalid request body → 400 + no job', async () => {
    const orchestrator = makeOrchestrator();

    const response = await orchestrator.handle(
      buildRequest({ /* missing required `prompt` */ wrongField: 'x' })
    );
    expect(response.status).toBe(400);

    const { data: jobs } = await admin
      .from('sys_jobs_llm')
      .select('id')
      .eq('user_id', testUserId)
      .eq('use_case', 'generate-genre');
    expect(jobs).toHaveLength(0);
  });
});
