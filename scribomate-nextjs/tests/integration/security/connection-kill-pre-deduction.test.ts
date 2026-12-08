/**
 * R42 / lj04 — Security: Connection-Kill Pre-Deduction Test
 *
 * Validates the core security claim of the LLMJobOrchestrator architecture:
 *
 *   When a user "kills the connection" (closes browser, network drop)
 *   between an initiate-call and the worker completion, the user is
 *   either properly charged for the LLM call that did happen, or the
 *   reservation is refunded — but never:
 *     - User has 0 credits deducted AND a real Provider call happened
 *
 * This test does NOT make real LLM calls. The orchestrator is constructed
 * with a mock `executeLLMCall` that simulates a slow LLM (200ms delay) so
 * we can:
 *   1. Initiate the job → assert reserved_credits > 0
 *   2. Pretend the user disconnects (do not touch the response further)
 *   3. Wait for the worker → assert balance is consistent
 *
 * Skip strategy: requires a local Supabase. Use RUN_LOCAL_DB_TESTS=1.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { z } from 'zod';
import { NextRequest } from 'next/server';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

// Mock cookie-bound user client BEFORE module import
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

// Stable model pricing for predictable reservation amounts. getDefaultModelForTier
// is how the estimate resolves the model since the tier refactor (2026-05-09) —
// see the same mock in tests/integration/db/llm-orchestrator.test.ts.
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
import {
  createEphemeralTestUser,
  fetchBalance,
  localSupabaseReachable,
  topupCredits,
  type EphemeralTestUser,
} from '../../helpers/testUserFactory';
import { waitForLLMJobCompletion } from '../../helpers/jobWait';

vi.setConfig({ testTimeout: 20_000 });

const requestSchema = z.object({
  prompt: z.string(),
});

let liveDb = false;
let testUser: EphemeralTestUser | undefined;
let testUserId: string;

beforeAll(async () => {
  // Creating the user needs Docker — only behind the flag that runs these tests.
  if (!process.env.RUN_LOCAL_DB_TESTS) return;
  liveDb = await localSupabaseReachable();
  if (!liveDb) return;
  // A user of this file's own — never the developer's account, never shared
  // with another file running in parallel.
  testUser = createEphemeralTestUser('connection-kill', 50_000);
  testUserId = testUser.id;
});

beforeEach(async () => {
  if (!liveDb) return;
  // Reset balance to a known mid-range value — high enough for normal tests,
  // tests that need "low credits" call topupCredits explicitly.
  await topupCredits(testUserId, 50_000);
  mockAuthUser = { id: testUserId };
});

afterAll(() => {
  testUser?.cleanup();
});

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe.skipIf(!process.env.RUN_LOCAL_DB_TESTS)(
  'Security: connection-kill pre-deduction (live DB)',
  () => {
    it('reservation is locked BEFORE the LLM call — kill mid-flow leaves balance consistent', async () => {
      // Build an orchestrator with a slow mock LLM call so we can observe
      // intermediate state.
      const orchestrator = new LLMJobOrchestrator<{ prompt: string }, { genres: unknown[] }>({
        useCase: 'generate-genre',
        module: 'Book Creator',
        action: 'Genre Create',
        endpoint: '/api/test/initiate',
        requestSchema,
        executeLLMCall: async () => {
          // Slow LLM — gives us time to observe reservation lock
          await new Promise((r) => setTimeout(r, 200));
          return {
            data: { genres: [{ name: 'Mock Genre', description: 'd' }] },
            model: 'gemini-3-flash-preview',
            provider: 'google',
            inputTokens: 100,
            outputTokens: 50,
            costDollars: 0.0001,
          };
        },
        domainPersistence: async (result) => result.data,
      });

      const initialBalance = await fetchBalance(testUserId);

      // Step 1: User hits /initiate
      const response = await orchestrator.handle(buildRequest({ prompt: 'Fantasy with dragons' }));
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.jobId).toBeDefined();
      const estimatedCredits = json.estimatedCredits as number;

      // Step 2: VERIFY RESERVATION IS ALREADY LOCKED.
      // This is the security guarantee — even if the user disconnects RIGHT
      // NOW (drops the response, refreshes the browser, ...), the credits
      // are already on hold for them. Worker keeps running in background.
      const balanceAfterInit = await fetchBalance(testUserId);
      expect(balanceAfterInit.reserved_credits).toBeGreaterThanOrEqual(estimatedCredits);

      // Step 3: Simulate "user disconnects" — we do nothing further with the
      // response object. The worker still completes asynchronously.
      const finalJob = await waitForLLMJobCompletion(json.jobId, { timeoutMs: 5_000 });

      const finalBalance = await fetchBalance(testUserId);

      if (finalJob.status === 'completed') {
        // Worker succeeded — user paid for what they got. The reservation has
        // been released and replaced by an actual deduction.
        expect(finalBalance.reserved_credits).toBe(0);
        expect(finalBalance.credits).toBeLessThan(initialBalance.credits);
        // Cap-check: not deducted more than the original reservation
        expect(finalBalance.credits).toBeGreaterThanOrEqual(initialBalance.credits - estimatedCredits);
      } else {
        // Worker failed — full refund
        expect(finalJob.status).toBe('failed');
        expect(finalBalance.reserved_credits).toBe(0);
        expect(finalBalance.credits).toBe(initialBalance.credits);
      }

      // CRITICAL INVARIANT: under no circumstance does the user end up with
      // BOTH (a) zero deduction AND (b) a successful provider call.
      const userPaidNothing = finalBalance.credits === initialBalance.credits && finalBalance.reserved_credits === 0;
      const providerWasInvoked = finalJob.status === 'completed';
      expect(userPaidNothing && providerWasInvoked).toBe(false);
    });

    it('insufficient credits → 402, no reservation, no job row', async () => {
      // Drop balance below worst-case reservation
      await topupCredits(testUserId, 1);

      const orchestrator = new LLMJobOrchestrator<{ prompt: string }, { genres: unknown[] }>({
        useCase: 'generate-genre',
        module: 'Book Creator',
        action: 'Genre Create',
        endpoint: '/api/test/initiate',
        requestSchema,
        executeLLMCall: async () => {
          throw new Error('Should never be called when insufficient credits');
        },
        domainPersistence: async (result) => result.data,
      });

      const response = await orchestrator.handle(buildRequest({ prompt: 'too expensive' }));
      expect(response.status).toBe(402);

      const balance = await fetchBalance(testUserId);
      expect(balance.reserved_credits).toBe(0); // never reserved
      expect(balance.credits).toBe(1); // unchanged

      // Note: existing-user-mode means there might be old job rows from prior
      // suites — only assert no NEW row was created for this exact use_case
      // by checking nothing has 'pending' or 'running' status.
      const { createClient } = await import('@supabase/supabase-js');
      const c = createClient(
        'http://127.0.0.1:54321',
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU',
        { auth: { persistSession: false } }
      );
      const { data: pendingJobs } = await c
        .from('sys_jobs_llm')
        .select('id')
        .eq('user_id', testUserId)
        .eq('use_case', 'generate-genre')
        .in('status', ['pending', 'running']);
      expect(pendingJobs ?? []).toHaveLength(0);
    });
  }
);
