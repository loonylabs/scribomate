/**
 * Live-LLM Integration Test — Adventure Prep + Build maximum context (end-to-end)
 *
 * Drives the FULL adventure pipeline end-to-end against the live Vertex-AI
 * provider, using an invented Story-Spark-shaped book as the fixture:
 *
 *   1. POST /api/adventure/prep/initiate
 *      → Prep pipeline (compress 5 sections in parallel + extract hooks)
 *      → asserts: compressedSections persisted with FNV hashes, hooks emit
 *        playerEntityId + narrativeFraming (LLM-driven, no backfill).
 *
 *   2. POST /api/adventure/build/initiate (first hook)
 *      → Build pipeline (beats + cast + map + actions + validate)
 *      → asserts: skeleton.bookLore is materialised with genre, setting,
 *        narrativeStyle, themes, full character personas (traits +
 *        speakingStyle), and all 5 compressedSections.
 *
 * Fixture: "Marit und der eingesperrte Wind" — an invented German
 * children's book written for this test (no real user content), shaped like
 * a Story-Spark book: full whiteboardStoryConfig.concept + 2 entities carrying
 * full persona (traits + speakingStyle) + 5 finalized sections.
 *
 * The fixture lives as JSON (../fixtures/marit-sturmberg-*.json) so the
 * test is portable + reproducible + parallel-safe — every run creates its
 * own copy of the world + entities + book under the test user.
 *
 * Cost: ~$0.05-0.08 (5× flash-lite compress + 1× flash-lite extract +
 *                    1× full build with 4 children).
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-prep.live.test.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';

import { adminClient, fetchBalance } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';
import { waitForPipelineCompletion } from '@/../tests/helpers/jobWait';
import { validateSkeleton } from '@/lib/services/adventure/skeletonValidator';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import { hashSectionContent } from '@/lib/services/adventure/sectionHash';

const LIVE_LAX_TARGETS: BuildTargets = {
  actionBudget: 0,
  beatCount: 0,
  minLocations: 1,
  minChainHotspots: 0,
  minUseCombos: 0,
  actionsPerBeat: 0,
};
import type {
  AdventureSkeleton,
  BookDataAdventuresField,
} from '@/shared/types/adventure.types';

setupLiveLLMSuite('adventure-prep');

// ----------------------------------------------------------------------------
// Fixture loading — invented book (Marit und der eingesperrte Wind)
// ----------------------------------------------------------------------------

interface FixtureBookData {
  book?: {
    bookType?: string;
    language?: 'de' | 'en';
    targetAgeGroup?: '7-8' | '9-11' | '12-13';
    whiteboardStoryConfig?: {
      concept?: { plot?: { keyMoments?: string[] }; sections?: unknown[] };
    };
  };
  [k: string]: unknown;
}

interface FixtureEntity {
  name: string;
  entity_type: 'character';
  data: {
    age?: string;
    role?: string;
    gender?: string;
    species?: string;
    isProtagonist?: boolean;
    persona?: {
      traits?: string[];
      speakingStyle?: string;
    };
    [k: string]: unknown;
  };
}

interface FixtureSection {
  section_order: number;
  name: string;
  selected_draft: { content: string; title?: string };
}

interface FixtureRelated {
  entities: FixtureEntity[];
  sections: FixtureSection[];
}

const fixturesDir = path.join(__dirname, '..', 'fixtures');
const FIXTURE_BOOK_DATA = JSON.parse(
  fs.readFileSync(path.join(fixturesDir, 'marit-sturmberg-book_data.json'), 'utf8'),
) as FixtureBookData;
const FIXTURE_RELATED = JSON.parse(
  fs.readFileSync(path.join(fixturesDir, 'marit-sturmberg-related.json'), 'utf8'),
) as FixtureRelated;

// ----------------------------------------------------------------------------
// Fixture insertion — copies the snapshot under the integration test user
// ----------------------------------------------------------------------------

interface SeededFixture {
  bookId: string;
  worldId: string;
  entityIds: string[];
  /** entity name → id, for asserting bookEntityId re-use. */
  entityNameToId: Map<string, string>;
}

