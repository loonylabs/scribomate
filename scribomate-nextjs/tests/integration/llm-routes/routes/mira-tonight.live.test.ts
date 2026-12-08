/**
 * Live-LLM Integration Test — Mira Cards Tonight /initiate
 *
 * Covers `/api/mira-cards/tonight/initiate`:
 *
 *   1. Happy path (no bookId): route creates a new cnt_books row via
 *      createMiraBook, proxies to whiteboardAgentPipelineOrchestrator under
 *      the spark-lite profile, persists creationMode='mira' + miraSeed,
 *      updates user_profiles.last_kid_{name,age}. Verifies the full
 *      pipeline runs end-to-end (brainstorm rounds + concept + sections)
 *      and that every child sys_jobs_llm row inherits book_id from the
 *      pipeline parent (regression guard: child jobs once lost book_id).
 *
 *   2. Pre-LLM gates (zero cost):
 *      - 404 for unknown pitchId
 *      - 400 for mode mismatch ({ mode: 'builder', tonight: {...} } etc.)
 *      - 400 for malformed seed (Zod failure)
 *
 * Cost per run: ~$0.05 (8 brainstorm rounds on flash-lite + 1 concept + 3
 * sections on flash-preview, since spark-lite pins concept/section to
 * flash-preview and we cannot override that from the Mira route body).
 *
 * Runtime: ~3-6 min for the happy path (10 min hard timeout).
 *
 * NEVER runs in CI — gated by INTEGRATION_TEST_LLM=true + Vertex creds.
 */

import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';

import { adminClient, fetchBalance } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';
import { waitForPipelineCompletion } from '@/../tests/helpers/jobWait';

setupLiveLLMSuite('mira-tonight');

interface PipelineRow {
  id: string;
  status: string;
  credits_reserved: number;
  credits_actual: number | null;
  current_phase: string | null;
  error_message: string | null;
}

interface ChildRow {
  id: string;
  use_case: string;
  status: string;
  credits_actual: number | null;
  error_message: string | null;
  book_id: string | null;
}

async function loadPipelineWithChildren(pipelineId: string) {
  const supabase = adminClient();
  const { data: pipeline } = await supabase
    .from('sys_jobs_pipeline')
    .select('id, status, credits_reserved, credits_actual, current_phase, error_message')
    .eq('id', pipelineId)
    .single();
  const { data: children } = await supabase
    .from('sys_jobs_llm')
    .select('id, use_case, status, credits_actual, error_message, book_id')
    .eq('pipeline_id', pipelineId);
  return {
    pipeline: pipeline as PipelineRow,
    children: (children ?? []) as ChildRow[],
  };
}

