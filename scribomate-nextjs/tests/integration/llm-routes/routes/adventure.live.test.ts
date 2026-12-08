/**
 * Live-LLM Integration Test — Adventure Build Pipeline (end-to-end)
 *
 * Drives `/api/adventure/build/initiate` through the full pipeline:
 *   build-beats → build-cast → build-map → build-items → build-interactables
 *   → build-self → code-validator → persist.
 *
 * Two coverage levels in this file:
 *
 *   LITE  (~$0.013, 60s) — minimal happy path. targetAgeGroup '7-8',
 *     lengthBias 'short' (3-5 beats), 2 sections, no pre-seeded entities.
 *     Goal: regression smoke-test on every commit.
 *
 *   ADVANCED (~$0.04-0.07, 90-180s) — full complexity. targetAgeGroup
 *     '12-13', lengthBias 'long' (6-9 beats), 3 prose-rich sections,
 *     2 pre-seeded cnt_entities so the world pass can re-use bookEntityIds.
 *     Adds skeleton-quality assertions: multilingual coverage, COMBAT-beat
 *     correctness, item purpose variety, engine-readiness via
 *     createInitialSessionState.
 *
 * Both share the same end-to-end invariants:
 *   - HTTP 200 + jobId, pipeline reaches `completed`
 *   - 3-12 children (advanced may retry full passes), all completed
 *   - Σ children.credits_actual ≤ reserved
 *   - bookId propagated to every child
 *   - cnt_adventures row: build_status='ready', skeleton non-null
 *   - validateSkeleton(skeleton, LIVE_LAX_TARGETS).solvable === true (sharp validator check)
 *   - reservation released
 *
 * Run both:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure.live.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';

import { adminClient, fetchBalance } from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';
import { waitForPipelineCompletion } from '@/../tests/helpers/jobWait';
import { validateSkeleton } from '@/lib/services/adventure/skeletonValidator';
import { deriveTargets, type BuildTargets } from '@/lib/services/adventure/sizing';

// Permissive targets — used for the "solvability + structure" half of each
// test. Strips the wall-clock playtime floors so the assertion isolates
// solvability bugs from quantity-floor bugs.
const LIVE_LAX_TARGETS: BuildTargets = {
  actionBudget: 0,
  beatCount: 0,
  minLocations: 1,
  minChainHotspots: 0,
  minUseCombos: 0,
  actionsPerBeat: 0,
};

/**
 * Defense-in-depth: also assert against the REAL pipeline targets the
 * orchestrator used (deriveTargets(naturalSize, ageGroup)). If the build
 * marked `build_status='ready'`, the validator already verified these
 * floors — but asserting them here too means a future Code change that
 * accidentally relaxes the pipeline-side check still trips the test.
 *
 * All test fixtures set `hook.naturalSize: 'standard'` explicitly, so the
 * targets here mirror what the orchestrator computes for the live build.
 * (Earlier this comment claimed an `hookWithDefaults` fallback in the
 * orchestrator — that fallback never existed; missing `naturalSize`
 * actually produced NaN targets and silently under-built adventures.
 * The orchestrator now has a defensive `?? 'standard'` fallback plus a
 * warn-log, and `deriveTargets` hard-throws on invalid inputs.)
 */
function assertPlaytimeFloors(
  skeleton: AdventureSkeleton,
  ageGroup: '7-8' | '9-11' | '12-13',
  label: string,
): void {
  const realTargets = deriveTargets('standard', ageGroup);
  const verdict = validateSkeleton(skeleton, realTargets);
  expect(
    verdict.solvable,
    `[${label}] skeleton fails playtime-floor validation: ${verdict.rationale}\n` +
      `Targets: ${JSON.stringify(realTargets)}\n` +
      `Deadlocks: ${JSON.stringify(verdict.deadlocks, null, 2)}`,
  ).toBe(true);

  // Sum of useCombinations adventure-wide (interactables + playerSelf).
  // Mirrors the validator's calculation in skeletonValidator.ts so failures
  // here surface the same number.
  const totalUseCombos =
    skeleton.locations.reduce(
      (sum, loc) =>
        sum +
        loc.interactables.reduce(
          (s, ix) =>
            s + (ix.useCombinations ? Object.keys(ix.useCombinations).length : 0),
          0,
        ),
      0,
    ) +
    (skeleton.playerSelf.useCombinations
      ? Object.keys(skeleton.playerSelf.useCombinations).length
      : 0);

  const chainHotspotCount = skeleton.locations.reduce(
    (sum, loc) => sum + loc.interactables.filter((ix) => ix.tier === 'chain').length,
    0,
  );

  // Explicit floor asserts give a precise error message when a future
  // sizing.ts bump silently makes adventures unbuildable.
  //
  // The floors apply the same `floor(target × 0.9)` buffer the validator
  // uses (see skeletonValidator.ts `bufferedFloor`). Without the buffer,
  // these test floors would be STRICTER than the actual pipeline gate —
  // turning routine LLM sampling jitter (±2 hotspots) into red E2E runs
  // even when the Validator + Walkthrough accept the build cleanly.
  const bufferedFloor = (target: number): number =>
    Math.max(0, Math.floor(target * 0.9));
  expect(
    skeleton.locations.length,
    `[${label}] locations: have ${skeleton.locations.length}, need ≥${bufferedFloor(realTargets.minLocations)} (target ${realTargets.minLocations})`,
  ).toBeGreaterThanOrEqual(bufferedFloor(realTargets.minLocations));
  expect(
    chainHotspotCount,
    `[${label}] chain hotspots: have ${chainHotspotCount}, need ≥${bufferedFloor(realTargets.minChainHotspots)} (target ${realTargets.minChainHotspots})`,
  ).toBeGreaterThanOrEqual(bufferedFloor(realTargets.minChainHotspots));
  expect(
    totalUseCombos,
    `[${label}] useCombinations adventure-wide: have ${totalUseCombos}, need ≥${bufferedFloor(realTargets.minUseCombos)} (target ${realTargets.minUseCombos})`,
  ).toBeGreaterThanOrEqual(bufferedFloor(realTargets.minUseCombos));
  // beats: exact count, not floor — pipeline targets a specific number.
  expect(
    skeleton.beats.length,
    `[${label}] beat count: have ${skeleton.beats.length}, want ${realTargets.beatCount}`,
  ).toBe(realTargets.beatCount);
}
import { processTurn } from '@/lib/services/adventure/turnEngine';
import {
  createInitialSessionState,
  PLAYER_SELF_TARGET_ID,
} from '@/shared/types/adventure.types';
import type { AdventureSkeleton, CombatBeat } from '@/shared/types/adventure.types';

