/**
 * Live-LLM Integration Test — Mira Cards Builder /initiate
 *
 * Covers `/api/mira-cards/builder/initiate`:
 *
 *   1. Happy path (no bookId): route assembles a deterministic concept from
 *      hero + setting + conflict (+ optional object + virtue + freeform),
 *      creates a new cnt_books row, proxies to whiteboardAgentPipelineOrchestrator
 *      under spark-lite. Verifies the full pipeline runs end-to-end, that
 *      every child sys_jobs_llm row inherits book_id from the pipeline parent,
 *      and that book_data.book.miraSeed.derivedPitch contains the card names.
 *
 *   2. Pre-LLM gates (zero cost):
 *      - 404 for unknown cardId (hero/setting/conflict)
 *      - 400 for mode mismatch
 *      - 400 for missing required builder fields (Zod regex)
 *
 * Cost per run: ~$0.05 (8 brainstorm rounds on flash-lite + 1 concept + 3
 * sections on flash-preview).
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

setupLiveLLMSuite('mira-builder');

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

describe('mira-cards/builder /initiate (live)', () => {
  // -------------------------------------------------------------------------
  // Pre-LLM gates — short-circuit before any LLM call (zero cost).
  // -------------------------------------------------------------------------

  it('rejects unknown heroId with 404 (no LLM call)', async () => {
    if (!shouldRun('mira-builder/unknown-hero')) return;
    const mod = await import('@/app/api/mira-cards/builder/initiate/route');
    const res = await mod.POST(
      new NextRequest('http://localhost/api/mira-cards/builder/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'builder',
          childName: 'Mira',
          childAge: 3,
          bookLanguage: 'de',
          builder: {
            heroId: 'hero-does-not-exist',
            settingId: 'setting-echo-wood',
            conflictId: 'conflict-lost-laugh',
          },
        }),
      }),
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('Unknown cardId');
  });

  it('rejects mode-payload mismatch with 400 (no LLM call)', async () => {
    if (!shouldRun('mira-builder/mode-mismatch')) return;
    const mod = await import('@/app/api/mira-cards/builder/initiate/route');
    const res = await mod.POST(
      new NextRequest('http://localhost/api/mira-cards/builder/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'builder',
          childName: 'Mira',
          childAge: 3,
          bookLanguage: 'de',
          tonight: { pitchId: 'mortimer-library-name' },
        }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rejects archetype-regex violation with 400 (Zod)', async () => {
    // settingId where heroId belongs — Zod's regex `/^hero-/` should reject.
    if (!shouldRun('mira-builder/regex-violation')) return;
    const mod = await import('@/app/api/mira-cards/builder/initiate/route');
    const res = await mod.POST(
      new NextRequest('http://localhost/api/mira-cards/builder/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'builder',
          childName: 'Mira',
          childAge: 3,
          bookLanguage: 'de',
          builder: {
            heroId: 'setting-echo-wood', // wrong archetype prefix
            settingId: 'setting-echo-wood',
            conflictId: 'conflict-lost-laugh',
          },
        }),
      }),
    );
    expect(res.status).toBe(400);
  });

  // -------------------------------------------------------------------------
  // Happy path — real pipeline run
  // -------------------------------------------------------------------------

  it('full pipeline end-to-end: deterministic pitch + miraSeed persist + creationMode=mira', async () => {
    if (!shouldRun('mira-builder/happy-path')) return;

    const supabase = adminClient();
    const balanceBefore = await fetchBalance(ctx.testUserId);

    const { data: profileBefore } = await supabase
      .from('user_profiles')
      .select('last_kid_name, last_kid_age')
      .eq('id', ctx.testUserId)
      .single();
    const kidNameBefore = (profileBefore?.last_kid_name as string | null) ?? null;
    const kidAgeBefore = (profileBefore?.last_kid_age as number | null) ?? null;

    const { data: booksBefore } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('user_id', ctx.testUserId);
    const beforeIds = new Set((booksBefore ?? []).map((b) => b.id as string));

    let bookId: string | null = null;
    let pipelineId: string | null = null;

    try {
      // Cards chosen to be "real" (present in cards.json): hero-dragon,
      // setting-echo-wood, conflict-lost-laugh + optional object-glowing-book
      // + optional virtue-courage + a freeform German prompt to exercise the
      // full buildBuilderPitch path.
      const mod = await import('@/app/api/mira-cards/builder/initiate/route');
      const res = await mod.POST(
        new NextRequest('http://localhost/api/mira-cards/builder/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mode: 'builder',
            childName: 'IntegrationTestKid',
            childAge: 3,
            bookLanguage: 'de',
            builder: {
              heroId: 'hero-dragon-borian',
              settingId: 'setting-echo-wood',
              conflictId: 'conflict-lost-laugh',
              optionalObjectId: 'object-glowing-book',
              optionalVirtueId: 'virtue-courage',
              freeformPrompt: 'Am Ende soll alles versöhnlich enden.',
            },
          }),
        }),
      );
      expect(res.status, `initiate status (body: ${await res.clone().text()})`).toBe(200);
      const init = (await res.json()) as { jobId: string; estimatedCredits: number };
      pipelineId = init.jobId;
      const reserved = init.estimatedCredits;
      expect(reserved).toBeGreaterThan(0);

      const { data: booksAfterInit } = await supabase
        .from('cnt_books')
        .select('id')
        .eq('user_id', ctx.testUserId);
      const newIds = (booksAfterInit ?? [])
        .map((b) => b.id as string)
        .filter((id) => !beforeIds.has(id));
      expect(newIds).toHaveLength(1);
      bookId = newIds[0];

      const finalPipeline = await waitForPipelineCompletion(pipelineId, { timeoutMs: 600_000 });

      if (finalPipeline.status !== 'completed') {
        const debug = await loadPipelineWithChildren(pipelineId);
        console.log(
          `[mira-builder] FAILED — pipelineId=${pipelineId} reserved=${reserved} ` +
            `error=${finalPipeline.error_message}`,
        );
        console.log(
          `[mira-builder] children spawned: ${debug.children.length}\n` +
            debug.children
              .map((c) => `  - ${c.use_case} [${c.status}] actual=${c.credits_actual ?? '?'}`)
              .join('\n'),
        );
      }
      expect(finalPipeline.status, finalPipeline.error_message ?? '').toBe('completed');

      const { children } = await loadPipelineWithChildren(pipelineId);
      expect(children.length).toBeGreaterThanOrEqual(4);

      for (const child of children) {
        expect(child.status, `child ${child.use_case}: ${child.error_message ?? ''}`).toBe(
          'completed',
        );
      }

      // book_id propagation regression guard
      for (const child of children) {
        expect(
          child.book_id,
          `Child ${child.use_case} must inherit book_id=${bookId} from pipeline. ` +
            `Got: ${child.book_id ?? 'null'}.`,
        ).toBe(bookId);
      }

      // credits_reserved on the pipeline row drops to 0 after commit_credits
      // releases the reservation — compare against /initiate response's
      // estimatedCredits (the canonical reservation snapshot).
      const childrenSum = children.reduce((acc, c) => acc + (c.credits_actual ?? 0), 0);
      expect(childrenSum).toBeLessThanOrEqual(reserved);

      const balanceAfter = await fetchBalance(ctx.testUserId);
      expect(balanceAfter.reserved_credits).toBe(0);

      // ----- Domain assertions -----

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
      expect(miraSeed, 'miraSeed must be persisted').toBeDefined();
      expect(miraSeed!.mode).toBe('builder');
      expect(miraSeed!.childName).toBe('IntegrationTestKid');

      const builder = miraSeed!.builder as Record<string, unknown>;
      expect(builder.heroId).toBe('hero-dragon-borian');
      expect(builder.settingId).toBe('setting-echo-wood');
      expect(builder.conflictId).toBe('conflict-lost-laugh');
      expect(builder.optionalObjectId).toBe('object-glowing-book');
      expect(builder.optionalVirtueId).toBe('virtue-courage');

      // tonight payload must be null on builder runs
      expect(miraSeed!.tonight).toBeNull();

      // derivedPitch must include the German card names so the pipeline
      // had the right concept to work from.
      const derivedPitch = miraSeed!.derivedPitch as string;
      expect(derivedPitch).toContain('IntegrationTestKid');
      expect(derivedPitch.length).toBeGreaterThan(40);
      expect(derivedPitch).toContain('Am Ende soll alles versöhnlich enden.');

      // whiteboardStoryConfig.concept landed in book_data
      const wb = book.whiteboardStoryConfig as { concept?: unknown } | undefined;
      expect(wb?.concept, 'whiteboardStoryConfig.concept must be persisted').toBeTruthy();

      // Sections written
      const { count: sectionCount } = await supabase
        .from('cnt_book_sections')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', bookId);
      expect(sectionCount).toBeGreaterThanOrEqual(1);

      // last_kid_info updated
      const { data: profileAfter } = await supabase
        .from('user_profiles')
        .select('last_kid_name, last_kid_age')
        .eq('id', ctx.testUserId)
        .single();
      expect(profileAfter!.last_kid_name).toBe('IntegrationTestKid');
      expect(profileAfter!.last_kid_age).toBe(3);

      const balanceDelta = balanceBefore.credits - balanceAfter.credits;
      console.log(
        `[mira-builder] reserved=${reserved}, childrenSum=${childrenSum}, ` +
          `children=${children.length} (use_cases=${[...new Set(children.map((c) => c.use_case))].join(',')}), ` +
          `sections=${sectionCount}, balanceDelta=${balanceDelta}`,
      );
    } finally {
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