describe('mira-cards/tonight /initiate (live)', () => {
  // -------------------------------------------------------------------------
  // Pre-LLM gates — these short-circuit before any LLM call (zero cost).
  // We exercise them in the same suite so a regression on the validation
  // layer gets caught at the cheapest possible level.
  // -------------------------------------------------------------------------

  it('rejects unknown pitchId with 404 (no LLM call)', async () => {
    if (!shouldRun('mira-tonight/unknown-pitch')) return;
    const mod = await import('@/app/api/mira-cards/tonight/initiate/route');
    const res = await mod.POST(
      new NextRequest('http://localhost/api/mira-cards/tonight/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'tonight',
          childName: 'Mira',
          childAge: 3,
          bookLanguage: 'de',
          tonight: { pitchId: 'does-not-exist-pitch-id-zzz' },
        }),
      }),
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('Unknown pitchId');
  });

  it('rejects mode-payload mismatch with 400 (no LLM call)', async () => {
    // mode='tonight' but only a `builder` payload present — route must reject.
    if (!shouldRun('mira-tonight/mode-mismatch')) return;
    const mod = await import('@/app/api/mira-cards/tonight/initiate/route');
    const res = await mod.POST(
      new NextRequest('http://localhost/api/mira-cards/tonight/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'tonight',
          childName: 'Mira',
          childAge: 3,
          bookLanguage: 'de',
          builder: {
            heroId: 'hero-dragon',
            settingId: 'setting-echo-wood',
            conflictId: 'conflict-lost-laugh',
          },
        }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rejects malformed seed (Zod failure) with 400', async () => {
    if (!shouldRun('mira-tonight/malformed')) return;
    const mod = await import('@/app/api/mira-cards/tonight/initiate/route');
    const res = await mod.POST(
      new NextRequest('http://localhost/api/mira-cards/tonight/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          // childAge missing, mode missing
          childName: 'Mira',
          bookLanguage: 'de',
        }),
      }),
    );
    expect(res.status).toBe(400);
  });

  // -------------------------------------------------------------------------
  // Happy path — real pipeline run
  // -------------------------------------------------------------------------

  it('full pipeline end-to-end: new book + miraSeed persist + creationMode=mira', async () => {
    if (!shouldRun('mira-tonight/happy-path')) return;

    const supabase = adminClient();
    const balanceBefore = await fetchBalance(ctx.testUserId);

    // Snapshot the user's last-kid-info so we can restore it post-test
    // (the route updates it best-effort — we don't want the suite to leak
    // state into the dev user's profile).
    const { data: profileBefore } = await supabase
      .from('user_profiles')
      .select('last_kid_name, last_kid_age')
      .eq('id', ctx.testUserId)
      .single();
    const kidNameBefore = (profileBefore?.last_kid_name as string | null) ?? null;
    const kidAgeBefore = (profileBefore?.last_kid_age as number | null) ?? null;

    // Snapshot existing book ids — the route creates a new cnt_books row
    // (no bookId in body) and we need to identify + clean it up afterwards.
    const { data: booksBefore } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('user_id', ctx.testUserId);
    const beforeIds = new Set((booksBefore ?? []).map((b) => b.id as string));

    let bookId: string | null = null;
    let pipelineId: string | null = null;

    try {
      // childAge=3 → targetAgeGroup '2-3' → sectionCount=3 (lowest possible)
      // Pitch 'mortimer-library-name' has ageRange { min: 3, max: 6 } so the
      // age fits. We don't assert the pitch image exists (V1.1 still has 9
      // missing pitch images — the route doesn't gate on them).
      const mod = await import('@/app/api/mira-cards/tonight/initiate/route');
      const res = await mod.POST(
        new NextRequest('http://localhost/api/mira-cards/tonight/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mode: 'tonight',
            childName: 'IntegrationTestKid',
            childAge: 3,
            bookLanguage: 'de',
            tonight: { pitchId: 'mortimer-library-name' },
          }),
        }),
      );
      expect(res.status, `initiate status (body: ${await res.clone().text()})`).toBe(200);
      const init = (await res.json()) as { jobId: string; estimatedCredits: number };
      pipelineId = init.jobId;
      const reserved = init.estimatedCredits;
      expect(reserved).toBeGreaterThan(0);

      // Identify the newly created book — the route created it before
      // proxying to the pipeline, so it exists by now.
      const { data: booksAfterInit } = await supabase
        .from('cnt_books')
        .select('id')
        .eq('user_id', ctx.testUserId);
      const newIds = (booksAfterInit ?? [])
        .map((b) => b.id as string)
        .filter((id) => !beforeIds.has(id));
      expect(
        newIds,
        'tonight/initiate without bookId should create exactly one new cnt_books row',
      ).toHaveLength(1);
      bookId = newIds[0];

      // 8 brainstorm rounds (spark-lite default) + 1 concept + 3 sections
      // → ~3-5 min on flash-lite + flash-preview. Bump to 10 min for safety.
      const finalPipeline = await waitForPipelineCompletion(pipelineId, { timeoutMs: 600_000 });

      // On failure dump the children to make diagnosis cheap.
      if (finalPipeline.status !== 'completed') {
        const debug = await loadPipelineWithChildren(pipelineId);
        console.log(
          `[mira-tonight] FAILED — pipelineId=${pipelineId} reserved=${reserved} ` +
            `error=${finalPipeline.error_message}`,
        );
        console.log(
          `[mira-tonight] children spawned: ${debug.children.length}\n` +
            debug.children
              .map((c) => `  - ${c.use_case} [${c.status}] actual=${c.credits_actual ?? '?'}`)
              .join('\n'),
        );
      }
      expect(finalPipeline.status, finalPipeline.error_message ?? '').toBe('completed');

      const { children } = await loadPipelineWithChildren(pipelineId);
      // Minimum expected: 1 concept + 3 sections (brainstorm phase may
      // early-exit at the readiness threshold). Real run is ~12-19 children.
      expect(
        children.length,
        'spark-lite spawns at least concept + sections + a brainstorm child',
      ).toBeGreaterThanOrEqual(4);

      // All children completed
      for (const child of children) {
        expect(
          child.status,
          `child ${child.use_case}: ${child.error_message ?? ''}`,
        ).toBe('completed');
      }

      // Every child must carry the parent's book_id (2026-05-09 regression
      // guard — pipeline children with no own bookId field must inherit).
      for (const child of children) {
        expect(
          child.book_id,
          `Child ${child.use_case} must inherit book_id=${bookId} from pipeline. ` +
            `Got: ${child.book_id ?? 'null'}.`,
        ).toBe(bookId);
      }

      // credits_reserved on the pipeline row drops to 0 after commit_credits
      // releases the reservation — compare against the /initiate response's
      // estimatedCredits (the canonical reservation snapshot).
      const childrenSum = children.reduce((acc, c) => acc + (c.credits_actual ?? 0), 0);
      expect(childrenSum).toBeLessThanOrEqual(reserved);

      // Reservation released
      const balanceAfter = await fetchBalance(ctx.testUserId);
      expect(balanceAfter.reserved_credits).toBe(0);

      // ----- Domain assertions -----

      // (1) Book was created with creationMode='mira' + miraSeed populated.
      const { data: bookRow } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', bookId)
        .single();
      const bd = bookRow!.book_data as Record<string, unknown>;
      const book = bd.book as Record<string, unknown>;
      expect(book.creationMode).toBe('mira');
      expect(book.targetAgeGroup).toBe('2-3');
      expect(book.language).toBe('de');

      const miraSeed = book.miraSeed as Record<string, unknown> | undefined;
      expect(miraSeed, 'miraSeed must be persisted to book_data.book').toBeDefined();
      expect(miraSeed!.mode).toBe('tonight');
      expect(miraSeed!.childName).toBe('IntegrationTestKid');
      expect(miraSeed!.childAge).toBe(3);
      expect((miraSeed!.tonight as { pitchId: string }).pitchId).toBe('mortimer-library-name');
      expect(typeof miraSeed!.derivedPitch).toBe('string');
      expect((miraSeed!.derivedPitch as string).length).toBeGreaterThan(20);
      // Builder payload must be null on tonight runs (route writes it as null,
      // not undefined — locked by the JSON round-trip).
      expect(miraSeed!.builder).toBeNull();

      // (2) whiteboardStoryConfig.concept landed in book_data (pipeline
      // domain-persistence wrote it on completion).
      const wb = book.whiteboardStoryConfig as { concept?: unknown } | undefined;
      expect(wb?.concept, 'whiteboardStoryConfig.concept must be persisted').toBeTruthy();

      // (3) Sections written (sectionCount=3 for age-group '2-3').
      const { count: sectionCount } = await supabase
        .from('cnt_book_sections')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', bookId);
      expect(sectionCount, 'pipeline must persist sections').toBeGreaterThanOrEqual(1);

      // (4) user_profiles.last_kid_{name,age} updated.
      const { data: profileAfter } = await supabase
        .from('user_profiles')
        .select('last_kid_name, last_kid_age')
        .eq('id', ctx.testUserId)
        .single();
      expect(profileAfter!.last_kid_name).toBe('IntegrationTestKid');
      expect(profileAfter!.last_kid_age).toBe(3);

      const balanceDelta = balanceBefore.credits - balanceAfter.credits;
      console.log(
        `[mira-tonight] reserved=${reserved}, childrenSum=${childrenSum}, ` +
          `children=${children.length} (use_cases=${[...new Set(children.map((c) => c.use_case))].join(',')}), ` +
          `sections=${sectionCount}, balanceDelta=${balanceDelta}`,
      );
    } finally {
      // Restore the user_profiles.last_kid_* values + clean up the new book.
      await supabase
        .from('user_profiles')
        .update({ last_kid_name: kidNameBefore, last_kid_age: kidAgeBefore })
        .eq('id', ctx.testUserId);
      if (bookId) {
        await supabase.from('sys_jobs_llm').delete().eq('book_id', bookId);
        if (pipelineId) {
          await supabase.from('sys_jobs_pipeline').delete().eq('id', pipelineId);
        }
        await supabase.from('cnt_book_sections').delete().eq('book_id', bookId);
        await supabase.from('sess_whiteboard').delete().eq('book_id', bookId);
        await supabase.from('cnt_books').delete().eq('id', bookId);
      }
    }
  }, 700_000);
});