setupLiveLLMSuite('adventure-build');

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
    .select('id, use_case, status, credits_actual, error_message, book_id')
    .eq('pipeline_id', pipelineId);
  return { pipeline: pipeline as PipelineRow, children: (children ?? []) as ChildRow[] };
}

/**
 * Create a book that is eligible for adventure build:
 *   - targetAgeGroup '7-8' (lowest eligible tier — 3-5 beats keep cost low)
 *   - book_data.adventures.hooks[] with one playable hook
 *   - 2 cnt_book_sections for excerpts
 *
 * Returns the created bookId + the hookId to build against.
 */
async function createAdventureFixture(): Promise<{ bookId: string; hookId: string }> {
  const supabase = adminClient();
  const hookId = `hook_test_${Date.now()}`;

  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: `IntegrationTest Adventure ${Date.now()}`,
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
                en: 'Wanda enters the Echo Forest where trees echo the visitors\' deepest thoughts. She must navigate the thicket and overcome a shadowy guardian.',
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
              naturalSize: 'standard',
              sourceSectionIds: [],
              playerArchetype: {
                de: 'Ein mutiges Mädchen, das ihren Ängsten ins Auge sieht.',
                en: 'A brave girl ready to face her fears.',
              },
            },
          ],
        },
      },
    })
    .select('id')
    .single();

  if (bookErr || !book) {
    throw new Error(`Failed to create adventure test book: ${bookErr?.message}`);
  }
  const bookId = book.id as string;

  // Two sections for build to pull excerpts from. sourceSectionIds is empty
  // so the orchestrator falls back to "first 5 sections by section_order".
  // cnt_book_sections has no user_id column — ownership is inherited via
  // book_id → cnt_books.user_id (enforced through RLS / FK).
  const sections = [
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
  ];
  const { error: secErr } = await supabase.from('cnt_book_sections').insert(sections);
  if (secErr) throw new Error(`Failed to seed sections: ${secErr.message}`);

  return { bookId, hookId };
}

async function cleanupAdventureFixture(
  bookId: string,
  options: { worldId?: string; entityIds?: string[] } = {},
): Promise<void> {
  const supabase = adminClient();
  // Sessions FK to cnt_adventures.id, not cnt_books.id — resolve via lookup.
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
  if (options.entityIds?.length) {
    await supabase.from('cnt_entities').delete().in('id', options.entityIds);
  }
  if (options.worldId) {
    await supabase.from('cnt_worlds').delete().eq('id', options.worldId);
  }
}

