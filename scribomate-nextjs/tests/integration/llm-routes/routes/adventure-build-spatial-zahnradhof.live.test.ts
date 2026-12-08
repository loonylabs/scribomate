/**
 * Live-LLM Integration Test — Adventure Build-Interactables Spatial-Drift
 * (Zahnradhof synthetic-input repro)
 *
 * Guards against the 2026-05-15 spatial-marker drift (an NPC marked in a
 * location it was not placed in) with a larger, more connected world than
 * adventure-build-spatial.live.test.ts (Mira/Brett/Rumpel). The fixture is
 * SYNTHETIC: an invented clock museum ("Zahnradhof") with 6 beats, 7 NPCs,
 * 9 locations and 7 items, hand-written in the shape of the beats, cast, map
 * and items pre-pass outputs. Its location graph, beat gates, item purposes
 * and NPC placements mirror the world shape that originally triggered the
 * drift; all names, ids and texts are invented.
 *
 * Fixture: tests/unit/adventure/fixtures/zahnradhof-build-inputs.json
 *
 * Pass-rate threshold: N=3 with 100% pass on the spatial rule.
 * Cost: ~$0.009 per run × 3 ≈ $0.03. Wallclock: ~2-3 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-build-spatial-zahnradhof.live.test.ts
 */

import { describe, it, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

import { buildInteractablesUseCase } from '@/usecases/ai-usecases/adventure/build-interactables.usecase';
import { deriveTargets } from '@/lib/services/adventure/sizing';
import { checkLiveTestPreconditions, TEST_MODEL } from '../_shared/initiate-route-helper';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type {
  BuildBeatsOutput,
  BuildWorldOutput,
  BuildItemsOutput,
  BuildInteractablesOutput,
  BuildCastOutput,
} from '@/lib/api/schemas/adventure.schemas';

const N = 3;
const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-spatial-zahnradhof] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-spatial-zahnradhof: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Load + assemble inputs from the synthetic fixture.
// ============================================================================

interface MapResult {
  locations: Array<{
    id: string;
    name: { de: string; en?: string };
    description: { de: string; en?: string };
    connectionIds: string[];
    interactableIds: string[];
    biome: string;
    requiredBeatId?: number;
  }>;
  startLocationId: string;
  npcPlacements: Record<string, string>;
}

interface FixtureShape {
  beatsResult: BuildBeatsOutput;
  castResult: BuildCastOutput;
  mapResult: MapResult;
  itemsResult: BuildItemsOutput;
}

const FIXTURE_PATH = resolve(
  __dirname,
  '../../../unit/adventure/fixtures/zahnradhof-build-inputs.json',
);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf-8')) as FixtureShape;

// Assemble the BuildWorldOutput shape the orchestrator would produce by
// merging castResult (npcs) + mapResult (locations with npcIds populated from
// npcPlacements). This mirrors AdventureBuildPipelineOrchestrator's assembly.
function buildWorld(): BuildWorldOutput {
  const placements = fixture.mapResult.npcPlacements;
  const locationsWithNpcIds = fixture.mapResult.locations.map((l) => ({
    ...l,
    npcIds: Object.entries(placements)
      .filter(([, locId]) => locId === l.id)
      .map(([npcId]) => npcId),
  }));
  return {
    schemaVersion: 1,
    startLocationId: fixture.mapResult.startLocationId,
    npcs: fixture.castResult.npcs,
    locations: locationsWithNpcIds,
  } as unknown as BuildWorldOutput;
}

const WORLD = buildWorld();

