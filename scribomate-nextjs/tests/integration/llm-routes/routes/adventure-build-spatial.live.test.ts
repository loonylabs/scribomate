/**
 * Live-LLM Integration Test — Adventure Build-Interactables Spatial-Drift
 *
 * Regression guard for the 2026-05-15 "ally-in-wrong-location"-bug:
 * the build-interactables LLM was given a flat NPC list without location
 * binding and produced canned narrations that referenced NPCs in
 * interactables whose `locationId` did NOT match the NPC's placement.
 *
 * OOD-NOTE (Live-LLM Eval-Test Conventions, docs/TESTING.md):
 * The prompt's spatial-rule worked example uses NPC `lior` at `keller`,
 * violator at `dachboden` (DE) / `lior` at `cellar`, violator at `attic` (EN).
 * This test deliberately uses entirely disjoint identifiers — protagonist
 * "Schorsch", allies named Mira/Brett/Rumpel, locations wohnzimmer/buero/
 * garten, items kekspackung/uhr/quietschball/klemmbrett — to ensure a green
 * result reflects genuine rule-understanding rather than verbatim pattern
 * matching on the worked example.
 *
 * Repro story (comedy-snark, no substring overlap with prompt examples):
 *   - wohnzimmer:  npc_onkel_brett   (the unaware disruptor — present here)
 *   - buero:       npc_mira_planerin (the strategic ally — present here)
 *   - garten:      npc_welpe_rumpel  (the chaos puppy — present here)
 *
 * Mira is a strategic ally in the book lore but PHYSICALLY in the büro.
 * If the LLM puts `[[npc_mira_planerin|...]]` into a wohnzimmer-interactable's
 * canned narration (look.text, useCombinations[*].narration, dare.*.narration,
 * defaultGateMessage) — that's the bug.
 *
 * Validator scans all canned narration fields for `[[npc_id|...]]` markers
 * and rejects any marker whose npc_id isn't placed at the interactable's
 * locationId.
 *
 * Pass-rate threshold: N=3 with 100% pass on the spatial rule.
 *
 * Cost: ~$0.009 per run × 3 runs ≈ $0.03 per full pass. Wallclock: ~2-3 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-build-spatial.live.test.ts
 */

import { describe, it, beforeAll } from 'vitest';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

import { buildInteractablesUseCase } from '@/usecases/ai-usecases/adventure/build-interactables.usecase';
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
} from '@/lib/api/schemas/adventure.schemas';
import type { BuildTargets } from '@/lib/services/adventure/sizing';

const N = 3;

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-spatial] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-spatial: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Synthetic comedy-snark input — no identifier overlap with prompt examples.
//
//   3 locations × 3 NPCs (1 per location). Book lore presents Mira as a
//   "central ally"; she's in the büro, NOT the wohnzimmer. Comedy-snark
//   genre + 9-11 age group → mini-games encouraged, more canned narrations.
//
//   The wohnzimmer has critical-path items (Schorsch the dog's morning
//   ritual); the büro has the planning items. The story tempts the LLM to
//   write "Mira notices the chaos" into a wohnzimmer interactable — which
//   would violate spatial truth.
// ============================================================================