describe('adventure build pipeline (live, end-to-end) — LITE', () => {
  it('builds a solvable skeleton (7-8y, short, 2 sections, no entities)', async () => {
    if (!shouldRun('adventure/build LITE')) return;

    const { bookId, hookId } = await createAdventureFixture();
    const supabase = adminClient();

    try {
      const { POST } = await import('@/app/api/adventure/build/initiate/route');
      const res = await POST(
        new NextRequest('http://localhost/api/adventure/build/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId,
            hookId,
            lengthBias: 'short', // smallest beat-count for cost + time
          }),
        }),
      );
      expect(res.status, 'initiate should return 200').toBe(200);

      const init = (await res.json()) as {
        success: boolean;
        jobId: string;
        status: string;
        estimatedCredits: number;
      };
      expect(init.success).toBe(true);
      expect(init.jobId).toBeTruthy();
      expect(init.status).toBe('pending');
      expect(init.estimatedCredits).toBeGreaterThan(0);

      const pipelineId = init.jobId;
      const reserved = init.estimatedCredits;

      // Generous timeout — worst case is 3 actions retries + flash-preview
      // build-world reasoning (~30-90s typical, up to 5 min worst-case).
      const finalPipeline = await waitForPipelineCompletion(pipelineId, {
        timeoutMs: 360_000,
      });

      // On failure: dump children so the diagnosis is in the test output.
      if (finalPipeline.status !== 'completed') {
        const debug = await loadPipelineWithChildren(pipelineId);
        console.log(
          `[adventure/build] FAILED — pipelineId=${pipelineId} reserved=${reserved} ` +
            `error=${finalPipeline.error_message}`,
        );
        console.log(
          `[adventure/build] children spawned: ${debug.children.length}\n` +
            debug.children
              .map(
                (c) =>
                  `  - ${c.use_case} [${c.status}] actual=${c.credits_actual ?? '?'} ` +
                  `err=${c.error_message ?? '-'}`,
              )
              .join('\n'),
        );
      }
      expect(
        finalPipeline.status,
        `pipeline error: ${finalPipeline.error_message ?? ''}`,
      ).toBe('completed');

      const { pipeline, children } = await loadPipelineWithChildren(pipelineId);

      // Happy path: 6 children (beats, cast, map, items, interactables, self).
      // With retries: up to 12 — every retry can re-roll items + inter + self
      // (3 additional spawns), or the whole pipeline on a beats-phase deadlock
      // (+6 more). Cap conservatively to catch runaway spawning.
      expect(
        children.length,
        'pipeline must spawn 6 children minimum: beats + cast + map + items + interactables + self',
      ).toBeGreaterThanOrEqual(6);
      expect(
        children.length,
        'pipeline should not exceed 2 × 6 = 12 children (1 + MAX_RETRIES=1)',
      ).toBeLessThanOrEqual(12);

      for (const child of children) {
        expect(
          child.status,
          `child ${child.use_case}: ${child.error_message ?? ''}`,
        ).toBe('completed');
        expect(
          child.book_id,
          `child ${child.use_case} should inherit book_id=${bookId} from pipeline (got ${child.book_id ?? 'null'})`,
        ).toBe(bookId);
      }

      // Use-case coverage: at least one of each pass
      const useCases = new Set(children.map((c) => c.use_case));
      expect(useCases.has('adventure-build-beats'), 'beats pass ran').toBe(true);
      expect(useCases.has('adventure-build-cast'), 'cast pass ran').toBe(true);
      expect(useCases.has('adventure-build-map'), 'map pass ran').toBe(true);
      expect(useCases.has('adventure-build-items'), 'items pass ran').toBe(true);
      expect(useCases.has('adventure-build-interactables'), 'interactables pass ran').toBe(true);
      expect(useCases.has('adventure-build-self'), 'self pass ran').toBe(true);
      // Critical: validate pass is GONE — runs in code, not as a child job.
      expect(
        useCases.has('adventure-validate-skeleton'),
        'validate should NOT spawn an LLM child anymore (code-validator)',
      ).toBe(false);
      // Legacy: build-actions is GONE since the 2026-05-14 split into
      // items/interactables/self.
      expect(
        useCases.has('adventure-build-actions'),
        'build-actions is replaced by build-items + build-interactables + build-self',
      ).toBe(false);

      const childrenSum = children.reduce((acc, c) => acc + (c.credits_actual ?? 0), 0);
      expect(childrenSum, 'children sum must fit in reservation').toBeLessThanOrEqual(reserved);

      // Reservation released
      const balanceAfter = await fetchBalance(ctx.testUserId);
      expect(balanceAfter.reserved_credits, 'reserved must reset to 0').toBe(0);

      // ---- Domain: cnt_adventures row populated ----
      const { data: advRow, error: advErr } = await supabase
        .from('cnt_adventures')
        .select('id, book_id, hook_id, build_status, skeleton, build_error')
        .eq('book_id', bookId)
        .eq('hook_id', hookId)
        .single();

      expect(advErr, `cnt_adventures row missing: ${advErr?.message}`).toBeFalsy();
      expect(advRow).toBeTruthy();
      expect(advRow!.build_status, `build_status=${advRow!.build_status}, error=${advRow!.build_error}`).toBe('ready');
      expect(advRow!.skeleton, 'skeleton must be persisted').toBeTruthy();

      // ---- THE KEY ASSERTION: code-validator accepts the persisted skeleton ----
      const skeleton = advRow!.skeleton as AdventureSkeleton;
      const validatorVerdict = validateSkeleton(skeleton, LIVE_LAX_TARGETS);
      expect(
        validatorVerdict.solvable,
        `skeleton is not solvable per code-validator: ${validatorVerdict.rationale}\n` +
          `Deadlocks: ${JSON.stringify(validatorVerdict.deadlocks, null, 2)}`,
      ).toBe(true);

      // Playtime-floor assert: validates beat count, minLocations,
      // minChainHotspots, minUseCombos against the real pipeline targets
      // (deriveTargets('standard', '7-8')). The build pipeline already
      // enforces this — these asserts catch a future relaxation regression.
      assertPlaytimeFloors(skeleton, '7-8', 'LITE');

      // Shape sanity (avoids silently accepting an empty skeleton)
      expect(skeleton.npcs.length, 'npcs present').toBeGreaterThanOrEqual(1);
      expect(skeleton.startLocationId).toBeTruthy();
      expect(skeleton.startBeatId).toBe(skeleton.beats[0].id);

      // BeatCompletionTrigger contract: every beat carries a structured
      // completion predicate (engine-authoritative). Validates the LLM
      // produced + Pass 3 materialised the trigger references.
      for (const b of skeleton.beats) {
        expect(
          b.completion,
          `beat ${b.id} (${b.type}) must have a completion trigger`,
        ).toBeTruthy();
        expect(typeof (b.completion as { kind?: string }).kind).toBe('string');
      }

      console.log(
        `[adventure/build] reserved=${reserved}, childrenSum=${childrenSum}, ` +
          `children=${children.length} (use_cases=${[...useCases].join(',')}), ` +
          `beats=${skeleton.beats.length}, npcs=${skeleton.npcs.length}, ` +
          `locations=${skeleton.locations.length}, items=${skeleton.items.length}`,
      );
    } finally {
      await cleanupAdventureFixture(bookId);
    }
  }, 420_000);
});

// ============================================================================
// ADVANCED — full complexity, multi-language coverage, engine-readiness
// ============================================================================

interface AdvancedFixture {
  bookId: string;
  hookId: string;
  worldId: string;
  entityIds: string[];
  /** entity-id → name (used to verify bookEntityId re-use). */
  entityNames: Map<string, string>;
}

/**
 * Larger fixture for the advanced test:
 *   - targetAgeGroup '12-13' → BEAT_COUNT_RANGE 6-9
 *   - 3 prose-rich sections (more excerpt content for build-world)
 *   - 2 pre-seeded character entities so build-world can re-use bookEntityIds
 *   - hook with rich centralConflict + themes + winConditionDraft
 */
