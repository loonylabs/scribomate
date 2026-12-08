/**
 * Live-LLM Flow Tests — Pipelines (G)
 *
 * End-to-end test for both backend-orchestrated pipelines:
 *
 *   - Story-Spark (`/api/story-spark/initiate-pipeline`):
 *     1 concept-LLM-job + N section-LLM-jobs as children of one
 *     `sys_jobs_pipeline` row. Reservation = sum of worst-case
 *     children. Domain persists into cnt_books.book_data + cnt_book_sections
 *     + sess_story_spark.
 *
 *   - Whiteboard Auto-Pilot full mode (`/api/agent/book-pipeline/initiate`):
 *     init → story (conversation + concept) → section-writing.
 *     Many children: M conversation rounds × adaptive + (M-1) reflections
 *     + 1 concept + N sections. Domain persists concept into
 *     cnt_books.book_data.book.whiteboardStoryConfig + sections.
 *
 * Both verify:
 *   - 200 + jobId returned, status='pending'
 *   - reservation matches estimateCredits()
 *   - sys_jobs_pipeline reaches `completed`
 *   - All sys_jobs_llm children completed
 *   - Sum of children.credits_actual ≤ pipeline.credits_reserved
 *   - bill_quota_balances reservation released
 *   - Domain rows populated (cnt_books + cnt_book_sections counts)
 *
 * Mid-failure (H) is NOT covered here — would require mock-injection
 * mid-pipeline. Tracked as separate R-Item.
 *
 * Cost per run:
 *   - Story-Spark short: ~$0.005 (1 concept + 3 sections, gemini-3.1-flash-lite)
 *   - Auto-Pilot full:    ~$0.02-0.03 (~13 children)
 *   Total: ~$0.03 per run.
 *
 * Runtime:
 *   - Story-Spark: ~30-60s
 *   - Auto-Pilot:  ~3-6 min
 *   We bump testTimeout to 600_000ms (10 min) for the Auto-Pilot test.
 */

import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { z } from 'zod';

import {
  TEST_MODEL,
  adminClient,
  fetchBalance,
} from '../_shared/initiate-route-helper';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  createTestBook,
  deleteTestBook,
} from '../_shared/test-fixture';
import { waitForPipelineCompletion } from '@/../tests/helpers/jobWait';

setupLiveLLMSuite('pipelines');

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
  endpoint: string | null;
}

async function loadPipelineWithChildren(
  pipelineId: string,
): Promise<{ pipeline: PipelineRow; children: ChildRow[] }> {
  const supabase = adminClient();
  const { data: pipeline } = await supabase
    .from('sys_jobs_pipeline')
    .select('id, status, credits_reserved, credits_actual, current_phase, error_message')
    .eq('id', pipelineId)
    .single();
  const { data: children } = await supabase
    .from('sys_jobs_llm')
    .select('id, use_case, status, credits_actual, error_message, book_id, endpoint')
    .eq('pipeline_id', pipelineId);
  return { pipeline: pipeline as PipelineRow, children: (children ?? []) as ChildRow[] };
}

/**
 * Regression guard for a past bug: TTI Lite pipeline children
 * (`:char-prompt`, `:moment`, `:moment-prompt`) silently lost book_id because
 * their child schemas don't carry `bookId` and the spawnChild helper had no
 * fallback to the pipeline parent. Now every child MUST inherit book_id from
 * the pipeline (via `extractBookId(childInput, parentBookId)` in PipelineJobOrchestrator).
 *
 * Bills downstream depend on this for cost-per-book attribution.
 */
function assertAllChildrenInheritBookId(children: ChildRow[], expectedBookId: string): void {
  for (const child of children) {
    expect(
      child.book_id,
      `Child ${child.use_case} (endpoint=${child.endpoint ?? '?'}) should inherit ` +
        `book_id=${expectedBookId} from the pipeline parent. Got: ${child.book_id ?? 'null'}. ` +
        `If this fails: PipelineJobOrchestrator.spawnChild's parentBookId fallback is ` +
        `not propagating — see src/lib/services/jobs/extractBookId.ts.`,
    ).toBe(expectedBookId);
  }
}

// createTestBook / deleteTestBook moved to _shared/test-fixture.ts so the
// idempotency live-test can re-use them. R105 (partial).