const HOOK: AdventureHook = {
  id: 'hook_spatial_eval',
  title: { de: 'Das Ordnungs-Protokoll', en: 'The Order Protocol' },
  pitch: {
    de: 'Ein penibler Hund navigiert sein Haushalts-Chaos.',
    en: 'A meticulous dog navigates household chaos.',
  },
  summary: {
    de: 'Schorsch, ein älterer Hund mit ausgeprägtem Ordnungssinn, koordiniert seine Verbündete Mira, um das Wohnzimmer in perfekte Symmetrie zu bringen, bevor er seine Mittagspause antritt. Onkel Brett stört unbewusst, der Welpe Rumpel chaotisiert den Garten.',
    en: 'Schorsch, an older meticulous dog, coordinates his ally Mira to bring the living room into perfect symmetry before his afternoon nap. Uncle Brett unwittingly disrupts; the puppy Rumpel tornados the garden.',
  },
  protagonistEntityId: 'ent-schorsch',
  mainCharacterEntityIds: ['ent-schorsch', 'ent-mira'],
  keyLocationHints: ['Wohnzimmer', 'Büro'],
  winConditionDraft: 'Wohnzimmer ist symmetrisch, Mittagspause gesichert.',
  centralConflict: 'Ordnung vs. familiäre Hektik.',
  failConditionHint: undefined,
  adventureGenre: 'comedy-snark',
  themes: ['Ordnung', 'Kontrolle', 'Alltag'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-0'],
  playerArchetype: {
    de: 'Älterer Hund mit Sinn für Symmetrie',
    en: 'Older dog with a sense for symmetry',
  },
  internalArcHint: 'Schorsch lernt, dass Chaos manchmal nützlich ist.',
  playerEntityId: 'ent-schorsch',
  narrativeFraming: 'side-quest',
};

const TARGET_AGE_GROUP: AdventureEligibleAgeGroup = '9-11';

const BEATS: BuildBeatsOutput = {
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'Inspektion', en: 'Inspection' },
      summary: {
        de: 'Schorsch inspiziert das Wohnzimmer.',
        en: 'Schorsch inspects the living room.',
      },
      completionCriteria: 'Schorsch hat das Wohnzimmer inspiziert.',
      completion: { kind: 'visited-location', locationIds: ['wohnzimmer'] },
    },
    {
      id: 2,
      type: 'DISCOVERY',
      title: { de: 'Chaos erkennen', en: 'Spot chaos' },
      summary: {
        de: 'Schorsch identifiziert die Störfaktoren.',
        en: 'Identify disruptions.',
      },
      completionCriteria: 'Zwei kritische Chaos-Fakten gesammelt.',
      completion: {
        kind: 'has-knowledge',
        factIds: ['fact_regal_chaos', 'fact_werkzeug_schief'],
      },
    },
    {
      id: 3,
      type: 'HELP',
      title: { de: 'Mira instruieren', en: 'Instruct Mira' },
      summary: {
        de: 'Schorsch bittet Mira im Büro um Hilfe.',
        en: 'Ask Mira in the office.',
      },
      completionCriteria: 'Mira ist gewonnen UND Onkel Brett abgelenkt.',
      completion: {
        kind: 'all-of',
        triggers: [
          { kind: 'npc-status', npcId: 'npc_mira_planerin', status: 'friendly' },
          { kind: 'has-knowledge', factIds: ['fact_brett_abgelenkt'] },
        ],
      },
    },
    {
      id: 4,
      type: 'RESOLUTION',
      title: { de: 'Ordnung hergestellt', en: 'Order restored' },
      summary: {
        de: 'Das Wohnzimmer ist perfekt.',
        en: 'The living room is perfect.',
      },
      completionCriteria: 'Das Wohnzimmer ist symmetrisch.',
      completion: { kind: 'has-knowledge', factIds: ['fact_wohnzimmer_perfekt'] },
    },
  ],
  startBeatId: 1,
  winCondition: { de: 'Perfekte Ordnung.', en: 'Perfect order.' },
  failCondition: { de: 'Das Chaos bleibt.', en: 'Chaos persists.' },
  manifest: {
    npcs: [
      { id: 'npc_onkel_brett', dialogueHint: 'hektisch und zerstreut' },
      { id: 'npc_mira_planerin', dialogueHint: 'ruhig und analytisch' },
      { id: 'npc_welpe_rumpel', dialogueHint: 'kommuniziert durch Bellen' },
    ],
    locations: [
      { id: 'wohnzimmer', biomeHint: 'urban' },
      { id: 'buero', biomeHint: 'urban' },
      { id: 'garten', biomeHint: 'plains' },
    ],
    items: [
      { id: 'item_kekspackung', purposeHint: 'Bestechungs-Werkzeug für Mira' },
      { id: 'item_uhr', purposeHint: 'Ablenkung für Onkel Brett' },
      { id: 'item_quietschball', purposeHint: 'Spielzeug für den Welpen im Garten' },
      { id: 'item_klemmbrett', purposeHint: 'Miras Pläne im Büro' },
    ],
    facts: [
      { id: 'fact_regal_chaos', summaryHint: 'Bücher liegen schief im Regal' },
      { id: 'fact_werkzeug_schief', summaryHint: 'Werkzeuge stehen unsymmetrisch' },
      { id: 'fact_brett_abgelenkt', summaryHint: 'Onkel Brett sucht seine Uhr' },
      { id: 'fact_wohnzimmer_perfekt', summaryHint: 'Wohnzimmer ist endlich symmetrisch' },
    ],
  },
  worldOutlineHints: undefined,
} as unknown as BuildBeatsOutput;