async function createAdvancedAdventureFixture(): Promise<AdvancedFixture> {
  const supabase = adminClient();
  const hookId = `hook_advanced_${Date.now()}`;

  // World (cnt_entities.world_id is NOT NULL)
  const { data: world, error: worldErr } = await supabase
    .from('cnt_worlds')
    .insert({
      user_id: ctx.testUserId,
      name: `IntegrationTest Adventure World ${Date.now()}`,
    })
    .select('id')
    .single();
  if (worldErr || !world) throw new Error(`World seed failed: ${worldErr?.message}`);
  const worldId = world.id as string;

  // Two pre-seeded character entities. build-world receives these via
  // loadBookCharacterDetails and may re-use them as NPCs (bookEntityId set).
  const characters = [
    {
      user_id: ctx.testUserId,
      world_id: worldId,
      entity_type: 'character',
      name: 'Mira Sturmherz',
      description:
        'Dreizehnjährige Erbin eines Sternenforschers, scharfsinnig und impulsiv. Trägt das Astrolabium ihrer Mutter.',
      data: { isProtagonist: true, gender: 'female', species: 'Mensch' },
    },
    {
      user_id: ctx.testUserId,
      world_id: worldId,
      entity_type: 'character',
      name: 'Kapitän Holm',
      description:
        'Ein melancholischer Schmuggler mit goldenem Ohrring und einem Krähen-Vertrauten. Kennt jeden Weg durch das Nordmeer.',
      data: { isProtagonist: false, gender: 'male', species: 'Mensch', role: 'Mentor' },
    },
  ];
  const { data: insertedEntities, error: entErr } = await supabase
    .from('cnt_entities')
    .insert(characters)
    .select('id, name');
  if (entErr || !insertedEntities)
    throw new Error(`Entity seed failed: ${entErr?.message}`);
  const entityIds = insertedEntities.map((e) => e.id as string);
  const entityNames = new Map<string, string>(
    insertedEntities.map((e) => [e.id as string, e.name as string]),
  );

  // Book with rich book_data + adventures.hooks[0]
  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      world_id: worldId,
      title: `IntegrationTest Advanced Adventure ${Date.now()}`,
      book_data: {
        book: {
          bookType: 'childrens_book',
          bookLanguage: 'de',
          language: 'de',
          targetAgeGroup: '12-13',
          title: 'Mira und das Sternenkompass',
          genre: { name: 'Mystery-Adventure', description: 'Nautisches Rätselabenteuer' },
          mainCharacter: { name: 'Mira Sturmherz', description: 'Scharfsinnige Heldin' },
        },
        adventures: {
          isPlayable: true,
          extractedAt: new Date().toISOString(),
          hooks: [
            {
              id: hookId,
              title: { de: 'Das Vermächtnis des Sternenkompasses', en: 'The Star-Compass Legacy' },
              pitch: {
                de: 'Mira muss das verschollene Sternenkompass ihrer Mutter wiederfinden, bevor die Eis-Söldner es einsetzen, um das Nordmeer zu beherrschen.',
                en: 'Mira must recover her mother\'s lost star-compass before the Ice Mercenaries use it to dominate the northern seas.',
              },
              summary: {
                de: 'Mira erbt ein verschlüsseltes Tagebuch ihrer verstorbenen Mutter. Drei Hinweise führen sie über drei Inseln zum Sternenkompass: einem Astrolabium, das durch Sternenkonstellationen Wege durch tödliche Strudel weist. Doch Kapitän Holm, ihr Verbündeter, hat seine eigene düstere Geschichte mit dem Artefakt — und die Eis-Söldner sind ihnen auf den Fersen. Im Showdown muss Mira nicht nur den Wächter der Sternenwarte besiegen, sondern auch entscheiden, ob sie Holm vertraut.',
                en: 'Mira inherits an encrypted journal from her deceased mother. Three clues lead her across three islands to the star-compass: an astrolabe that reads constellations to navigate deadly maelstroms. But Captain Holm, her ally, has a dark history with the artifact — and the Ice Mercenaries are closing in. At the showdown, Mira must defeat the Warden of the Observatory AND decide whether to trust Holm.',
              },
              protagonistEntityId: entityIds[0],
              mainCharacterEntityIds: entityIds,
              keyLocationHints: ['Hafen von Eisruh', 'Insel der Möwenstimmen', 'Sternwarte am Nordkliff'],
              winConditionDraft:
                'Mira besitzt das Sternenkompass und hat den Wächter der Sternenwarte besiegt.',
              failConditionHint: 'Die Eis-Söldner erbeuten das Sternenkompass.',
              centralConflict:
                'Mira muss das Sternenkompass bergen, bevor die Eis-Söldner es einsetzen. Holms Loyalität ist unsicher — vertraut sie ihm zu Unrecht, scheitert sie.',
              tone: 'mysterious',
              themes: ['Vertrauen', 'Erbe', 'Mut zur Wahrheit', 'Loyalität'],
              estimatedDifficulty: 4,
              estimatedBeatCount: 7,
              naturalSize: 'standard',
              sourceSectionIds: [],
              playerArchetype: {
                de: 'Eine scharfsinnige Erbin zwischen Trauer und Pflicht.',
                en: 'A sharp-witted heir torn between grief and duty.',
              },
              internalArcHint:
                'Mira lernt, ihrer eigenen Wahrnehmung zu vertrauen, statt blind den Worten anderer zu folgen.',
            },
          ],
        },
      },
    })
    .select('id')
    .single();
  if (bookErr || !book) {
    throw new Error(`Book seed failed: ${bookErr?.message}`);
  }
  const bookId = book.id as string;

  // Link entities to book (cnt_book_entities)
  await supabase.from('cnt_book_entities').insert(
    entityIds.map((id, idx) => ({
      book_id: bookId,
      entity_id: id,
      role: idx === 0 ? 'protagonist' : 'supporting',
      display_order: idx,
    })),
  );

  // Three prose-rich sections — Build pulls excerpts from these
  const sections = [
    {
      book_id: bookId,
      name: 'Das verschlüsselte Tagebuch',
      section_order: 1,
      selected_draft: {
        content:
          'Das Wachs der Kerze tropfte auf Miras zitternde Finger, als sie die letzte Seite umblätterte. Die Schrift ihrer Mutter — sieben Jahre tot — war in einer Sprache aus Sternzeichen verfasst, die nur Mira zu lesen verstand. "Wenn die Eismöwen rufen, geh nach Eisruh. Findus weiß den Weg." Sie schloss die Augen. Findus war der Name einer Krähe gewesen, und Krähen lebten lang.',
      },
    },
    {
      book_id: bookId,
      name: 'Kapitän Holm und die Eis-Söldner',
      section_order: 2,
      selected_draft: {
        content:
          'Der Hafen von Eisruh roch nach Teer und gefrorenem Fisch. Kapitän Holm wartete am Ende des Stegs, eine Krähe auf seiner Schulter. "Du bist Sturmherz\' Tochter", sagte er, und seine Stimme klang weder freundlich noch feindselig. "Deine Mutter schuldete mir eine Antwort. Du kannst sie liefern — oder verschwinden." Hinter ihnen näherten sich drei Männer mit weißen Umhängen, die Schwerter griffbereit.',
      },
    },
    {
      book_id: bookId,
      name: 'Der Wächter am Nordkliff',
      section_order: 3,
      selected_draft: {
        content:
          'Die Sternwarte stand am Rand des Nordkliffs wie ein versteinerter Wächter. Im Inneren schwebte das Astrolabium über einer Karte aus blauem Stein, doch zwischen Mira und dem Artefakt stand ER: ein Wesen aus Eis und Vergessen, das die Erinnerungen aller verschlang, die zu nah kamen. "Beweise mir, dass du es verdienst", flüsterte es, "oder vergiss alles, was du je warst."',
      },
    },
  ];
  const { error: secErr } = await supabase.from('cnt_book_sections').insert(sections);
  if (secErr) throw new Error(`Sections seed failed: ${secErr.message}`);

  return { bookId, hookId, worldId, entityIds, entityNames };
}

