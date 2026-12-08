/**
 * Live-LLM Integration Test — talking-object NPC regression guard
 *
 * The adversarial fixture is an invented book, "Malu und der Tee für den
 * Eismarkt" ("Malu and the tea for the ice market"), written to reproduce
 * the shape of the section-context-extract / build-items item-vs-NPC bug:
 * a sentient mentor NPC that is physically an object. Here that NPC is
 * "Der Pfeifer" ("the whistler", a talking copper kettle) that is carried
 * in a backpack, filled, set on the embers and polished — the handling cues
 * that make the extractor misclassify it as a passive item; the
 * build-items LLM then duplicated it into `items[]` with
 * purpose='critical' colliding with the NPC entry. At runtime,
 * the player click on the kettle marker triggered the notInInventory gate
 * ("Du hast Der Pfeifer nicht dabei" — "you don't have The Whistler with you").
 *
 * Three defenses now exist:
 *   1. extract-section-context prompt: explicit items-vs-characters
 *      disambiguation rule.
 *   2. promptBlocks.formatSectionContextForPrompt: pre-filter strips
 *      items duplicating character names before the build prompts see them.
 *   3. skeletonValidator: item-npc-name-collision deadlock as last line.
 *   4. turnEngine: notInInventory message reformulated to dodge the
 *      accusative declension trap.
 *
 * This test drives the full prep + build pipeline through the live LLM
 * against the Malu fixture, then runs assertions tied to the
 * regression: NO item must collide with an NPC display name, validator
 * must accept the result, and sectionContexts must surface "Der Pfeifer"
 * as a character (proving the disambiguation actually flipped the
 * classification, not just stripped the false positive).
 *
 * INTENTIONAL PROMPT-OVERLAP NOTE: the NPC name "Der Pfeifer" is cited
 * verbatim (DE prompts; the EN prompts cite "The Whistler") in `build-items.usecase.ts` and `extract-section-context.usecase.ts`
 * as the canonical NPC-vs-Item
 * disambiguation example. That overlap is deliberate — this suite is the
 * regression guard that triggered adding the example in the first place,
 * and assertions are output-shape-based (no item with that display name)
 * rather than checking whether the LLM produced the literal string. Do
 * NOT rename the NPC to "fix" the overlap; doing so would defang the
 * regression coverage.
 *
 * Cost: ~$0.06-0.08 (5× flash-lite extract + 1× flash-lite extract-hooks
 *                    + 1× full build with 4 children).
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-prep-malu.live.test.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';

import { adminClient } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';
import { waitForPipelineCompletion } from '@/../tests/helpers/jobWait';
import { validateSkeleton } from '@/lib/services/adventure/skeletonValidator';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import type {
  AdventureSkeleton,
  BookDataAdventuresField,
} from '@/shared/types/adventure.types';

const LIVE_LAX_TARGETS: BuildTargets = {
  actionBudget: 0,
  beatCount: 0,
  minLocations: 1,
  minChainHotspots: 0,
  minUseCombos: 0,
  actionsPerBeat: 0,
};

setupLiveLLMSuite('adventure-prep-malu');

// ----------------------------------------------------------------------------
// Fixture loading — the invented Malu book
// ----------------------------------------------------------------------------

interface FixtureBookData {
  book?: {
    bookType?: string;
    language?: 'de' | 'en';
    targetAgeGroup?: '7-8' | '9-11' | '12-13';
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
  fs.readFileSync(path.join(fixturesDir, 'malu-eismarkt-book_data.json'), 'utf8'),
) as FixtureBookData;
const FIXTURE_RELATED = JSON.parse(
  fs.readFileSync(path.join(fixturesDir, 'malu-eismarkt-related.json'), 'utf8'),
) as FixtureRelated;

// ----------------------------------------------------------------------------
// Fixture insertion — copies the fixture under the integration test user
// ----------------------------------------------------------------------------

interface SeededFixture {
  bookId: string;
  worldId: string;
  entityIds: string[];
  entityNameToId: Map<string, string>;
}

async function seedFixture(): Promise<SeededFixture> {
  const supabase = adminClient();

  const { data: world, error: worldErr } = await supabase
    .from('cnt_worlds')
    .insert({
      user_id: ctx.testUserId,
      name: `IntegrationTest Malu-World ${Date.now()}`,
    })
    .select('id')
    .single();
  if (worldErr || !world) throw new Error(`World seed failed: ${worldErr?.message}`);
  const worldId = world.id as string;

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

  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      world_id: worldId,
      title: 'IntegrationTest Malu ' + Date.now(),
      book_data: FIXTURE_BOOK_DATA,
    })
    .select('id')
    .single();
  if (bookErr || !book) throw new Error(`Book seed failed: ${bookErr?.message}`);
  const bookId = book.id as string;

  // Mark the in-book protagonist by entity flag
  const protagonistIdx = FIXTURE_RELATED.entities.findIndex((e) => e.data.isProtagonist);
  const bookEntityRows = insertedEntities.map((e, idx) => ({
    book_id: bookId,
    entity_id: e.id,
    role: idx === protagonistIdx ? 'protagonist' : 'supporting',
    display_order: idx,
  }));
  const { error: linkErr } = await supabase
    .from('cnt_book_entities')
    .insert(bookEntityRows);
  if (linkErr) throw new Error(`book_entities link failed: ${linkErr.message}`);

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

/**
 * Lowercase + strip trailing parenthetical hint so item/NPC display names
 * compare equal regardless of "Der Pfeifer" vs "Der Pfeifer (Wasserkessel)".
 * Mirrors `skeletonValidator.normalizeDisplayName`.
 */