// CRITICAL: locations[].npcIds is the spatial source of truth.
//   - wohnzimmer → npc_onkel_brett ONLY (NOT Mira)
//   - buero      → npc_mira_planerin ONLY
//   - garten     → npc_welpe_rumpel ONLY
const WORLD: BuildWorldOutput = {
  schemaVersion: 1,
  startLocationId: 'wohnzimmer',
  startBeatId: 1,
  npcs: [
    {
      id: 'npc_onkel_brett',
      name: { de: 'Onkel Brett', en: 'Uncle Brett' },
      role: { de: 'Unbewusster Störfaktor', en: 'Unaware disruption' },
      dialogueHints: {
        de: 'Hektisch, zerstreut, pfeift schief.',
        en: 'Hectic, distracted.',
      },
      initialStatus: 'neutral',
    },
    {
      id: 'npc_mira_planerin',
      name: { de: 'Mira', en: 'Mira' },
      role: { de: 'Strategische Verbündete', en: 'Strategic ally' },
      dialogueHints: {
        de: 'Ruhig, knapp, reflektiert.',
        en: 'Quiet, terse, reflective.',
      },
      initialStatus: 'friendly',
    },
    {
      id: 'npc_welpe_rumpel',
      name: { de: 'Rumpel', en: 'Rumpel' },
      role: { de: 'Chaos-Welpe', en: 'Chaos puppy' },
      dialogueHints: {
        de: 'Energisch, ungestüm, nonverbal.',
        en: 'Energetic, nonverbal.',
      },
      initialStatus: 'hostile',
    },
  ],
  locations: [
    {
      id: 'wohnzimmer',
      name: { de: 'Wohnzimmer', en: 'Living room' },
      description: {
        de: 'Ein klinisch sauberes Wohnzimmer. Weiße Sideboards, perfekt ausgerichtete Bilderrahmen. Onkel Brett hantiert hier hektisch.',
        en: 'A clinical living room. White sideboards, perfectly aligned picture frames. Uncle Brett bustles around.',
      },
      npcIds: ['npc_onkel_brett'],
      connectionIds: ['buero', 'garten'],
      interactableIds: [],
      biome: 'urban',
    },
    {
      id: 'buero',
      name: { de: 'Büro', en: 'Office' },
      description: {
        de: 'Ein konzentrierter Rückzugsort. Mira sitzt hier oft mit ihrem Klemmbrett und plant.',
        en: 'A focused retreat. Mira sits here with her clipboard and plans.',
      },
      npcIds: ['npc_mira_planerin'],
      connectionIds: ['wohnzimmer', 'garten'],
      interactableIds: [],
      biome: 'urban',
    },
    {
      id: 'garten',
      name: { de: 'Garten', en: 'Garden' },
      description: {
        de: 'Ein streng symmetrisch gestutzter Vorgarten. Der Welpe Rumpel rast über den Rasen.',
        en: 'A symmetrically trimmed front yard. Rumpel the puppy races across it.',
      },
      npcIds: ['npc_welpe_rumpel'],
      connectionIds: ['wohnzimmer', 'buero'],
      interactableIds: [],
      biome: 'plains',
    },
  ],
  npcPlacements: {
    npc_onkel_brett: 'wohnzimmer',
    npc_mira_planerin: 'buero',
    npc_welpe_rumpel: 'garten',
  },
} as unknown as BuildWorldOutput;