/**
 * Assert a LocaleString carries at least one non-empty locale.
 *
 * Post commit `5c291a62` the build pipeline emits single-locale output —
 * only the book's `language` key is filled. Both fixtures here use `de`,
 * so the de-key must be present; the en-key is optional.
 */
function assertLocaleComplete(value: unknown, path: string): void {
  expect(value, `${path} should be an object`).toBeTypeOf('object');
  const v = value as Record<string, unknown>;
  const hasDe = typeof v.de === 'string' && (v.de as string).length > 0;
  const hasEn = typeof v.en === 'string' && (v.en as string).length > 0;
  expect(
    hasDe || hasEn,
    `${path} must have at least one non-empty locale (got ${JSON.stringify(v)})`,
  ).toBe(true);
}

describe('adventure build pipeline (live, end-to-end) — ADVANCED', () => {
  it('full complexity: 12-13y/long, multilingual, COMBAT-correct, engine-ready', async () => {
    if (!shouldRun('adventure/build ADVANCED')) return;

    const fixture = await createAdvancedAdventureFixture();
    const supabase = adminClient();

    try {
      const { POST } = await import('@/app/api/adventure/build/initiate/route');
      const res = await POST(
        new NextRequest('http://localhost/api/adventure/build/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId: fixture.bookId,
            hookId: fixture.hookId,
            lengthBias: 'long', // maxes the BEAT_COUNT_RANGE → 9 beats at 12-13y
          }),
        }),
      );
      expect(res.status).toBe(200);

      const init = (await res.json()) as {
        success: boolean;
        jobId: string;
        status: string;
        estimatedCredits: number;
      };
      expect(init.success).toBe(true);
      const pipelineId = init.jobId;
      const reserved = init.estimatedCredits;

      // 6 minutes for the full beats+world+actions cycle with potential retries
      const finalPipeline = await waitForPipelineCompletion(pipelineId, {
        timeoutMs: 360_000,
      });

      if (finalPipeline.status !== 'completed') {
        const debug = await loadPipelineWithChildren(pipelineId);
        console.log(
          `[adventure/advanced] FAILED — pipelineId=${pipelineId} reserved=${reserved} ` +
            `error=${finalPipeline.error_message}`,
        );
        console.log(
          `[adventure/advanced] children: ${debug.children.length}\n` +
            debug.children
              .map(
                (c) =>
                  `  - ${c.use_case} [${c.status}] actual=${c.credits_actual ?? '?'} ` +
                  `err=${c.error_message ?? '-'}`,
              )
              .join('\n'),
        );
        // Pull cnt_adventures.build_error (structured) for diagnosis BEFORE
        // cleanup wipes it. Logged verbatim — JSON.parse if needed.
        const { data: advDebug } = await supabase
          .from('cnt_adventures')
          .select('build_status, build_error')
          .eq('book_id', fixture.bookId)
          .single();
        console.log(
          `[adventure/advanced] cnt_adventures: status=${advDebug?.build_status} ` +
            `build_error=${advDebug?.build_error ?? '-'}`,
        );
      }
      expect(
        finalPipeline.status,
        `pipeline error: ${finalPipeline.error_message ?? ''}`,
      ).toBe('completed');

      const { children } = await loadPipelineWithChildren(pipelineId);

      // Children: 3 happy-path, up to 9 with full re-rolls (3 beats + 3 world + 3 actions
      // when every retry hits a beats-phase deadlock). Each child completed.
      expect(children.length).toBeGreaterThanOrEqual(3);
      expect(children.length).toBeLessThanOrEqual(9);
      for (const child of children) {
        expect(child.status, `child ${child.use_case}: ${child.error_message ?? ''}`).toBe('completed');
        expect(child.book_id, `child ${child.use_case} inherits bookId`).toBe(fixture.bookId);
      }
      const childrenSum = children.reduce((acc, c) => acc + (c.credits_actual ?? 0), 0);
      expect(childrenSum).toBeLessThanOrEqual(reserved);

      const balanceAfter = await fetchBalance(ctx.testUserId);
      expect(balanceAfter.reserved_credits).toBe(0);

      // ---- Domain ----
      const { data: advRow } = await supabase
        .from('cnt_adventures')
        .select('id, build_status, skeleton, build_error')
        .eq('book_id', fixture.bookId)
        .eq('hook_id', fixture.hookId)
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

      // ---- Playtime-floor assert against real pipeline targets ----
      assertPlaytimeFloors(skeleton, '12-13', 'ADVANCED');

      // ---- Complexity: BEAT_COUNT_RANGE['12-13'] = {min: 6, max: 9} ----
      expect(skeleton.beats.length, 'beat count ≥ 6 for 12-13y/long').toBeGreaterThanOrEqual(6);
      expect(skeleton.beats.length, 'beat count ≤ 9').toBeLessThanOrEqual(9);

      // ---- COMBAT beat presence + correctness ----
      // A long adventure for 12-13y should include at least one COMBAT beat
      // (it's the dice-driven climax pattern). When present, all combat-required
      // fields must be set — the new discriminated-union schema enforces this
      // structurally, but we double-check end-to-end.
      const combatBeats = skeleton.beats.filter(
        (b): b is CombatBeat => b.type === 'COMBAT',
      );
      expect(combatBeats.length, 'at least one COMBAT beat in a long adventure').toBeGreaterThanOrEqual(1);
      for (const cb of combatBeats) {
        expect(cb.opponentNpcId, `COMBAT beat ${cb.id} needs opponentNpcId`).toBeTruthy();
        expect(['easy', 'medium', 'hard']).toContain(cb.difficulty);
        expect(cb.requiredSuccesses).toBeGreaterThanOrEqual(1);
        expect(cb.maxAttempts).toBeGreaterThanOrEqual(1);
        // Opponent must exist in npcs[] — already covered by code-validator's
        // combat-opponent-missing, but explicit here for clarity.
        expect(
          skeleton.npcs.some((n) => n.id === cb.opponentNpcId),
          `opponent ${cb.opponentNpcId} must exist in npcs[]`,
        ).toBe(true);
      }

      // ---- Multilingual coverage: DE + EN on every localeRecord ----
      assertLocaleComplete(skeleton.winCondition, 'skeleton.winCondition');
      assertLocaleComplete(skeleton.failCondition, 'skeleton.failCondition');
      for (const b of skeleton.beats) {
        assertLocaleComplete(b.title, `beat[${b.id}].title`);
        assertLocaleComplete(b.summary, `beat[${b.id}].summary`);
      }
      for (const n of skeleton.npcs) {
        assertLocaleComplete(n.name, `npc[${n.id}].name`);
        assertLocaleComplete(n.role, `npc[${n.id}].role`);
        assertLocaleComplete(n.dialogueHints, `npc[${n.id}].dialogueHints`);
      }
      for (const l of skeleton.locations) {
        assertLocaleComplete(l.name, `location[${l.id}].name`);
        assertLocaleComplete(l.description, `location[${l.id}].description`);
      }
      for (const i of skeleton.items) {
        assertLocaleComplete(i.name, `item[${i.id}].name`);
        assertLocaleComplete(i.description, `item[${i.id}].description`);
      }

      // ---- bookEntityId re-use: at least one NPC links to a seeded entity ----
      // build-world receives the seed entities and the prompt explicitly asks
      // for bookEntityId on matching characters. The LLM might use canonical
      // book-character IDs OR invent its own NPC IDs — what matters is that
      // AT LEAST ONE seeded entity id surfaces somewhere in the NPCs.
      const reusedEntityIds = skeleton.npcs
        .map((n) => n.bookEntityId)
        .filter((id): id is string => typeof id === 'string' && fixture.entityIds.includes(id));
      expect(
        reusedEntityIds.length,
        `at least one NPC should re-use a seeded bookEntityId (seeded: ${fixture.entityIds.join(',')}, ` +
          `got bookEntityIds: ${skeleton.npcs.map((n) => n.bookEntityId ?? '-').join(',')})`,
      ).toBeGreaterThanOrEqual(1);

      // ---- Items: at least one critical (drives solvability) ----
      const criticalItems = skeleton.items.filter((i) => i.purpose === 'critical');
      expect(criticalItems.length, 'at least one critical item').toBeGreaterThanOrEqual(1);

      // (Legacy: difficulty column removed from cnt_adventures schema; the
      // engine-side difficulty rating now lives entirely in skeleton.beats[]
      // per-beat dice fields.)

      // ---- Engine-readiness: createInitialSessionState must produce a usable state ----
      const initialState = createInitialSessionState(skeleton);
      expect(initialState.currentBeatId).toBe(skeleton.startBeatId);
      expect(initialState.currentLocationId).toBe(skeleton.startLocationId);
      expect(initialState.visitedLocations).toEqual([skeleton.startLocationId]);
      expect(initialState.inventory).toEqual([]);
      expect(initialState.stuckTurns).toBe(0);
      expect(initialState.currentMood).toBeTruthy();

      // ---- Start location must exist ----
      expect(
        skeleton.locations.some((l) => l.id === skeleton.startLocationId),
        'startLocationId must point at a real location',
      ).toBe(true);

      // ---- Beats are sequential integers, startBeatId is the first ----
      const beatIds = [...skeleton.beats.map((b) => b.id)].sort((a, b) => a - b);
      expect(beatIds[0]).toBe(skeleton.startBeatId);

      // ---- BeatCompletionTrigger: every beat has a structured predicate ----
      const triggerKinds = new Set<string>();
      for (const b of skeleton.beats) {
        expect(b.completion, `beat ${b.id} must have completion trigger`).toBeTruthy();
        const kind = (b.completion as { kind: string }).kind;
        expect(
          ['has-item', 'has-knowledge', 'visited-location', 'npc-status', 'combat-won', 'all-of', 'any-of'],
        ).toContain(kind);
        triggerKinds.add(kind);
      }

      console.log(
        `[adventure/advanced] reserved=${reserved}, childrenSum=${childrenSum}, ` +
          `children=${children.length}, ` +
          `beats=${skeleton.beats.length} (combat=${combatBeats.length}), ` +
          `npcs=${skeleton.npcs.length} (bookEntityReuse=${reusedEntityIds.length}), ` +
          `locations=${skeleton.locations.length}, ` +
          `items=${skeleton.items.length} (critical=${criticalItems.length}), ` +
          `triggerKinds=[${[...triggerKinds].join(',')}]`,
      );
    } finally {
      await cleanupAdventureFixture(fixture.bookId, {
        worldId: fixture.worldId,
        entityIds: fixture.entityIds,
      });
    }
  }, 540_000);
});

