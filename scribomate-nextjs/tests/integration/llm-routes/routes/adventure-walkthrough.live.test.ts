/**
 * Live-LLM Integration Test — Adventure Walkthrough (engine-determinism proof)
 *
 * Builds a real adventure via /build/initiate, then drives a deterministic
 * code-side solver through /sessions + /turn + /move HTTP routes until the
 * adventure ends with `outcome === 'won'`.
 *
 * Goal: prove the engine can solve its own adventure. Since the
 * BeatCompletionTrigger refactor, every beat carries a code-authoritative
 * predicate — the solver inspects it, picks an action (TAKE / USE / DARE /
 * move), and trusts `finalize()` to advance beats. The LLM is pure narration,
 * never the source of truth for state transitions.
 *
 * Cost: ~$0.10-0.15 per run ($0.015 build + 20-30 turn LLM calls × $0.002).
 * Wallclock: ~5-8 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     -t "WALKTHROUGH" \
 *     tests/integration/llm-routes/routes/adventure-walkthrough.live.test.ts
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createClient as realSupabaseCreate, type SupabaseClient } from '@supabase/supabase-js';

// ----------------------------------------------------------------------------
// vi.mock — overrides the global @/lib/supabase/server mock from
// setupLiveLLMSuite. We need REAL DB access (user_adventure_sessions, etc.)
// because /turn, /move, /sessions all call `createClient().from(...)`. The
// global mock only ships auth.getUser. We replace it with a real
// service-role client and patch in our mocked user.
// ----------------------------------------------------------------------------
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

// Supabase env vars — required by getModelConfigCached() which builds its
// own service-role client directly from process.env (not via our vi.mock).
// Without these, the pipeline fails with "fetch failed" before the LLM call.
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

// Shared between vi.mock and beforeAll — populated once the test user is picked.
const mockState: { userId: string | null; cached: SupabaseClient | null } = {
  userId: null,
  cached: null,
};

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => {
    if (mockState.cached) return mockState.cached;
    const client: SupabaseClient = realSupabaseCreate(LOCAL_URL, LOCAL_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // Override auth.getUser so route handlers see the test user.
    // Service-role client has its own auth surface, but we monkey-patch
    // getUser to return the mock identity.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client.auth as any).getUser = async () => {
      if (!mockState.userId) {
        return { data: { user: null }, error: { message: 'no user' } };
      }
      return {
        data: { user: { id: mockState.userId, email: 'walkthrough@local' } },
        error: null,
      };
    };
    mockState.cached = client;
    return client;
  }),
}));

import {
  checkLiveTestPreconditions,
  pickTestUser,
  resetBalance,
  fetchBalance,
  cleanupTestJobs,
  adminClient,
} from '../_shared/initiate-route-helper';
import { walkAdventureToWin } from '../_shared/walkthrough-solver';
import { waitForPipelineCompletion } from '@/../tests/helpers/jobWait';
import { validateSkeleton } from '@/lib/services/adventure/skeletonValidator';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import {
  createInitialSessionState,
  type AdventureSkeleton,
  type AdventureSessionRow,
} from '@/shared/types/adventure.types';

const LIVE_LAX_TARGETS: BuildTargets = {
  actionBudget: 0,
  beatCount: 0,
  minLocations: 1,
  minChainHotspots: 0,
  minUseCombos: 0,
  actionsPerBeat: 0,
};

// ============================================================================
// Suite setup (not setupLiveLLMSuite — that conflicts with our vi.mock)
// ============================================================================

const ctx: {
  testUserId: string;
  initialCredits: number;
  skipReason: string | null;
} = {
  testUserId: '',
  initialCredits: 0,
  skipReason: null,
};

const TARGET_BALANCE = 1_000_000;
const SUITE_LABEL = 'adventure-walkthrough';

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[${SUITE_LABEL}] SKIP: ${ctx.skipReason}`);
    return;
  }
  const user = await pickTestUser();
  ctx.testUserId = user.userId;
  ctx.initialCredits = user.initialCredits;
  mockState.userId = ctx.testUserId;
});

beforeEach(async () => {
  if (ctx.skipReason) return;
  await resetBalance(ctx.testUserId, TARGET_BALANCE);
});

afterAll(async () => {
  if (ctx.skipReason) return;
  await cleanupTestJobs(ctx.testUserId);
  await resetBalance(ctx.testUserId, ctx.initialCredits);
});

function shouldRun(label: string): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP ${label}: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Fixture — same shape as adventure.live.test.ts LITE
// ============================================================================

async function createAdventureFixture(): Promise<{ bookId: string; hookId: string }> {
  const supabase = adminClient();
  const hookId = `hook_walkthrough_${Date.now()}`;

  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: `Walkthrough Adventure ${Date.now()}`,
      book_data: {
        book: {
          bookType: 'childrens_book',
          bookLanguage: 'de',
          language: 'de',
          targetAgeGroup: '7-8',
          title: 'Wanda im Echo-Wald',
          genre: { name: 'Kinderabenteuer', description: 'Magisches Wald-Abenteuer' },
          mainCharacter: { name: 'Wanda', description: 'Mutiges Mädchen' },
        },
        adventures: {
          isPlayable: true,
          extractedAt: new Date().toISOString(),
          hooks: [
            {
              id: hookId,
              title: { de: 'Der Echo-Wald', en: 'The Echo Forest' },
              pitch: {
                de: 'Wanda muss das Geheimnis des flüsternden Waldes entschlüsseln.',
                en: 'Wanda must unravel the mystery of the whispering forest.',
              },
              summary: {
                de: 'Wanda betritt den Echo-Wald, in dem die Bäume die geheimsten Gedanken der Besucher als Echo zurückwerfen. Sie muss einen Weg durch das Dickicht finden und einen schattenhaften Wächter überwinden.',
                en: "Wanda enters the Echo Forest where trees echo the visitors' deepest thoughts. She must navigate the thicket and overcome a shadowy guardian.",
              },
              protagonistEntityId: 'wanda',
              mainCharacterEntityIds: ['wanda'],
              keyLocationHints: ['Waldrand', 'Lichtung', 'Höhle'],
              winConditionDraft: 'Wanda überwindet den Wächter und findet das Herz des Waldes.',
              failConditionHint: 'Wanda verirrt sich endgültig im Nebel.',
              centralConflict:
                'Der Wächter blockiert den Weg und kann nur durch Ehrlichkeit besiegt werden.',
              tone: 'mysterious',
              themes: ['Mut', 'Ehrlichkeit', 'Selbstvertrauen'],
              estimatedDifficulty: 2,
              estimatedBeatCount: 4,
              sourceSectionIds: [],
            },
          ],
        },
      },
    })
    .select('id')
    .single();
  if (bookErr || !book) throw new Error(`Book seed failed: ${bookErr?.message}`);
  const bookId = book.id as string;

  const { error: secErr } = await supabase.from('cnt_book_sections').insert([
    {
      book_id: bookId,
      name: 'Am Waldrand',
      section_order: 1,
      selected_draft: {
        content:
          'Wanda stand am Saum des Echo-Waldes. Die Blätter glänzten kupfern im Zwielicht und ein leises Wispern hing in der Luft. Sie spürte, dass dieser Wald anders war als alle anderen.',
      },
    },
    {
      book_id: bookId,
      name: 'Der Nebel der Zweifel',
      section_order: 2,
      selected_draft: {
        content:
          'Der Nebel wurde dichter, und Wanda hörte plötzlich ihre eigenen Zweifel als Echo zurück. "Du schaffst das nicht", flüsterte der Wald. Sie ballte die Fäuste und ging weiter.',
      },
    },
  ]);
  if (secErr) throw new Error(`Sections seed failed: ${secErr.message}`);

  return { bookId, hookId };
}

async function cleanupAdventureFixture(bookId: string): Promise<void> {
  const supabase = adminClient();
  const { data: advs } = await supabase
    .from('cnt_adventures')
    .select('id')
    .eq('book_id', bookId);
  const advIds = (advs ?? []).map((a) => a.id as string);
  if (advIds.length) {
    await supabase.from('user_adventure_sessions').delete().in('adventure_id', advIds);
  }
  await supabase.from('cnt_adventures').delete().eq('book_id', bookId);
  await supabase.from('sys_jobs_llm').delete().eq('book_id', bookId);
  await supabase.from('sys_jobs_pipeline').delete().eq('book_id', bookId);
  await supabase.from('cnt_book_entities').delete().eq('book_id', bookId);
  await supabase.from('cnt_book_sections').delete().eq('book_id', bookId);
  await supabase.from('cnt_books').delete().eq('id', bookId);
}

// ============================================================================
// Build adventure (re-uses the production /build/initiate route)
// ============================================================================

async function buildAdventure(
  bookId: string,
  hookId: string,
): Promise<{ adventureId: string; skeleton: AdventureSkeleton }> {
  const { POST } = await import('@/app/api/adventure/build/initiate/route');
  const res = await POST(
    new NextRequest('http://localhost/api/adventure/build/initiate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookId, hookId, lengthBias: 'short' }),
    }),
  );
  expect(res.status, 'initiate should return 200').toBe(200);
  const init = (await res.json()) as {
    success: boolean;
    jobId: string;
    estimatedCredits: number;
  };
  expect(init.success).toBe(true);

  const finalPipeline = await waitForPipelineCompletion(init.jobId, {
    timeoutMs: 360_000,
  });
  expect(
    finalPipeline.status,
    `pipeline error: ${finalPipeline.error_message ?? ''}`,
  ).toBe('completed');

  const supabase = adminClient();
  const { data: advRow } = await supabase
    .from('cnt_adventures')
    .select('id, skeleton, build_status, build_error')
    .eq('book_id', bookId)
    .eq('hook_id', hookId)
    .single();
  expect(advRow?.build_status, `build_error=${advRow?.build_error}`).toBe('ready');
  const skeleton = advRow!.skeleton as AdventureSkeleton;

  // Sanity: validator agrees the skeleton is solvable.
  const verdict = validateSkeleton(skeleton, LIVE_LAX_TARGETS);
  expect(
    verdict.solvable,
    `validator rejects skeleton: ${verdict.rationale}`,
  ).toBe(true);

  return { adventureId: advRow!.id as string, skeleton };
}

// ============================================================================
// Session create (re-uses /api/adventure/sessions POST)
// ============================================================================

async function createSession(adventureId: string): Promise<AdventureSessionRow> {
  const { POST } = await import('@/app/api/adventure/sessions/route');
  const res = await POST(
    new NextRequest('http://localhost/api/adventure/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ adventureId }),
    }),
  );
  expect(res.status, 'session creation should return 200').toBe(200);
  const body = (await res.json()) as {
    success: boolean;
    session: AdventureSessionRow;
  };
  expect(body.success).toBe(true);
  return body.session;
}

// ============================================================================
// Test
// ============================================================================

describe('adventure walkthrough (live, engine-determinism) — WALKTHROUGH', () => {
  it('engine solves its own adventure end-to-end → outcome=won', async () => {
    if (!shouldRun('adventure-walkthrough')) return;

    const { bookId, hookId } = await createAdventureFixture();

    try {
      // 1. Build
      const { adventureId, skeleton } = await buildAdventure(bookId, hookId);
      console.log(
        `[walkthrough] built adventure ${adventureId}: ` +
          `beats=${skeleton.beats.length} ` +
          `locations=${skeleton.locations.length} ` +
          `npcs=${skeleton.npcs.length} ` +
          `items=${skeleton.items.length} ` +
          `triggers=[${skeleton.beats.map((b) => `${b.id}:${b.completion.kind}`).join(',')}]`,
      );

      // 2. Session
      const session = await createSession(adventureId);
      const initialState = session.state ?? createInitialSessionState(skeleton);

      // 3. Walkthrough
      const log: string[] = [];
      const report = await walkAdventureToWin({
        sessionId: session.id,
        skeleton,
        initialState,
        log: (msg) => log.push(msg),
        maxActions: 120,
        maxStuckActionsPerBeat: 30,
      });

      // 4. Diagnose on failure BEFORE asserting (so we see the trace)
      if (report.outcome !== 'won') {
        console.log(`[walkthrough] OUTCOME=${report.outcome}`);
        if (report.stuckReason) console.log(`[walkthrough] stuck: ${report.stuckReason}`);
        if (report.error) console.log(`[walkthrough] error: ${report.error}`);
        console.log(
          `[walkthrough] final state: beat=${report.finalState.currentBeatId} ` +
            `loc=${report.finalState.currentLocationId} ` +
            `inv=[${report.finalState.inventory.join(',')}] ` +
            `knowledge=[${report.finalState.knowledgeGained.map((k) => k.id).join(',')}] ` +
            `visited=[${report.finalState.visitedLocations.join(',')}]`,
        );
        console.log(`[walkthrough] step trace:\n${log.join('\n')}`);
        console.log(
          `[walkthrough] skeleton beats:\n${skeleton.beats
            .map(
              (b) =>
                `  ${b.id}. ${b.type} — completion=${JSON.stringify(b.completion)} ` +
                `requiredItems=${JSON.stringify(b.requiredItems ?? [])}`,
            )
            .join('\n')}`,
        );
      }

      // 5. Assert
      expect(
        report.outcome,
        `walkthrough did not win: ${report.stuckReason ?? report.error ?? '?'}`,
      ).toBe('won');

      // 6. Final balance sanity
      const balance = await fetchBalance(ctx.testUserId);
      expect(balance.reserved_credits, 'reserved_credits leaked').toBe(0);

      console.log(
        `[walkthrough] WIN in ${report.totalActions} actions (${log.length} log lines)`,
      );
    } finally {
      await cleanupAdventureFixture(bookId);
    }
  }, 900_000);
});