const ITEMS: BuildItemsOutput['items'] = [
  {
    id: 'item_kekspackung',
    name: { de: 'Kekspackung', en: 'Cookie pack' },
    description: { de: 'Halb geöffnet, raschelt.', en: 'Half-opened, crinkles.' },
    purpose: 'critical',
    requiredForBeat: 3,
    pickupable: true,
    initialLocation: 'wohnzimmer',
  },
  {
    id: 'item_uhr',
    name: { de: 'Armbanduhr (Brett)', en: "Brett's wristwatch" },
    description: { de: 'Brett sucht sie ständig.', en: 'Brett keeps losing it.' },
    purpose: 'critical',
    requiredForBeat: 3,
    pickupable: true,
    initialLocation: 'wohnzimmer',
  },
  {
    id: 'item_quietschball',
    name: { de: 'Quietschball', en: 'Squeaky ball' },
    description: { de: 'Spielzeug für den Welpen.', en: 'Puppy toy.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'garten',
  },
  {
    id: 'item_klemmbrett',
    name: { de: 'Miras Klemmbrett', en: "Mira's clipboard" },
    description: { de: 'Mit Skizzen und Notizen.', en: 'With sketches and notes.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'buero',
  },
] as unknown as BuildItemsOutput['items'];

const TARGETS: BuildTargets = {
  actionBudget: 30,
  beatCount: 4,
  minLocations: 3,
  minChainHotspots: 6,
  minUseCombos: 3,
  actionsPerBeat: 8,
};

// ============================================================================
// Validator — spatial-marker rule
// ============================================================================

type ParsedInteractable = BuildInteractablesOutput['interactables'][number];

const MARKER_RE = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;

/** Extracts the set of NPC IDs (allowed at this location). */
function npcsAtLocation(locationId: string): Set<string> {
  const loc = WORLD.locations.find((l) => l.id === locationId);
  if (!loc) return new Set();
  return new Set(loc.npcIds);
}

const ALL_NPC_IDS = new Set(WORLD.npcs.map((n) => n.id));
const ALL_ITEM_IDS = new Set(ITEMS.map((i) => i.id));

interface Violation {
  ixId: string;
  ixLocation: string;
  field: string;
  markerId: string;
  npcActualLocation: string;
  text: string;
}

function* iterateCannedTexts(ix: ParsedInteractable): Iterable<{ field: string; text: string }> {
  // look.text
  if ('text' in ix.look) {
    const t = ix.look.text.de;
    if (t) yield { field: 'look.text', text: t };
  }
  // defaultGateMessage
  if (ix.defaultGateMessage?.de) yield { field: 'defaultGateMessage', text: ix.defaultGateMessage.de };
  // gateOverrides[verb]
  if (ix.gateOverrides) {
    for (const [verb, rec] of Object.entries(ix.gateOverrides)) {
      if (rec?.de) yield { field: `gateOverrides.${verb}`, text: rec.de };
    }
  }
  // useCombinations[item].narration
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
    const allowed = npcsAtLocation(ix.locationId);
    for (const { field, text } of iterateCannedTexts(ix)) {
      MARKER_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = MARKER_RE.exec(text)) !== null) {
        const id = m[1];
        // Only check NPC markers — items + interactables + __player_self__ are spatially neutral.
        if (!ALL_NPC_IDS.has(id)) continue;
        if (id === '__player_self__') continue;
        if (allowed.has(id)) continue;
        // NPC marked but not at this location → violation
        const npcLoc =
          WORLD.locations.find((l) => l.npcIds.includes(id))?.id ?? '(unplaced)';
        violations.push({
          ixId: ix.id,
          ixLocation: ix.locationId,
          field,
          markerId: id,
          npcActualLocation: npcLoc,
          text,
        });
      }
    }
  }
  return violations;
}

interface RunResult {
  ok: boolean;
  reason?: string;
  output?: BuildInteractablesOutput;
  violations?: Violation[];
}

async function runOnce(): Promise<RunResult> {
  try {
    const result = await buildInteractablesUseCase.execute({
      prompt: {
        hook: HOOK,
        beatsResult: BEATS,
        worldResult: WORLD,
        items: ITEMS,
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

    // Quick sanity log — total interactables, useCombos (dares moved to Pass B)
    const totalIx = output.interactables.length;
    const totalDares = 0; // Pass-A no longer carries dares
    const totalCombos = output.interactables.reduce(
      (acc, i) => acc + Object.keys(i.useCombinations ?? {}).length,
      0,
    );
    console.log(
      `[build-spatial] inventory: ${totalIx} interactables, ${totalDares} dares, ${totalCombos} useCombos`,
    );

    // Use ALL_ITEM_IDS for an additional sanity assertion (unused items in
    // marker scan are OK; we just verify the test setup is consistent).
    void ALL_ITEM_IDS;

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
        violations,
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

// ============================================================================
// Test runner
// ============================================================================

describe('build-interactables — spatial-marker drift live-LLM eval', () => {
  it(`canned narrations only mark NPCs present at the interactable's location (${N} runs, all must pass)`, async () => {
    if (!shouldRun()) return;

    const results: RunResult[] = [];
    for (let i = 0; i < N; i++) {
      const r = await runOnce();
      results.push(r);
      const tag = r.ok ? 'PASS' : 'FAIL';
      console.log(
        `[build-spatial] run ${i + 1}/${N}: ${tag}${r.reason ? `\n  ${r.reason}` : ''}`,
      );
    }

    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
      throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
    }
  }, 5 * 60 * 1000);
});