async function seedFixture(): Promise<SeededFixture> {
  const supabase = adminClient();

  // 1. World — entities require world_id NOT NULL
  const { data: world, error: worldErr } = await supabase
    .from('cnt_worlds')
    .insert({
      user_id: ctx.testUserId,
      name: `IntegrationTest Marit-World ${Date.now()}`,
    })
    .select('id')
    .single();
  if (worldErr || !world) throw new Error(`World seed failed: ${worldErr?.message}`);
  const worldId = world.id as string;

  // 2. Entities (verbatim from snapshot, only user_id + world_id swapped)
  const entityRows = FIXTURE_RELATED.entities.map((e) => ({
    user_id: ctx.testUserId,
    world_id: worldId,
    entity_type: e.entity_type,
    name: e.name,
    data: e.data,
  }));
  const { data: insertedEntities, error: entErr } = await supabase
    .from('cnt_entities')
    .insert(entityRows)
    .select('id, name');
  if (entErr || !insertedEntities)
    throw new Error(`Entity seed failed: ${entErr?.message}`);

  const entityIds = insertedEntities.map((e) => e.id as string);
  const entityNameToId = new Map<string, string>(
    insertedEntities.map((e) => [e.name as string, e.id as string]),
  );

  // 3. Book (verbatim book_data — concept block + sparkSeed intact)
  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      world_id: worldId,
      title: 'IntegrationTest Marit ' + Date.now(),
      book_data: FIXTURE_BOOK_DATA,
    })
    .select('id')
    .single();
  if (bookErr || !book) throw new Error(`Book seed failed: ${bookErr?.message}`);
  const bookId = book.id as string;

  // 4. cnt_book_entities — link entities to book
  const bookEntityRows = insertedEntities.map((e, idx) => ({
    book_id: bookId,
    entity_id: e.id,
    role: idx === 0 ? 'protagonist' : 'supporting',
    display_order: idx,
  }));
  const { error: linkErr } = await supabase
    .from('cnt_book_entities')
    .insert(bookEntityRows);
  if (linkErr) throw new Error(`book_entities link failed: ${linkErr.message}`);

  // 5. Sections (verbatim)
  const sectionRows = FIXTURE_RELATED.sections.map((s) => ({
    book_id: bookId,
    section_order: s.section_order,
    name: s.name,
    selected_draft: s.selected_draft,
    status: 'finalized',
  }));
  const { error: secErr } = await supabase
    .from('cnt_book_sections')
    .insert(sectionRows);
  if (secErr) throw new Error(`Sections seed failed: ${secErr.message}`);

  return { bookId, worldId, entityIds, entityNameToId };
}

async function cleanup(fixture: SeededFixture): Promise<void> {
  const supabase = adminClient();
  const { data: advs } = await supabase
    .from('cnt_adventures')
    .select('id')
    .eq('book_id', fixture.bookId);
  const advIds = (advs ?? []).map((a) => a.id as string);
  if (advIds.length) {
    await supabase.from('user_adventure_sessions').delete().in('adventure_id', advIds);
  }
  await supabase.from('cnt_adventures').delete().eq('book_id', fixture.bookId);
  await supabase.from('sys_jobs_llm').delete().eq('book_id', fixture.bookId);
  await supabase.from('sys_jobs_pipeline').delete().eq('book_id', fixture.bookId);
  await supabase.from('cnt_book_entities').delete().eq('book_id', fixture.bookId);
  await supabase.from('cnt_book_sections').delete().eq('book_id', fixture.bookId);
  await supabase.from('cnt_books').delete().eq('id', fixture.bookId);
  if (fixture.entityIds.length) {
    await supabase.from('cnt_entities').delete().in('id', fixture.entityIds);
  }
  await supabase.from('cnt_worlds').delete().eq('id', fixture.worldId);
}

interface PipelineChildRow {
  id: string;
  use_case: string;
  status: string;
  credits_actual: number | null;
  error_message: string | null;
}

async function loadPipelineChildren(pipelineId: string): Promise<PipelineChildRow[]> {
  const supabase = adminClient();
  const { data } = await supabase
    .from('sys_jobs_llm')
    .select('id, use_case, status, credits_actual, error_message')
    .eq('pipeline_id', pipelineId);
  return (data ?? []) as PipelineChildRow[];
}

// ============================================================================
// Test: Prep pipeline E2E + maximum-context build verification
// ============================================================================