describe('Pipeline G — live full-run end-to-end', () => {
  // The legacy story-spark pipeline test was removed during the Story Spark
  // Reimagined refactor. New tests for /api/story-spark/<mode>/initiate land
  // in Plan 2 once the routes ship.

  it('whiteboard auto-pilot full: brainstorming + concept + sections, end-to-end', async () => {
    if (!shouldRun('pipeline G — auto-pilot full')) return;

    const bookId = await createTestBook({ targetAgeGroup: '7-8' });
    const balanceBefore = await fetchBalance(ctx.testUserId);
    const supabase = adminClient();

    try {
      // Pin every relevant use_case to TEST_MODEL via useCaseOverrides so
      // the parent reservation (estimated against `contentModel`) matches the
      // children's runtime worst-case. Without these overrides individual
      // phase handlers may resolve their own default model (often a Pro
      // tier), exhausting the parent reservation mid-run.
      const overrides = Object.fromEntries(
        [
          'whiteboard-chat',
          'agent-conversation-reflection',
          'generate-whiteboard-story-concept',
          'generate-whiteboard-story-section',
        ].map((u) => [u, { model: TEST_MODEL }]),
      );

      const { POST } = await import('@/app/api/agent/book-pipeline/initiate/route');
      const res = await POST(
        new NextRequest('http://localhost/api/agent/book-pipeline/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId,
            concept:
              'Eine kurze Kindergeschichte über ein mutiges Mädchen, das im Wald einen sprechenden Fuchs trifft und gemeinsam mit ihm das Geheimnis eines verlassenen Baumhauses löst.',
            options: {
              pipelineMode: 'full',
              conversationRounds: 2, // minimum allowed = 2
              sectionCount: 2, // small to keep cost / time low
              contentModel: TEST_MODEL,
              useCaseOverrides: overrides,
            },
          }),
        }),
      );
      expect(res.status).toBe(200);
      const init = (await res.json()) as { jobId: string; estimatedCredits: number };
      const pipelineId = init.jobId;
      const reserved = init.estimatedCredits;
      expect(reserved).toBeGreaterThan(0);

      // Auto-Pilot full with 2 rounds + 2 sections @ flash-lite ≈ 90-180s.
      const finalPipeline = await waitForPipelineCompletion(pipelineId, { timeoutMs: 540_000 });

      // On failure, dump the children before the assertion runs so we can
      // diagnose model-vs-reservation mismatches.
      if (finalPipeline.status !== 'completed') {
        const debug = await loadPipelineWithChildren(pipelineId);
        console.log(
          `[pipeline/auto-pilot] FAILED — pipelineId=${pipelineId} reserved=${reserved} ` +
            `error=${finalPipeline.error_message}`,
        );
        console.log(
          `[pipeline/auto-pilot] children spawned: ${debug.children.length}\n` +
            debug.children
              .map(
                (c) => `  - ${c.use_case} [${c.status}] reserved=__ actual=${c.credits_actual ?? '?'}`,
              )
              .join('\n'),
        );
      }
      expect(finalPipeline.status, finalPipeline.error_message ?? '').toBe('completed');

      const { pipeline, children } = await loadPipelineWithChildren(pipelineId);
      // Expected children: 2 adaptive + 1 reflection + 1 concept + 2 sections = 6.
      // Allow a wider range — the conversation phase can early-exit at the
      // readiness threshold and skip rounds.
      expect(children.length, 'auto-pilot spawns at least concept + sections').toBeGreaterThanOrEqual(3);

      for (const child of children) {
        expect(child.status, `child ${child.use_case}: ${child.error_message ?? ''}`).toBe('completed');
      }

      // book_id must be inherited from the pipeline parent (regression guard).
      assertAllChildrenInheritBookId(children, bookId);

      const childrenSum = children.reduce((acc, c) => acc + (c.credits_actual ?? 0), 0);
      expect(childrenSum).toBeLessThanOrEqual(reserved);

      // Reservation released
      const balanceAfter = await fetchBalance(ctx.testUserId);
      expect(balanceAfter.reserved_credits).toBe(0);

      // Domain state
      const { count: sectionCount } = await supabase
        .from('cnt_book_sections')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', bookId);
      expect(sectionCount, 'sections persisted').toBeGreaterThanOrEqual(1);

      const { data: bookRow } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', bookId)
        .single();
      const wb = (
        (bookRow?.book_data as Record<string, unknown> | null)?.book as
          | { whiteboardStoryConfig?: { concept?: unknown } }
          | undefined
      )?.whiteboardStoryConfig;
      expect(wb?.concept, 'whiteboardStoryConfig.concept persisted').toBeTruthy();

      console.log(
        `[pipeline/auto-pilot] reserved=${reserved}, childrenSum=${childrenSum}, ` +
          `children=${children.length} (use_cases=${children.map((c) => c.use_case).join(',')}), ` +
          `sections=${sectionCount}`,
      );
    } finally {
      await deleteTestBook(bookId);
    }
  }, 600_000);

  it('character-extraction: visual + persona-pass-2, identity stable + persona persisted', async () => {
    if (!shouldRun('pipeline G — character-extraction')) return;

    const bookId = await createTestBook();
    const balanceBefore = await fetchBalance(ctx.testUserId);
    const supabase = adminClient();

    // Plant Pre-Pipeline state: a world + a Pass-1 character entity for
    // "Wanda" with a sentinel persona AND identity. The pipeline must:
    //   - keep her gender == 'female' even if the prose hints otherwise
    //     (Identity-Bug regression guard);
    //   - refine her persona via Pass-2 (sourceUseCase flips to
    //     'extract-character-persona-pass2');
    //   - extract a NEW character "Findus" the section text introduces and
    //     give him fresh persona + visual data.
    const { data: world } = await supabase
      .from('cnt_worlds')
      .insert({
        user_id: ctx.testUserId,
        name: `IntegrationTest CharExtraction World ${Date.now()}`,
      })
      .select('id')
      .single();
    if (!world) throw new Error('World fixture insert failed');
    const worldId = world.id as string;
    await supabase.from('cnt_books').update({ world_id: worldId }).eq('id', bookId);

    const sentinelPersona = {
      traits: ['mutig', 'neugierig'],
      speakingStyle: 'Hell und entschlossen.',
      sourceUseCase: 'extract-character-persona',
      updatedAt: '2026-03-15T00:00:00.000Z',
    };
    const { data: planted } = await supabase
      .from('cnt_entities')
      .insert({
        user_id: ctx.testUserId,
        world_id: worldId,
        entity_type: 'character',
        name: 'Wanda',
        description: 'Sechs-jähriges Mädchen mit roten Zöpfen.',
        data: {
          gender: 'female',
          species: 'Mensch',
          isProtagonist: true,
          persona: sentinelPersona,
        },
      })
      .select('id')
      .single();
    if (!planted) throw new Error('Sentinel plant failed');
    await supabase.from('cnt_book_entities').insert({
      book_id: bookId,
      entity_id: planted.id,
      role: 'protagonist',
      display_order: 0,
    });

    try {
      const { POST } = await import(
        '@/app/api/ai/illustration/extract-characters/pipeline/initiate/route'
      );
      const res = await POST(
        new NextRequest(
          'http://localhost/api/ai/illustration/extract-characters/pipeline/initiate',
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              bookId,
              storyTitle: 'Wanda und der Fuchs',
              premise: 'Ein mutiges Mädchen findet einen verletzten Fuchs.',
              sections: [
                {
                  title: 'Im Wald',
                  content:
                    'Wanda lief tief in den Wald hinein. Plötzlich hörte sie ein leises Wimmern. Hinter einem Baum lag ein junger Fuchs mit dunkelrotem Fell. "Hab keine Angst", flüsterte Wanda sanft. "Ich heiße Findus", piepste der Fuchs überraschend. Wanda staunte — ein sprechender Fuchs!',
                },
                {
                  title: 'Die Heimkehr',
                  content:
                    'Wanda trug Findus vorsichtig nach Hause. Findus erzählte mit weicher, freundlicher Stimme von seinem verlorenen Bruder. "Wir finden ihn", versprach Wanda entschlossen.',
                },
              ],
              mode: 'all-characters',
              source: 'whiteboard',
              bookLanguage: 'de',
              model: TEST_MODEL,
            }),
          },
        ),
      );
      expect(res.status).toBe(200);
      const init = (await res.json()) as { jobId: string; estimatedCredits: number };
      const pipelineId = init.jobId;
      const reserved = init.estimatedCredits;
      expect(reserved).toBeGreaterThan(0);

      // Visual + Persona-Pass-2 @ flash-lite ≈ 30-90s.
      const finalPipeline = await waitForPipelineCompletion(pipelineId, { timeoutMs: 240_000 });
      expect(finalPipeline.status, finalPipeline.error_message ?? '').toBe('completed');

      const { children } = await loadPipelineWithChildren(pipelineId);
      // Pipeline spawns exactly 2 children: visual + persona-pass-2.
      expect(children.length).toBe(2);
      const useCases = children.map((c) => c.use_case).sort();
      expect(useCases).toEqual([
        'extract-character-persona-pass2',
        'illustration-extract-characters',
      ]);
      for (const child of children) {
        expect(child.status, `child ${child.use_case}: ${child.error_message ?? ''}`).toBe('completed');
        expect(child.credits_actual ?? 0).toBeGreaterThan(0);
      }

      // Reservation reconciled
      const childrenSum = children.reduce((acc, c) => acc + (c.credits_actual ?? 0), 0);
      expect(childrenSum).toBeLessThanOrEqual(reserved);
      const balanceAfter = await fetchBalance(ctx.testUserId);
      expect(balanceAfter.reserved_credits).toBe(0);

      // ----- Domain assertions -----

      // (1) IDENTITY-BUG REGRESSION: Wanda's gender stayed 'female'.
      const { data: wandaAfter } = await supabase
        .from('cnt_entities')
        .select('data, description')
        .eq('id', planted.id)
        .single();
      const wandaData = (wandaAfter!.data ?? {}) as Record<string, unknown>;
      expect(wandaData.gender, 'Identity must NOT flip on existing characters').toBe('female');
      expect(wandaData.species).toBe('Mensch');

      // (2) Pass-2 refined Wanda's persona — sourceUseCase must reflect Pass-2.
      const wandaPersona = wandaData.persona as Record<string, unknown> | undefined;
      expect(wandaPersona, 'persona must still exist').toBeDefined();
      expect(
        wandaPersona!.sourceUseCase,
        'Pass-2 must rewrite sourceUseCase',
      ).toBe('extract-character-persona-pass2');
      // Existing traits union-added (sentinel traits should still be in there
      // OR Pass-2 may have added new ones — we just assert non-empty).
      expect(
        Array.isArray(wandaPersona!.traits) && (wandaPersona!.traits as unknown[]).length > 0,
        'traits must remain populated after Pass-2',
      ).toBe(true);

      // (3) Visual data was written for Wanda.
      const wandaVisual = wandaData.visual as Record<string, unknown> | undefined;
      expect(wandaVisual, 'Wanda must have visual data after pipeline').toBeDefined();
      expect(wandaVisual!.sourceUseCase).toBe('extract-character-visual');

      // (4) NEW character "Findus" was created with both visual + persona.
      const { data: findusEntities } = await supabase
        .from('cnt_entities')
        .select('id, data')
        .eq('world_id', worldId)
        .eq('entity_type', 'character')
        .ilike('name', '%findus%');
      expect(
        findusEntities && findusEntities.length > 0,
        'Findus entity must be created by visual extract',
      ).toBe(true);
      const findus = (findusEntities?.[0]?.data ?? {}) as Record<string, unknown>;
      const findusVisual = findus.visual as Record<string, unknown> | undefined;
      const findusPersona = findus.persona as Record<string, unknown> | undefined;
      expect(findusVisual, 'Findus must have visual data').toBeDefined();
      expect(findusPersona, 'Findus must have persona from Pass-2').toBeDefined();
      expect(
        findusPersona!.sourceUseCase,
        'New characters get persona via Pass-2',
      ).toBe('extract-character-persona-pass2');

      const balanceDelta = balanceBefore.credits - balanceAfter.credits;
      console.log(
        `[pipeline/character-extraction] reserved=${reserved}, childrenSum=${childrenSum}, ` +
          `findusEntities=${findusEntities?.length}, balanceDelta=${balanceDelta}`,
      );
    } finally {
      // Clean up: delete entities + pivot + world. deleteTestBook does
      // not handle entities — pipeline spawned them, we own cleanup here.
      await supabase.from('cnt_book_entities').delete().eq('book_id', bookId);
      await supabase.from('cnt_entities').delete().eq('world_id', worldId);
      await supabase.from('cnt_worlds').delete().eq('id', worldId);
      await deleteTestBook(bookId);
    }
  }, 300_000);
});