// ============================================================================
// SELF-CAPABLE — hook ships playerArchetype + internalArcHint,
// build-self must produce a playerSelf block, engine routes Self-LOOK
// through the canned-text path end-to-end.
//
// This complements LITE + ADVANCED (which intentionally omit playerArchetype
// to prove backward-compat). The fixture below mirrors LITE's shape but
// adds the two inner-arc fields so we can verify Phase-E end-to-end on the
// live LLM.
// ============================================================================

async function createSelfCapableAdventureFixture(): Promise<{
  bookId: string;
  hookId: string;
}> {
  const supabase = adminClient();
  const hookId = `hook_self_${Date.now()}`;

  const { data: book, error: bookErr } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: `IntegrationTest Self-Capable Adventure ${Date.now()}`,
      book_data: {
        book: {
          bookType: 'childrens_book',
          bookLanguage: 'de',
          language: 'de',
          targetAgeGroup: '9-11',
          title: 'Tom und die geflüsterte Mutprobe',
          genre: {
            name: 'Kinderabenteuer',
            description: 'Eine leise innere Reise mit kleinen Mutproben',
          },
          mainCharacter: {
            name: 'Tom',
            description: 'Ein scheuer Junge mit großem Herzen',
          },
        },
        adventures: {
          isPlayable: true,
          extractedAt: new Date().toISOString(),
          hooks: [
            {
              id: hookId,
              title: { de: 'Die Mutprobe am Steinkreis', en: 'The Trial at the Stone Circle' },
              pitch: {
                de: 'Tom muss seine Angst überwinden, um den verlorenen Hund seines Bruders zurückzuholen.',
                en: 'Tom must face his fear to bring back his brother\'s lost dog.',
              },
              summary: {
                de: 'Tom hat Angst vor dem Wald am Hügel, aber sein Hund Bello ist genau dort verschwunden. Während er ihn sucht, hört er innerlich immer wieder die Worte seiner Mutter — und muss lernen, sich selbst zu vertrauen, bevor er die letzte Klippe übersteigt.',
                en: "Tom is afraid of the forest on the hill, but his dog Bello went missing exactly there. As he searches, he keeps hearing his mother's words in his head — and must learn to trust himself before climbing the final cliff.",
              },
              protagonistEntityId: 'tom',
              mainCharacterEntityIds: ['tom'],
              keyLocationHints: ['Waldrand', 'Lichtung mit Steinkreis', 'Klippe'],
              winConditionDraft: 'Tom hat Bello gefunden und sich selbst überwunden.',
              failConditionHint: 'Die Nacht bricht herein, ohne dass Tom seine Angst übersteigt.',
              centralConflict:
                'Tom muss Bello retten, doch der Weg führt durch seine eigenen Ängste.',
              tone: 'peaceful',
              themes: ['Mut', 'Selbstvertrauen', 'Freundschaft'],
              estimatedDifficulty: 2,
              estimatedBeatCount: 5,
              naturalSize: 'standard',
              sourceSectionIds: [],
              // Phase E — explicit inner-arc framing. BUILD-actions reads
              // these fields and is expected to materialise a playerSelf
              // block (canned look + 1-3 talkSeeds + 0-2 dares).
              playerArchetype: {
                de: 'Ein scheuer Junge, der heimlich nach Mut sucht.',
                en: 'A shy boy quietly searching for courage.',
              },
              internalArcHint:
                'Tom lernt im Laufe der Quest, sich an Mamas Stimme zu erinnern und sich selbst herauszufordern.',
            },
          ],
        },
      },
    })
    .select('id')
    .single();

  if (bookErr || !book) {
    throw new Error(`Failed to create self-capable test book: ${bookErr?.message}`);
  }
  const bookId = book.id as string;

  // Two short, tonally-fitting sections so build-world has excerpts
  // matching the inner-arc framing.
  const sections = [
    {
      book_id: bookId,
      name: 'Bello ist weg',
      section_order: 1,
      selected_draft: {
        content:
          'Tom rief nach seinem Hund, doch der Wald antwortete nur mit Wind. Bello war nicht im Garten, nicht am Bach, nirgends. Tom schluckte. Der Wald oben am Hügel — das war der einzige Ort, an den er noch nicht geschaut hatte. Und der einzige, an den er sich nicht traute.',
      },
    },
    {
      book_id: bookId,
      name: 'Die Stimme der Mutter',
      section_order: 2,
      selected_draft: {
        content:
          '"Du bist mutiger, als du glaubst", hatte Mama immer gesagt. Tom legte die Hand auf den ersten Stein des Pfades. Sein Herz pochte laut. Aber Bello wartete dort oben, vielleicht. Und vielleicht reichte das.',
      },
    },
  ];
  const { error: secErr } = await supabase.from('cnt_book_sections').insert(sections);
  if (secErr) throw new Error(`Failed to seed sections: ${secErr.message}`);

  return { bookId, hookId };
}