describe('adventure prep + maximalkontext build (live, end-to-end)', () => {
  it('prep produces compressedSections + maxctx-hooks; build materialises skeleton.bookLore', async () => {
    if (!shouldRun('adventure/prep+maxctx-build')) return;

    const fixture = await seedFixture();
    const supabase = adminClient();

    try {
      // =====================================================================
      // PHASE 1: Prep pipeline
      // =====================================================================
      const { POST: prepPOST } = await import(
        '@/app/api/adventure/prep/initiate/route'
      );
      const prepRes = await prepPOST(
        new NextRequest('http://localhost/api/adventure/prep/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ bookId: fixture.bookId }),
        }),
      );
      expect(prepRes.status, 'prep initiate should return 200').toBe(200);

      const prepInit = (await prepRes.json()) as
        | { success: true; jobId: string; status: string; estimatedCredits: number }
        | { success: true; cached: true; data: { adventures: BookDataAdventuresField } };

      // Fresh fixture — must NOT be cached
      expect((prepInit as { cached?: boolean }).cached, 'fresh fixture: no cache').toBeFalsy();
      const prepPipelineId = (prepInit as { jobId: string }).jobId;
      expect(prepPipelineId, 'prep returns jobId').toBeTruthy();

      const prepFinal = await waitForPipelineCompletion(prepPipelineId, {
        timeoutMs: 240_000,
      });

      if (prepFinal.status !== 'completed') {
        const children = await loadPipelineChildren(prepPipelineId);
        console.log(
          `[adventure/prep] FAILED — pipelineId=${prepPipelineId} ` +
            `error=${prepFinal.error_message}`,
        );
        console.log(
          `[adventure/prep] children: ${children.length}\n` +
            children
              .map(
                (c) =>
                  `  - ${c.use_case} [${c.status}] actual=${c.credits_actual ?? '?'} ` +
                  `err=${c.error_message ?? '-'}`,
              )
              .join('\n'),
        );
      }
      expect(
        prepFinal.status,
        `prep pipeline error: ${prepFinal.error_message ?? ''}`,
      ).toBe('completed');

      // ---- Prep children: 5 extract-section-context + 1 extract-hooks = 6 ----
      const prepChildren = await loadPipelineChildren(prepPipelineId);
      const ctxChildren = prepChildren.filter(
        (c) => c.use_case === 'adventure-extract-section-context',
      );
      const extractChildren = prepChildren.filter(
        (c) => c.use_case === 'adventure-extract-hooks',
      );
      expect(ctxChildren.length, 'one extract-section-context job per section').toBe(5);
      expect(extractChildren.length, 'exactly one extract-hooks job').toBe(1);
      for (const c of prepChildren) {
        expect(
          c.status,
          `prep child ${c.use_case}: ${c.error_message ?? ''}`,
        ).toBe('completed');
      }

      // ---- book_data.adventures now populated ----
      const { data: bookRow } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', fixture.bookId)
        .single();
      const adventures = (bookRow!.book_data as { adventures?: BookDataAdventuresField })
        .adventures;
      expect(adventures, 'book_data.adventures set').toBeTruthy();
      expect(adventures!.extractedAt, 'extractedAt timestamp set').toBeTruthy();

      // ---- sectionContexts: one per section, hashes match source content,
      // structured mining fields are populated ----
      const contexts = adventures!.sectionContexts ?? [];
      expect(contexts.length, 'sectionContexts.length === sections.length').toBe(5);

      // Verify each hash matches the FNV-1a hash of the actual section content
      // — proves the sectionHash logic is honoured end-to-end (cache key
      // sanity for future Section-Rewrite tests).
      const { data: persistedSections } = await supabase
        .from('cnt_book_sections')
        .select('id, selected_draft')
        .eq('book_id', fixture.bookId);
      const sectionContentById = new Map<string, string>();
      for (const s of persistedSections ?? []) {
        const c = (s.selected_draft as { content?: string } | null)?.content;
        if (c) sectionContentById.set(s.id as string, c);
      }
      // Substance contract: across all sections we expect at least 8 verbatim
      // voice samples and at least 3 mood transitions — without these the
      // maxctx pipeline is back to bullet-list territory.
      let totalVoiceSamples = 0;
      let totalMoodTransitions = 0;
      let totalDiceMoments = 0;
      for (const ctx of contexts) {
        const sourceContent = sectionContentById.get(ctx.id);
        expect(sourceContent, `section ${ctx.id} content found`).toBeTruthy();
        expect(
          ctx.sectionHash,
          `sectionContext[${ctx.id}].sectionHash matches source content hash`,
        ).toBe(hashSectionContent(sourceContent!));
        // Structured field sanity
        expect(ctx.plotProgression.length, `${ctx.id}.plotProgression non-empty`).toBeGreaterThan(20);
        expect(['peaceful', 'tense', 'mysterious', 'dangerous']).toContain(ctx.startMood);
        expect(['peaceful', 'tense', 'mysterious', 'dangerous']).toContain(ctx.endMood);
        // Aggregates
        for (const ch of ctx.characters) totalVoiceSamples += ch.voiceSamples.length;
        if (ctx.startMood !== ctx.endMood) totalMoodTransitions++;
        totalDiceMoments += ctx.diceMomentSeeds.length;
      }
      expect(
        totalVoiceSamples,
        'sections deliver ≥8 verbatim voice samples in total (substance contract)',
      ).toBeGreaterThanOrEqual(8);
      expect(
        totalMoodTransitions,
        'at least 3 mood transitions across the book (mood-arc substance)',
      ).toBeGreaterThanOrEqual(3);
      expect(
        totalDiceMoments,
        'at least 3 dice-moment seeds across the book (build-beats raw material)',
      ).toBeGreaterThanOrEqual(3);

      // ---- Hooks: each carries playerEntityId + narrativeFraming (LLM-emitted) ----
      const hooks = adventures!.hooks;
      expect(adventures!.isPlayable, 'isPlayable=true (substantial book)').toBe(true);
      expect(hooks.length, 'at least 1 hook').toBeGreaterThanOrEqual(1);
      expect(hooks.length, 'max 3 hooks (schema cap)').toBeLessThanOrEqual(3);

      const seedProtagonistId = fixture.entityNameToId.get('Marit');
      expect(seedProtagonistId, 'Marit entity id resolved').toBeTruthy();

      let protagonistAsPlayerCount = 0;
      for (const hook of hooks) {
        expect(hook.playerEntityId, `hook.${hook.id}.playerEntityId set`).toBeTruthy();
        expect(
          fixture.entityIds.includes(hook.playerEntityId),
          `hook.${hook.id}.playerEntityId points at a seeded entity ` +
            `(got "${hook.playerEntityId}", seeded: ${fixture.entityIds.join(',')})`,
        ).toBe(true);
        expect(
          ['what-if', 'side-quest', 'after-story'],
          `hook.${hook.id}.narrativeFraming valid`,
        ).toContain(hook.narrativeFraming);
        if (hook.playerEntityId === seedProtagonistId) protagonistAsPlayerCount++;
      }
      expect(
        protagonistAsPlayerCount,
        'at least one hook uses the protagonist as playerEntity (vision contract)',
      ).toBeGreaterThanOrEqual(1);

      console.log(
        `[adventure/prep] hooks=${hooks.length} ` +
          `(protag-as-player=${protagonistAsPlayerCount}), ` +
          `sectionContexts=${contexts.length}, voiceSamples=${totalVoiceSamples}, ` +
          `moodTransitions=${totalMoodTransitions}, diceSeeds=${totalDiceMoments}, ` +
          `narrativeFraming=[${hooks.map((h) => h.narrativeFraming).join(',')}]`,
      );

      // =====================================================================
      // PHASE 2: Build pipeline on the first hook → assert skeleton.bookLore
      // =====================================================================
      const firstHook = hooks[0];
      const { POST: buildPOST } = await import(
        '@/app/api/adventure/build/initiate/route'
      );
      const buildRes = await buildPOST(
        new NextRequest('http://localhost/api/adventure/build/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId: fixture.bookId,
            hookId: firstHook.id,
            lengthBias: 'short',
          }),
        }),
      );
      expect(buildRes.status).toBe(200);

      const buildInit = (await buildRes.json()) as {
        success: boolean;
        jobId: string;
        estimatedCredits: number;
      };
      const buildPipelineId = buildInit.jobId;

      const buildFinal = await waitForPipelineCompletion(buildPipelineId, {
        timeoutMs: 360_000,
      });
      if (buildFinal.status !== 'completed') {
        const children = await loadPipelineChildren(buildPipelineId);
        console.log(
          `[adventure/build] FAILED — pipelineId=${buildPipelineId} ` +
            `error=${buildFinal.error_message}\n` +
            children
              .map(
                (c) =>
                  `  - ${c.use_case} [${c.status}] err=${c.error_message ?? '-'}`,
              )
              .join('\n'),
        );
      }
      expect(
        buildFinal.status,
        `build pipeline error: ${buildFinal.error_message ?? ''}`,
      ).toBe('completed');

      // ---- Load persisted skeleton ----
      const { data: advRow } = await supabase
        .from('cnt_adventures')
        .select('build_status, skeleton, build_error')
        .eq('book_id', fixture.bookId)
        .eq('hook_id', firstHook.id)
        .single();
      expect(advRow!.build_status, `error=${advRow!.build_error}`).toBe('ready');
      const skeleton = advRow!.skeleton as AdventureSkeleton;

      // ---- Code-validator sharp check ----
      const verdict = validateSkeleton(skeleton, LIVE_LAX_TARGETS);
      expect(
        verdict.solvable,
        `skeleton not solvable: ${verdict.rationale}\n` +
          JSON.stringify(verdict.deadlocks, null, 2),
      ).toBe(true);

      // =====================================================================
      // THE KEY ASSERTION: skeleton.bookLore is materialised end-to-end
      // =====================================================================
      const lore = skeleton.bookLore;
      expect(lore, 'skeleton.bookLore must be materialised by assembleSkeleton').toBeTruthy();
      if (!lore) throw new Error('bookLore missing — abort');

      // Genre — from book_data.book.whiteboardStoryConfig.concept.genre
      expect(
        lore.genre?.name && lore.genre.name.length > 0,
        `bookLore.genre.name should mirror concept.genre.name (got ${JSON.stringify(lore.genre)})`,
      ).toBeTruthy();

      // Setting — concept.setting fields surfaced
      expect(
        lore.setting?.name || lore.setting?.atmosphere || lore.setting?.description,
        `bookLore.setting should carry at least one field (got ${JSON.stringify(lore.setting)})`,
      ).toBeTruthy();

      // narrativeStyle — at least tone OR perspective preserved
      expect(
        lore.narrativeStyle?.tone || lore.narrativeStyle?.perspective,
        `bookLore.narrativeStyle should carry at least tone or perspective`,
      ).toBeTruthy();

      // Themes — hook.themes propagated
      expect(lore.themes.length, 'bookLore.themes non-empty').toBeGreaterThan(0);

      // Characters — both seed entities surface with full persona
      expect(
        lore.characters.length,
        'bookLore.characters should include both seed entities',
      ).toBe(2);

      const protagonistLore = lore.characters.find((c) => c.id === seedProtagonistId);
      expect(protagonistLore, 'Marit in bookLore.characters').toBeTruthy();
      expect(protagonistLore!.isProtagonist, 'Marit.isProtagonist=true').toBe(true);
      expect(
        protagonistLore!.traits,
        'Marit.traits preserved from cnt_entities.data.persona.traits',
      ).toEqual(
        expect.arrayContaining(['neugierig', 'ungeduldig', 'mutig', 'mitfühlend']),
      );
      const protagonistSpeak =
        protagonistLore!.speakingStyle?.de ?? protagonistLore!.speakingStyle?.en ?? '';
      expect(
        protagonistSpeak.toLowerCase(),
        'Marit.speakingStyle preserved (single-locale, contains "schnell", "fragend" or "begeistert")',
      ).toMatch(/schnell|fragend|begeistert/);

      const sidekickLore = lore.characters.find(
        (c) => c.id === fixture.entityNameToId.get('Gundolf'),
      );
      expect(sidekickLore, 'Gundolf in bookLore.characters').toBeTruthy();
      expect(sidekickLore!.traits).toEqual(
        expect.arrayContaining(['gründlich', 'brummig', 'hilfsbereit', 'vorsichtig']),
      );

      // SectionContexts — all 5 frozen into the skeleton with structured fields
      expect(lore.sectionContexts.length, 'all 5 sectionContexts in bookLore').toBe(5);
      for (const s of lore.sectionContexts) {
        expect(s.plotProgression.length, `sectionContexts[${s.id}].plotProgression non-empty`).toBeGreaterThan(0);
      }

      // narrativeFraming carried into the skeleton for play-turn consumption
      expect(
        lore.narrativeFraming,
        'bookLore.narrativeFraming carried from hook',
      ).toBe(firstHook.narrativeFraming);

      // ---- bookEntityId re-use in NPCs (cast prompt re-use anchor) ----
      const reusedEntityIds = skeleton.npcs
        .map((n) => n.bookEntityId)
        .filter((id): id is string => typeof id === 'string' && fixture.entityIds.includes(id));
      expect(
        reusedEntityIds.length,
        `at least one NPC re-uses a seeded entity bookEntityId ` +
          `(seeded: ${fixture.entityIds.join(',')}, ` +
          `got: ${skeleton.npcs.map((n) => n.bookEntityId ?? '-').join(',')})`,
      ).toBeGreaterThanOrEqual(1);

      // Final balance sanity
      const bal = await fetchBalance(ctx.testUserId);
      expect(bal.reserved_credits, 'all reservations released').toBe(0);

      console.log(
        `[adventure/prep+build] prep=${prepChildren.length}children, ` +
          `build=${(await loadPipelineChildren(buildPipelineId)).length}children, ` +
          `beats=${skeleton.beats.length}, npcs=${skeleton.npcs.length}, ` +
          `npc-reuse=${reusedEntityIds.length}, ` +
          `bookLore.characters=${lore.characters.length}, ` +
          `bookLore.sectionContexts=${lore.sectionContexts.length}, ` +
          `narrativeFraming=${lore.narrativeFraming}`,
      );
    } finally {
      await cleanup(fixture);
    }
  }, 600_000);
});