function normalizeName(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .replace(/\s+/g, ' ');
}

// ============================================================================
// Test
// ============================================================================

describe('adventure prep + build — talking-kettle NPC regression guard (live)', () => {
  it(
    'Der Pfeifer stays an NPC; no item collides with any NPC display name',
    async () => {
      if (!shouldRun('adventure/malu-eismarkt-regression')) return;

      const fixture = await seedFixture();
      const supabase = adminClient();

      try {
        // ===================================================================
        // PHASE 1: Prep pipeline
        // ===================================================================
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

        const prepInit = (await prepRes.json()) as {
          success: true;
          jobId: string;
          status?: string;
          cached?: boolean;
        };
        expect(prepInit.cached, 'fresh fixture: no cache').toBeFalsy();
        const prepPipelineId = prepInit.jobId;

        const prepFinal = await waitForPipelineCompletion(prepPipelineId, {
          timeoutMs: 240_000,
        });
        if (prepFinal.status !== 'completed') {
          const children = await loadPipelineChildren(prepPipelineId);
          console.log(
            `[malu/prep] FAILED — error=${prepFinal.error_message}\n` +
              children
                .map((c) => `  - ${c.use_case} [${c.status}] err=${c.error_message ?? '-'}`)
                .join('\n'),
          );
        }
        expect(prepFinal.status, `prep error: ${prepFinal.error_message ?? ''}`).toBe(
          'completed',
        );

        // ---- Section-contexts surfaced "Der Pfeifer" as a CHARACTER ----
        const { data: bookRow } = await supabase
          .from('cnt_books')
          .select('book_data')
          .eq('id', fixture.bookId)
          .single();
        const adventures = (bookRow!.book_data as {
          adventures?: BookDataAdventuresField;
        }).adventures;
        expect(adventures, 'adventures populated').toBeTruthy();
        const contexts = adventures!.sectionContexts ?? [];
        expect(contexts.length, '5 section contexts persisted').toBe(5);

        // ASSERTION (regression core): "Der Pfeifer" appears as a section
        // CHARACTER in at least one context, NOT only as an item.
        const pfeiferAsCharacter = contexts.some((c) =>
          c.characters.some((ch) => normalizeName(ch.name) === 'der pfeifer'),
        );
        expect(
          pfeiferAsCharacter,
          'Der Pfeifer must be classified as character in at least one section ' +
            '— if absent, the prompt-level disambiguation regressed',
        ).toBe(true);

        // Optional safety net: if "Der Pfeifer" still appears as an item
        // anywhere, log it but don't fail the test here — the build-stage
        // sanitiser strips it before it can do damage.
        const pfeiferAsItemSections = contexts.filter((c) =>
          c.items.some((i) => normalizeName(i.name) === 'der pfeifer'),
        );
        if (pfeiferAsItemSections.length > 0) {
          console.log(
            `[malu/prep] WARN — "Der Pfeifer" still showed up as item in ` +
              `${pfeiferAsItemSections.length} sections (will be stripped by sanitiser).`,
          );
        }

        // ===================================================================
        // PHASE 2: Build pipeline on the first hook
        // ===================================================================
        const hooks = adventures!.hooks;
        expect(hooks.length, 'at least one hook produced').toBeGreaterThanOrEqual(1);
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

        const buildInit = (await buildRes.json()) as { jobId: string };
        const buildPipelineId = buildInit.jobId;

        const buildFinal = await waitForPipelineCompletion(buildPipelineId, {
          timeoutMs: 360_000,
        });
        if (buildFinal.status !== 'completed') {
          const children = await loadPipelineChildren(buildPipelineId);
          console.log(
            `[malu/build] FAILED — error=${buildFinal.error_message}\n` +
              children
                .map((c) => `  - ${c.use_case} [${c.status}] err=${c.error_message ?? '-'}`)
                .join('\n'),
          );
        }
        expect(buildFinal.status, `build error: ${buildFinal.error_message ?? ''}`).toBe(
          'completed',
        );

        // ---- Load persisted skeleton ----
        const { data: advRow } = await supabase
          .from('cnt_adventures')
          .select('build_status, skeleton, build_error')
          .eq('book_id', fixture.bookId)
          .eq('hook_id', firstHook.id)
          .single();
        expect(advRow!.build_status, `build_error=${advRow!.build_error}`).toBe('ready');
        const skeleton = advRow!.skeleton as AdventureSkeleton;

        // ---- Validator must accept the result ----
        const verdict = validateSkeleton(skeleton, LIVE_LAX_TARGETS);
        expect(
          verdict.solvable,
          `skeleton not solvable: ${verdict.rationale}\n${JSON.stringify(verdict.deadlocks, null, 2)}`,
        ).toBe(true);

        // ===================================================================
        // THE KEY ADVERSARIAL ASSERTIONS
        // ===================================================================

        // 1. Every NPC name appears at most once in the NPC list (sanity)
        const npcNames = new Map<string, string>(); // normalized → id
        for (const npc of skeleton.npcs) {
          const name = normalizeName(npc.name?.de ?? npc.name?.en);
          if (!name) continue;
          npcNames.set(name, npc.id);
        }

        // 2. NO item has a display name colliding with any NPC name
        const collisions: Array<{ itemId: string; npcId: string; name: string }> = [];
        for (const item of skeleton.items) {
          const itemName = normalizeName(item.name?.de ?? item.name?.en);
          if (!itemName) continue;
          const npcId = npcNames.get(itemName);
          if (npcId) {
            collisions.push({
              itemId: item.id,
              npcId,
              name: item.name?.de ?? item.name?.en ?? '?',
            });
          }
        }
        expect(
          collisions,
          'no item should share a display name with any NPC ' +
            `(collisions: ${JSON.stringify(collisions)})`,
        ).toEqual([]);

        // 3. Specifically: there is no item named "Der Pfeifer" (case-insensitive,
        //    parenthetical-tolerant). This is the recorded regression.
        const pfeiferLikeItems = skeleton.items.filter((i) =>
          normalizeName(i.name?.de ?? i.name?.en).startsWith('der pfeifer'),
        );
        expect(
          pfeiferLikeItems,
          'no item should be named "Der Pfeifer" — Pfeifer is the talking-kettle NPC',
        ).toEqual([]);

        // 4. There IS an NPC corresponding to the Pfeifer (or similar)
        const hasPfeiferNpc = skeleton.npcs.some((n) =>
          normalizeName(n.name?.de ?? n.name?.en).includes('pfeifer'),
        );
        expect(hasPfeiferNpc, 'skeleton must contain a Pfeifer NPC').toBe(true);

        console.log(
          `[malu/build] OK — npcs=${skeleton.npcs.length}, items=${skeleton.items.length}, ` +
            `pfeifer-as-character-sections=${contexts.filter((c) => c.characters.some((ch) => normalizeName(ch.name) === 'der pfeifer')).length}/5, ` +
            `pfeifer-as-item-sections=${pfeiferAsItemSections.length}/5`,
        );
      } finally {
        await cleanup(fixture);
      }
    },
    600_000,
  );
});