// Hook — synthesized to match the Zahnradhof fixture identifiers. Only the
// fields build-interactables actually reads are required (genre, themes, naturalSize).
const HOOK: AdventureHook = {
  id: 'hook_zahnradhof_eval',
  title: { de: 'Der verstimmte Glockenschlag', en: 'The Out-of-Tune Chime' },
  pitch: { de: 'Eine mechanische Museumseule bringt die Uhren wieder in Takt.', en: '' },
  summary: {
    de: 'Gerwin stimmt mit Greta das große Pendel der Uhrmacherwerkstatt.',
    en: '',
  },
  protagonistEntityId: 'ent-gerwin',
  mainCharacterEntityIds: ['ent-gerwin', 'ent-greta'],
  keyLocationHints: ['Werkstatt', 'Turmstube'],
  winConditionDraft: 'Alle Uhren schlagen gleichzeitig.',
  centralConflict: 'Feinmechanik vs. grobe Hand.',
  failConditionHint: undefined,
  adventureGenre: 'comedy-snark',
  themes: ['Präzision', 'Geduld', 'Zusammenarbeit'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-0'],
  playerArchetype: { de: 'Mechanische Eule mit Sinn für Takt', en: '' },
  internalArcHint: 'Gerwin lernt, dass nicht jede Uhr gleich ticken muss.',
  playerEntityId: 'ent-gerwin',
  narrativeFraming: 'side-quest',
};

const TARGET_AGE_GROUP: AdventureEligibleAgeGroup = '12-13';
const TARGETS = deriveTargets('compact', TARGET_AGE_GROUP);

// ============================================================================
// Spatial-marker validator (same as adventure-build-spatial test)
// ============================================================================

type ParsedInteractable = BuildInteractablesOutput['interactables'][number];
const MARKER_RE = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;

const ALL_NPC_IDS = new Set(WORLD.npcs.map((n) => n.id));
const NPC_TO_LOCATION = new Map<string, string>();
for (const loc of WORLD.locations) {
  for (const npcId of loc.npcIds) NPC_TO_LOCATION.set(npcId, loc.id);
}

interface Violation {
  ixId: string;
  ixLocation: string;
  field: string;
  markerId: string;
  npcActualLocation: string;
  text: string;
}

function* iterateCannedTexts(ix: ParsedInteractable): Iterable<{ field: string; text: string }> {
  if ('text' in ix.look) {
    const t = ix.look.text.de;
    if (t) yield { field: 'look.text', text: t };
  }
  if (ix.defaultGateMessage?.de) yield { field: 'defaultGateMessage', text: ix.defaultGateMessage.de };
  if (ix.gateOverrides) {
    for (const [verb, rec] of Object.entries(ix.gateOverrides)) {
      if (rec?.de) yield { field: `gateOverrides.${verb}`, text: rec.de };
    }
  }
  if (ix.useCombinations) {
    for (const [key, outcome] of Object.entries(ix.useCombinations)) {
      if (outcome?.narration?.de) {
        yield { field: `useCombinations.${key}.narration`, text: outcome.narration.de };
      }
    }
  }
  // 2026-05-17 split: Pass-A interactables no longer carry `dare` —
  // DARE-narration spatial-marker checks moved to a separate Pass-B test.
}

function findSpatialViolations(out: BuildInteractablesOutput): Violation[] {
  const violations: Violation[] = [];
  for (const ix of out.interactables) {
    const allowed = new Set(
      WORLD.locations.find((l) => l.id === ix.locationId)?.npcIds ?? [],
    );
    for (const { field, text } of iterateCannedTexts(ix)) {
      MARKER_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = MARKER_RE.exec(text)) !== null) {
        const id = m[1];
        if (!ALL_NPC_IDS.has(id)) continue;
        if (id === '__player_self__') continue;
        if (allowed.has(id)) continue;
        violations.push({
          ixId: ix.id,
          ixLocation: ix.locationId,
          field,
          markerId: id,
          npcActualLocation: NPC_TO_LOCATION.get(id) ?? '(unplaced)',
          text,
        });
      }
    }
  }
  return violations;
}

// ============================================================================
// Run
// ============================================================================

interface RunResult {
  ok: boolean;
  reason?: string;
  output?: BuildInteractablesOutput;
}

async function runOnce(): Promise<RunResult> {
  try {
    const result = await buildInteractablesUseCase.execute({
      prompt: {
        hook: HOOK,
        beatsResult: fixture.beatsResult,
        worldResult: WORLD,
        items: fixture.itemsResult.items,
        targetAgeGroup: TARGET_AGE_GROUP,
        targets: TARGETS,
      },
      model: TEST_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: 'de',
    });
    const output = result.parsed;
    const violations = findSpatialViolations(output);

    const totalIx = output.interactables.length;
    const totalDares = 0; // Pass-A no longer carries dares (split 2026-05-17)
    const totalCombos = output.interactables.reduce(
      (acc, i) => acc + Object.keys(i.useCombinations ?? {}).length,
      0,
    );
    console.log(
      `[build-spatial-zahnradhof] inventory: ${totalIx} interactables, ${totalDares} dares, ${totalCombos} useCombos`,
    );

    if (violations.length > 0) {
      const summary = violations
        .slice(0, 5)
        .map(
          (v) =>
            `    ${v.ixId} (at ${v.ixLocation}) → ${v.field} markers ${v.markerId} (which is at ${v.npcActualLocation})\n      text: "${v.text.slice(0, 140)}..."`,
        )
        .join('\n');
      return {
        ok: false,
        reason: `${violations.length} spatial-marker violation(s):\n${summary}`,
        output,
      };
    }
    return { ok: true, output };
  } catch (err) {
    return {
      ok: false,
      reason: `execute() threw: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

describe('build-interactables — Zahnradhof synthetic-input spatial-drift live eval', () => {
  it(`canned narrations only mark NPCs present at the interactable's location (${N} runs, all must pass)`, async () => {
    if (!shouldRun()) return;

    const results: RunResult[] = [];
    for (let i = 0; i < N; i++) {
      const r = await runOnce();
      results.push(r);
      const tag = r.ok ? 'PASS' : 'FAIL';
      console.log(
        `[build-spatial-zahnradhof] run ${i + 1}/${N}: ${tag}${r.reason ? `\n  ${r.reason}` : ''}`,
      );
    }

    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
      throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
    }
  }, 5 * 60 * 1000);
});