describe('adventure build pipeline (live, end-to-end) — SELF-CAPABLE', () => {
  it('hook with playerArchetype → BUILD produces playerSelf, engine routes Self-LOOK end-to-end', async () => {
    if (!shouldRun('adventure/build SELF-CAPABLE')) return;

    const { bookId, hookId } = await createSelfCapableAdventureFixture();
    const supabase = adminClient();

    try {
      const { POST } = await import('@/app/api/adventure/build/initiate/route');
      const res = await POST(
        new NextRequest('http://localhost/api/adventure/build/initiate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            bookId,
            hookId,
            lengthBias: 'standard',
          }),
        }),
      );
      expect(res.status).toBe(200);

      const init = (await res.json()) as {
        success: boolean;
        jobId: string;
        estimatedCredits: number;
      };
      expect(init.success).toBe(true);
      const pipelineId = init.jobId;
      const reserved = init.estimatedCredits;

      const finalPipeline = await waitForPipelineCompletion(pipelineId, {
        timeoutMs: 360_000,
      });

      if (finalPipeline.status !== 'completed') {
        const debug = await loadPipelineWithChildren(pipelineId);
        console.log(
          `[adventure/self-capable] FAILED — pipelineId=${pipelineId} reserved=${reserved} ` +
            `error=${finalPipeline.error_message}`,
        );
        console.log(
          `[adventure/self-capable] children: ${debug.children.length}\n` +
            debug.children
              .map(
                (c) =>
                  `  - ${c.use_case} [${c.status}] actual=${c.credits_actual ?? '?'} ` +
                  `err=${c.error_message ?? '-'}`,
              )
              .join('\n'),
        );
      }
      expect(
        finalPipeline.status,
        `pipeline error: ${finalPipeline.error_message ?? ''}`,
      ).toBe('completed');

      // ---- Same baseline as LITE/ADVANCED ----
      const { children } = await loadPipelineWithChildren(pipelineId);
      for (const child of children) {
        expect(
          child.status,
          `child ${child.use_case}: ${child.error_message ?? ''}`,
        ).toBe('completed');
      }
      const childrenSum = children.reduce((acc, c) => acc + (c.credits_actual ?? 0), 0);
      expect(childrenSum).toBeLessThanOrEqual(reserved);

      // ---- Domain row ----
      const { data: advRow } = await supabase
        .from('cnt_adventures')
        .select('id, build_status, skeleton, build_error')
        .eq('book_id', bookId)
        .eq('hook_id', hookId)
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

      // ---- Playtime-floor assert against real pipeline targets ----
      assertPlaytimeFloors(skeleton, '9-11', 'SELF-CAPABLE');

      // ---- THE KEY ASSERTION: BUILD produced a playerSelf block ----
      const self = skeleton.playerSelf;
      expect(
        self,
        'BUILD-actions MUST emit playerSelf when the hook ships playerArchetype + internalArcHint',
      ).toBeTruthy();
      if (!self) throw new Error('playerSelf is missing — abort further assertions');

      // Display name in both languages
      assertLocaleComplete(self.name, 'playerSelf.name');

      // look.text must be the canned form (Pass 3 should NOT use llmFallback
      // for self — the engine renders canned text without any LLM call).
      expect(self.look, 'playerSelf.look').toBeTruthy();
      expect(
        'text' in self.look,
        `playerSelf.look must use canned text form (got ${JSON.stringify(self.look)})`,
      ).toBe(true);
      if ('text' in self.look) {
        assertLocaleComplete(self.look.text, 'playerSelf.look.text');
      }

      // At least one of: talkSeeds, dares, useCombinations must be populated.
      // An empty playerSelf would be useless to the player.
      const hasTalkSeeds = (self.talkSeeds?.length ?? 0) > 0;
      const hasDares = (self.dares?.length ?? 0) > 0;
      const hasUseCombos =
        self.useCombinations && Object.keys(self.useCombinations).length > 0;
      expect(
        hasTalkSeeds || hasDares || hasUseCombos,
        'playerSelf must carry at least one interactive path (talkSeeds, dares, or useCombinations) — ' +
          `got talkSeeds=${self.talkSeeds?.length ?? 0}, dares=${self.dares?.length ?? 0}, ` +
          `useCombos=${self.useCombinations ? Object.keys(self.useCombinations).length : 0}`,
      ).toBe(true);

      // ---- END-TO-END: engine routes Self-LOOK through canned-text path ----
      // No LLM call here — turnEngine.processSelfAction returns immediately
      // with playerSelf.look.text wrapped in a narration event.
      const initialState = createInitialSessionState(skeleton);
      const turnResult = await processTurn(
        initialState,
        skeleton,
        { verb: 'LOOK', targetId: PLAYER_SELF_TARGET_ID },
        {}, // no llmCaller — proves the path is code-only
      );

      const narration = turnResult.events.find((e) => e.type === 'narration');
      expect(
        narration,
        'Self-LOOK must emit a narration event (canned playerSelf.look.text)',
      ).toBeTruthy();
      if (narration && narration.type === 'narration') {
        const cannedText =
          'text' in self.look
            ? self.look.text.de ?? self.look.text.en ?? ''
            : '';
        expect(
          narration.text.length,
          'narration must contain content from playerSelf.look.text',
        ).toBeGreaterThan(0);
        // The engine renders skeleton.playerSelf.look.text.de directly —
        // verify the same string appears in the emitted narration event.
        expect(narration.text).toBe(cannedText);
      }

      // No gate-blocked event (Self-LOOK should succeed)
      expect(
        turnResult.events.find((e) => e.type === 'gateBlocked'),
        'Self-LOOK should not be gate-blocked when playerSelf exists',
      ).toBeFalsy();

      console.log(
        `[adventure/self-capable] reserved=${reserved}, childrenSum=${childrenSum}, ` +
          `playerSelf={talkSeeds:${self.talkSeeds?.length ?? 0}, dares:${self.dares?.length ?? 0}, ` +
          `useCombos:${
            self.useCombinations ? Object.keys(self.useCombinations).length : 0
          }}, ` +
          `beats=${skeleton.beats.length}, locations=${skeleton.locations.length}`,
      );
    } finally {
      await cleanupAdventureFixture(bookId);
    }
  }, 420_000);
});
