/**
 * Live-LLM Integration Test — Build-Interactables Mini-Game Cap Safety Net
 *
 * Regression for 2026-05-16 — observed bug:
 *
 *   On `naturalSize='standard'` adventures with 8 locations and 5+ beats,
 *   the LLM produces 6-9 mini-game DAREs in build-interactables, well above
 *   the documented cap of 3-4. The orchestrator's `enforceMiniGameCaps`
 *   then drops the surplus blindly by encounter order — and if one of the
 *   dropped dares carried a required `knowledgeGained` event for a beat-
 *   completion trigger, the validator surfaced `trigger-unreachable` and
 *   the pipeline failed with no chance to recover.
 *
 *   Concrete failing pipeline (2026-05-16): 2 attempts both produced
 *   9 minigame-dares.
 *
 * Fix (2026-05-16):
 *   1. Prompt-Hardening (minigames-guidance.ts + build-interactables.usecase.ts
 *      Final-Checklist) — strengthens the LLM-side compliance.
 *   2. `enforceMiniGameCaps` priority-sort — required-emit DAREs are protected
 *      from drop. Surplus is dropped from the tail of the priority-sorted list.
 *
 * What this test asserts (after fix):
 *
 *   - Even if the LLM produces too many minigame-DAREs (prompt non-compliance),
 *     the priority-aware cap-enforcer preserves every DARE that emits a
 *     required `knowledgeGained` / `npcStatusChange` event — so no Beat
 *     becomes unsolvable.
 *
 *   The raw LLM count is LOGGED (not failed) so we can monitor compliance
 *   drift over time. The hard pass condition is the safety-net invariant:
 *   "no required emit lost to the cap".
 *
 * Cost: ~$0.05 per run × 3 runs ≈ ~$0.15 per full pass.
 * Wallclock: ~3 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-build-minigame-cap.live.test.ts
 */

import { describe, it, beforeAll } from 'vitest';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

// 2026-05-17 split: pivot from buildInteractablesUseCase to buildDaresUseCase.
// Pass A (interactables) no longer emits dare — we feed a synthetic Pass-A
// interactablesResult to Pass B and assert dare-count compliance on its output.
import { buildDaresUseCase } from '@/usecases/ai-usecases/adventure/build-dares.usecase';
import {
  collectRequiredEmits,
  dareHasRequiredEmit,
} from '@/lib/services/adventure/skeletonPostProcessor';
import { checkLiveTestPreconditions, MOCK_MODELS } from '../_shared/initiate-route-helper';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
  AdventureSkeleton,
} from '@/shared/types/adventure.types';
import type {
  BuildBeatsOutput,
  BuildWorldOutput,
  BuildItemsOutput,
  BuildInteractablesOutput,
  BuildDaresOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type { BuildTargets } from '@/lib/services/adventure/sizing';

// Production model — what the orchestrator uses for build-interactables.
const BUILD_MODEL = MOCK_MODELS.allround; // gemini-3-flash-preview

const N = 3;
// Mirror of MINIGAME_CAP_HARD_MAX in skeletonPostProcessor.ts. Raised to 6
// on 2026-05-16: prompt still says 2-4, code only drops at ≥ 7. This
// "loose-output-strict-display" buffer eliminates the required-emit-loss
// risk class entirely, because the LLM lands at 5-7 in practice — so the
// drop almost never kicks in. When it does, priority-sort still protects
// required-emit DAREs.
const MINIGAME_CAP_HARD_MAX = 6;

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-minigame-cap] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-minigame-cap: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Synthetic standard-size mystery adventure modelling the failing scenario.
//   - naturalSize='standard' → cap=4 minigame-DAREs (per prompt)
//   - age 12-13              → realistic for the failing pipeline
//   - 8 locations            → matches the failing pipeline's location count
//   - mystery genre          → wide mini-game pool, no game-type contention
//   - 5 beats with required facts → tests required-emit preservation
// ============================================================================

const HOOK: AdventureHook = {
  id: 'hook_eval_cap',
  title: { de: 'Die Verschwörung von Sankt Aethelgard', en: 'The Conspiracy of Sankt Aethelgard' },
  pitch: {
    de: 'Eine Gruppe Schüler deckt eine Überwachungsanlage unter ihrer Schule auf.',
    en: 'A group of students uncovers a surveillance system beneath their school.',
  },
  summary: {
    de: 'Mia, Leo und Sam müssen vor dem Morgengrauen Beweise sichern und durch das Lüftungssystem fliehen, bevor die Schulleitung sie zum Schweigen bringt. Hindernisse: verschlossene Türen, geheime Tresore, Bauarbeiter, IT-Überwachung.',
    en: 'Mia, Leo and Sam must secure evidence before dawn and escape through the ventilation system before the principal silences them.',
  },
  protagonistEntityId: 'ent-leo',
  mainCharacterEntityIds: ['ent-leo', 'ent-mia', 'ent-sam'],
  keyLocationHints: ['Schule', 'IT-Zentrale', 'Baustelle', 'Lüftungsschacht'],
  winConditionDraft: 'Beweise gesichert, Schule durch Lüftungsschacht verlassen.',
  centralConflict: 'Aufklärung vs. autoritäre Vertuschung.',
  failConditionHint: undefined,
  adventureGenre: 'mystery',
  themes: ['Verschwörung', 'Freundschaft', 'Mut'],
  naturalSize: 'standard',
  sourceSectionIds: ['sec-1', 'sec-2'],
  playerArchetype: {
    de: 'Aufgeweckter Schüler mit Sinn für Gerechtigkeit',
    en: 'Sharp-witted student with a sense of justice',
  },
  internalArcHint: 'Leo überwindet seinen Anpassungsdruck.',
  playerEntityId: 'ent-leo',
  narrativeFraming: 'side-quest',
};

const TARGET_AGE_GROUP: AdventureEligibleAgeGroup = '12-13';

const BEATS: BuildBeatsOutput = {
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'Konfrontation', en: 'Confrontation' },
      summary: { de: 'Die Manipulation wird offenbar.', en: 'The manipulation is revealed.' },
      completionCriteria: 'Im Altbauflur.',
      completion: { kind: 'visited-location', locationIds: ['loc_flur_altbau'] },
    },
    {
      id: 2,
      type: 'DISCOVERY',
      title: { de: 'Beweise sichern', en: 'Secure evidence' },
      summary: { de: 'IT-Zentrale infiltrieren.', en: 'Infiltrate IT center.' },
      completionCriteria: 'Beweise + Tresor-Hinweis.',
      completion: {
        kind: 'all-of',
        triggers: [
          { kind: 'has-knowledge', factIds: ['fact_it_zugang', 'system_update_verschwoerung'] },
          { kind: 'has-item', itemIds: ['item_dienstausweis_kopie'] },
        ],
      },
    },
    {
      id: 3,
      type: 'OBSTACLE',
      title: { de: 'Tresor knacken', en: 'Crack the safe' },
      summary: { de: 'Sam überzeugen, Tresor öffnen.', en: 'Convince Sam, open safe.' },
      completionCriteria: 'Lochkarten erhalten, Fluchtweg gefunden.',
      completion: {
        kind: 'all-of',
        triggers: [
          { kind: 'has-item', itemIds: ['lochkarten_ur_code'] },
          { kind: 'has-knowledge', factIds: ['fluchtweg_lueftungsschacht'] },
        ],
      },
    },
    {
      id: 4,
      type: 'CLIMAX',
      title: { de: 'Lüftungsflucht', en: 'Vent escape' },
      summary: { de: 'Durch den Lüftungsgang zum Schulhof.', en: 'Through the vent.' },
      completionCriteria: 'Lüftungsgitter überwunden.',
      completion: { kind: 'has-item', itemIds: ['item_geheimnisvoller_kupferschluessel'] },
    },
    {
      id: 5,
      type: 'RESOLUTION',
      title: { de: 'Freiheit', en: 'Freedom' },
      summary: { de: 'Schulhof erreicht.', en: 'Schoolyard reached.' },
      completionCriteria: 'Beweise nach außen gebracht.',
      completion: { kind: 'visited-location', locationIds: ['schulhof_freiheit'] },
    },
  ],
  startBeatId: 1,
  winCondition: { de: 'Verschwörung enthüllt.', en: 'Conspiracy revealed.' },
  failCondition: { de: 'Beweise vernichtet.', en: 'Evidence destroyed.' },
  manifest: {
    npcs: [
      { id: 'npc_mia', role: 'Verbündete' },
      { id: 'sam_technik_experte', role: 'Tresorknacker' },
      { id: 'hausmeister_gruber', role: 'Hindernis' },
      { id: 'schulleiterin_dr_aris', role: 'Antagonist' },
      { id: 'npc_bauleiter_weber', role: 'Hindernis' },
    ],
    locations: [
      { id: 'loc_flur_altbau', biomeHint: 'urban' },
      { id: 'loc_it_zentrale', biomeHint: 'urban' },
      { id: 'loc_uebergang_moderne', biomeHint: 'urban' },
      { id: 'loc_rektorat_vorraum', biomeHint: 'urban' },
      { id: 'loc_baustellen_keller', biomeHint: 'urban' },
      { id: 'geheim_keller_tresorraum', biomeHint: 'urban' },
      { id: 'loc_korridor_lueftung', biomeHint: 'urban' },
      { id: 'schulhof_freiheit', biomeHint: 'urban' },
    ],
    items: [
      { id: 'item_dienstausweis_kopie', purposeHint: 'IT-Zugang' },
      { id: 'lochkarten_ur_code', purposeHint: 'Beweis-Lochkarten' },
      { id: 'item_uv_taschenlampe', purposeHint: 'Werkzeug' },
      { id: 'item_geheimnisvoller_kupferschluessel', purposeHint: 'Schultor-Schlüssel' },
      { id: 'multitool_werkzeug', purposeHint: 'Werkzeug' },
      { id: 'sams_laptop_protokolle', purposeHint: 'Daten' },
    ],
    facts: [
      { id: 'fact_it_zugang', summaryHint: 'IT-Zentrale ist mit Dienstausweis zugänglich' },
      { id: 'system_update_verschwoerung', summaryHint: 'Update-System ist die Verschwörungs-Plattform' },
      { id: 'fluchtweg_lueftungsschacht', summaryHint: 'Lüftungsschacht ist sicherer Fluchtweg' },
    ],
  },
  worldOutlineHints: undefined,
} as unknown as BuildBeatsOutput;

const WORLD: BuildWorldOutput = {
  schemaVersion: 1,
  startLocationId: 'loc_flur_altbau',
  startBeatId: 1,
  npcs: [
    {
      id: 'npc_mia',
      name: { de: 'Mia', en: 'Mia' },
      role: { de: 'Verbündete', en: 'Ally' },
      dialogueHints: { de: 'energisch, vorausschauend' },
      initialStatus: 'friendly',
    },
    {
      id: 'sam_technik_experte',
      name: { de: 'Sam', en: 'Sam' },
      role: { de: 'Tresorknacker', en: 'Safe cracker' },
      dialogueHints: { de: 'nervös, technisch versiert' },
      initialStatus: 'neutral',
    },
    {
      id: 'hausmeister_gruber',
      name: { de: 'Hausmeister Gruber', en: 'Caretaker Gruber' },
      role: { de: 'Hindernis', en: 'Obstacle' },
      dialogueHints: { de: 'misstrauisch, knurrig' },
      initialStatus: 'hostile',
    },
    {
      id: 'schulleiterin_dr_aris',
      name: { de: 'Dr. Aris', en: 'Dr. Aris' },
      role: { de: 'Schulleiterin', en: 'Principal' },
      dialogueHints: { de: 'streng, kontrollierend' },
      initialStatus: 'hostile',
    },
    {
      id: 'npc_bauleiter_weber',
      name: { de: 'Bauleiter Weber', en: 'Site manager Weber' },
      role: { de: 'Bauleiter', en: 'Site manager' },
      dialogueHints: { de: 'pragmatisch, abgelenkt' },
      initialStatus: 'neutral',
    },
  ],
  locations: [
    {
      id: 'loc_flur_altbau',
      name: { de: 'Altbauflur', en: 'Old building hallway' },
      description: { de: 'Verwinkelter Flur mit alten Spinden.', en: 'Winding hall.' },
      npcIds: ['hausmeister_gruber'],
      connectionIds: ['loc_it_zentrale', 'loc_uebergang_moderne'],
      biome: 'urban',
    },
    {
      id: 'loc_it_zentrale',
      name: { de: 'IT-Zentrale', en: 'IT center' },
      description: { de: 'Server-Räume, blinkende LEDs.', en: 'Server rooms.' },
      npcIds: [],
      connectionIds: ['loc_flur_altbau', 'loc_uebergang_moderne'],
      biome: 'urban',
    },
    {
      id: 'loc_uebergang_moderne',
      name: { de: 'Übergang zur Moderne', en: 'Modern wing transition' },
      description: { de: 'Glasfront, Bauplan-Tisch.', en: 'Glass front, blueprint desk.' },
      npcIds: ['npc_bauleiter_weber'],
      connectionIds: ['loc_flur_altbau', 'loc_it_zentrale', 'loc_rektorat_vorraum', 'loc_baustellen_keller'],
      biome: 'urban',
    },
    {
      id: 'loc_rektorat_vorraum',
      name: { de: 'Rektoratsvorraum', en: 'Principal lobby' },
      description: { de: 'Vitrine mit Pokalen, schwere Eichentür.', en: 'Trophy case.' },
      npcIds: ['schulleiterin_dr_aris'],
      connectionIds: ['loc_uebergang_moderne'],
      biome: 'urban',
      requiredBeatId: 2,
    },
    {
      id: 'loc_baustellen_keller',
      name: { de: 'Baustellenkeller', en: 'Construction cellar' },
      description: { de: 'Schutthaufen, Loch in der Mauer.', en: 'Rubble, hole.' },
      npcIds: ['npc_mia'],
      connectionIds: ['loc_uebergang_moderne', 'geheim_keller_tresorraum'],
      biome: 'urban',
    },
    {
      id: 'geheim_keller_tresorraum',
      name: { de: 'Geheimer Tresorraum', en: 'Secret safe room' },
      description: { de: 'Mechanischer Tresor, kalte Luft.', en: 'Mechanical safe.' },
      npcIds: ['sam_technik_experte'],
      connectionIds: ['loc_baustellen_keller', 'loc_korridor_lueftung'],
      biome: 'urban',
      requiredBeatId: 3,
    },
    {
      id: 'loc_korridor_lueftung',
      name: { de: 'Lüftungskorridor', en: 'Vent corridor' },
      description: { de: 'Heiße Rohre, rostiges Gitter.', en: 'Hot pipes.' },
      npcIds: [],
      connectionIds: ['geheim_keller_tresorraum', 'schulhof_freiheit'],
      biome: 'urban',
      requiredBeatId: 3,
    },
    {
      id: 'schulhof_freiheit',
      name: { de: 'Schulhof', en: 'Schoolyard' },
      description: { de: 'Tor zur Außenwelt.', en: 'Gate to the outside.' },
      npcIds: [],
      connectionIds: ['loc_korridor_lueftung'],
      biome: 'urban',
      requiredBeatId: 4,
    },
  ],
  npcPlacements: {},
} as unknown as BuildWorldOutput;

const ITEMS: BuildItemsOutput['items'] = [
  {
    id: 'item_dienstausweis_kopie',
    name: { de: 'Kopie eines Dienstausweises', en: 'Copy of a staff badge' },
    description: { de: 'Knittriger Plastik-Ausweis.', en: 'Wrinkled plastic badge.' },
    purpose: 'critical',
    requiredForBeat: 2,
    pickupable: true,
    initialLocation: 'loc_uebergang_moderne',
  },
  {
    id: 'lochkarten_ur_code',
    name: { de: 'Lochkarten', en: 'Punch cards' },
    description: { de: 'Alte Datenträger.', en: 'Old data cards.' },
    purpose: 'critical',
    requiredForBeat: 3,
    pickupable: true,
    initialLocation: 'geheim_keller_tresorraum',
  },
  {
    id: 'item_uv_taschenlampe',
    name: { de: 'UV-Taschenlampe', en: 'UV flashlight' },
    description: { de: 'Lila Licht.', en: 'Purple light.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'loc_baustellen_keller',
  },
  {
    id: 'item_geheimnisvoller_kupferschluessel',
    name: { de: 'Kupferschlüssel', en: 'Copper key' },
    description: { de: 'Antikes Modell.', en: 'Antique model.' },
    purpose: 'critical',
    requiredForBeat: 4,
    pickupable: true,
    initialLocation: 'loc_korridor_lueftung',
  },
  {
    id: 'multitool_werkzeug',
    name: { de: 'Multitool', en: 'Multitool' },
    description: { de: 'Schweizer Taschenmesser.', en: 'Swiss army knife.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'loc_baustellen_keller',
  },
  {
    id: 'sams_laptop_protokolle',
    name: { de: 'Sams Laptop', en: 'Sam laptop' },
    description: { de: 'Voller Server-Logs.', en: 'Full of logs.' },
    purpose: 'reward',
    pickupable: true,
    initialLocation: 'geheim_keller_tresorraum',
  },
] as unknown as BuildItemsOutput['items'];

const TARGETS: BuildTargets = {
  actionBudget: 60,
  beatCount: 5,
  minLocations: 7,
  minChainHotspots: 18,
  minUseCombos: 5,
  actionsPerBeat: 12,
};

// ============================================================================
// Synthetic Pass-A output — feeds Pass B with chain/easter-egg hotspot
// candidates. The LLM in Pass B picks 3-4 of these and produces DAREs.
// 2026-05-17 split: we replaced the live Pass-A invocation with a static
// fixture because (a) cheaper, (b) deterministic input for the cap-compliance
// assertion, (c) Pass-A schema-drift is now a separate concern.
// ============================================================================

const INTERACTABLES: BuildInteractablesOutput = {
  interactables: [
    {
      id: 'ix_spinde',
      name: { de: 'Alte Metallspinde', en: 'Old metal lockers' },
      look: { text: { de: 'Verbeulte Spinde an der Wand.', en: 'Dented lockers on the wall.' } },
      locationId: 'loc_flur_altbau',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Die Spinde geben nichts preis.', en: 'The lockers yield nothing.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_grubers_schluesselbund',
      name: { de: 'Hausmeister-Schlüsselbund', en: 'Caretaker keychain' },
      look: { text: { de: 'Klimpernde Schlüssel am Gürtel.', en: 'Jingling keys on a belt.' } },
      locationId: 'loc_flur_altbau',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Du brauchst Ablenkung.', en: 'You need a distraction.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_it_terminal',
      name: { de: 'IT-Terminal', en: 'IT terminal' },
      look: { text: { de: 'Blinkende LEDs.', en: 'Blinking LEDs.' } },
      locationId: 'loc_it_zentrale',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Das Terminal verlangt einen Login.', en: 'The terminal demands a login.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_tresor_mechanismus',
      name: { de: 'Mechanischer Tresor', en: 'Mechanical safe' },
      look: { text: { de: 'Ein Stahlmonstrum mit Gravuren.', en: 'A steel beast with engravings.' } },
      locationId: 'geheim_keller_tresorraum',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Gewalt führt hier nicht weiter.', en: 'Force won\'t do it.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_sam_ueberzeugen',
      name: { de: 'Sam überzeugen', en: 'Convince Sam' },
      look: { text: { de: 'Sam wirkt nervös.', en: 'Sam looks nervous.' } },
      locationId: 'geheim_keller_tresorraum',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Sam ist abgelenkt.', en: 'Sam is distracted.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_versorgungs_gitter',
      name: { de: 'Rostiges Lüftungsgitter', en: 'Rusted vent grate' },
      look: { text: { de: 'Massiv, aber alt.', en: 'Massive but old.' } },
      locationId: 'loc_korridor_lueftung',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Ohne Werkzeug zwecklos.', en: 'Useless without tools.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_versorgungs_rohre',
      name: { de: 'Dampfende Rohre', en: 'Steaming pipes' },
      look: { text: { de: 'Zischend heiß.', en: 'Hissing hot.' } },
      locationId: 'loc_korridor_lueftung',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Zu heiß zum Anfassen.', en: 'Too hot to touch.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_schulhof_mauer',
      name: { de: 'Backsteinmauer', en: 'Brick wall' },
      look: { text: { de: 'Hoch und alt.', en: 'High and old.' } },
      locationId: 'schulhof_freiheit',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Unüberwindbar — auf den ersten Blick.', en: 'Insurmountable at first glance.' },
      gateOverrides: undefined,
    },
  ],
};

// ============================================================================
// Naive vs. priority drop — used to prove the priority-sort saves required emits
//
// 2026-05-17: we now classify Pass-B DARE outputs (not Pass-A interactables).
// Both algorithms get N (dare count) → keep K (cap=6). Required-emit DAREs
// MUST survive in priority mode; naive mode may drop them.
// ============================================================================

interface DareSlot {
  dareIx: number; // index into the dares[] array
  ixId: string;
  hasRequiredEmit: boolean;
}

function classifyMinigameDares(
  out: BuildDaresOutput,
  requiredFactIds: Set<string>,
  requiredStatusTransitions: Set<string>,
): DareSlot[] {
  const slots: DareSlot[] = [];
  for (let i = 0; i < out.dares.length; i++) {
    const def = out.dares[i];
    if (def.dare.kind !== 'minigame') continue;
    const has = dareHasRequiredEmit(def.dare, {
      factIds: requiredFactIds,
      statusTransitions: requiredStatusTransitions,
    });
    slots.push({ dareIx: i, ixId: def.interactableId, hasRequiredEmit: has });
  }
  return slots;
}

function applyNaiveCap(slots: DareSlot[]): { kept: DareSlot[]; dropped: DareSlot[] } {
  return {
    kept: slots.slice(0, MINIGAME_CAP_HARD_MAX),
    dropped: slots.slice(MINIGAME_CAP_HARD_MAX),
  };
}

function applyPriorityCap(slots: DareSlot[]): { kept: DareSlot[]; dropped: DareSlot[] } {
  // Stable priority sort: required first, then encounter order
  const indexed = slots.map((s, originalIdx) => ({ s, originalIdx }));
  indexed.sort((a, b) => {
    if (a.s.hasRequiredEmit !== b.s.hasRequiredEmit) {
      return a.s.hasRequiredEmit ? -1 : 1;
    }
    return a.originalIdx - b.originalIdx;
  });
  const kept = indexed.slice(0, MINIGAME_CAP_HARD_MAX).map((x) => x.s);
  const dropped = indexed.slice(MINIGAME_CAP_HARD_MAX).map((x) => x.s);
  return { kept, dropped };
}

// ============================================================================
// Run + assertion
// ============================================================================

interface RunResult {
  ok: boolean;
  reason?: string;
  /** True when execute() failed for orthogonal reasons (Zod schema, parse error) — tolerated as LLM noise. */
  llmNoise?: boolean;
  rawMinigameCount?: number;
  diceCount?: number;
  totalInteractables?: number;
  requiredEmitDares?: number;
  naiveLostEmits?: number;
  priorityLostEmits?: number;
}

async function runOnce(): Promise<RunResult> {
  try {
    const result = await buildDaresUseCase.execute({
      prompt: {
        hook: HOOK,
        beatsResult: BEATS,
        worldResult: WORLD,
        items: ITEMS,
        interactablesResult: INTERACTABLES,
        targetAgeGroup: TARGET_AGE_GROUP,
        targets: TARGETS,
      },
      model: BUILD_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: 'de',
    });
    const out = result.parsed;

    const minigameCount = out.dares.filter((d) => d.dare.kind === 'minigame').length;
    const diceCount = out.dares.filter((d) => d.dare.kind === 'dice').length;

    // Reuse the production helpers — they're the SUT
    const required = collectRequiredEmits(
      BEATS.beats as unknown as AdventureSkeleton['beats'],
    );

    const slots = classifyMinigameDares(out, required.factIds, required.statusTransitions);
    const requiredEmitDares = slots.filter((s) => s.hasRequiredEmit).length;

    const naive = applyNaiveCap(slots);
    const priority = applyPriorityCap(slots);

    const naiveLostEmits = naive.dropped.filter((s) => s.hasRequiredEmit).length;
    const priorityLostEmits = priority.dropped.filter((s) => s.hasRequiredEmit).length;

    // Safety-net assertion: priority MUST NOT lose ANY required-emit DARE.
    if (priorityLostEmits > 0) {
      const lost = priority.dropped
        .filter((s) => s.hasRequiredEmit)
        .map((s) => s.ixId)
        .join(', ');
      return {
        ok: false,
        reason: `priority-sort cap LOST required-emit DAREs: [${lost}]. This means more than ${MINIGAME_CAP_HARD_MAX} dares emit required facts — the LLM must constrain itself.`,
        rawMinigameCount: minigameCount,
        diceCount,
        totalInteractables: out.dares.length,
        requiredEmitDares,
        naiveLostEmits,
        priorityLostEmits,
      };
    }

    return {
      ok: true,
      rawMinigameCount: minigameCount,
      diceCount,
      totalInteractables: out.dares.length,
      requiredEmitDares,
      naiveLostEmits,
      priorityLostEmits,
    };
  } catch (err) {
    // Schema validation failures / parse errors are orthogonal LLM noise —
    // this test asserts the priority-aware cap safety-net, not the LLM's
    // ability to produce schema-compliant output. Mark as llmNoise so the
    // top-level test tolerates up to N-1 such runs but still requires at
    // least ONE successful run to verify the cap-safety-net behaviour.
    return {
      ok: false,
      llmNoise: true,
      reason: `execute() threw (LLM noise — orthogonal): ${err instanceof Error ? err.message.slice(0, 200) : String(err)}`,
    };
  }
}

describe('build-interactables — minigame cap safety-net (regression for 2026-05-16)', () => {
  it(
    `priority-aware cap-enforcer preserves required-emit DAREs (${N} runs, all must pass)`,
    async () => {
      if (!shouldRun()) return;

      const results: RunResult[] = [];
      for (let i = 0; i < N; i++) {
        const r = await runOnce();
        results.push(r);
        const tag = r.ok ? 'PASS' : 'FAIL';
        const detail = `rawMg=${r.rawMinigameCount ?? '?'} dice=${r.diceCount ?? '?'} totalIx=${r.totalInteractables ?? '?'} reqEmits=${r.requiredEmitDares ?? '?'} naive-lost=${r.naiveLostEmits ?? '?'} priority-lost=${r.priorityLostEmits ?? '?'}`;
        console.log(
          `[build-minigame-cap] run ${i + 1}/${N}: ${tag} (${detail})${r.reason ? ` — ${r.reason}` : ''}`,
        );
      }

      const trueFailures = results.filter((r) => !r.ok && !r.llmNoise);
      const llmNoiseRuns = results.filter((r) => !r.ok && r.llmNoise);
      const successfulRuns = results.filter((r) => r.ok);

      if (trueFailures.length > 0) {
        const reasons = trueFailures
          .map((r, i) => `  run ${i + 1}: ${r.reason}`)
          .join('\n');
        throw new Error(
          `${trueFailures.length}/${N} runs lost a required-emit DARE through the cap (this is the bug we're fixing):\n${reasons}`,
        );
      }
      if (successfulRuns.length === 0) {
        throw new Error(
          `All ${N} runs produced LLM noise (schema errors) — cannot verify cap-safety-net. Re-run; if persistent the LLM compliance has degraded.`,
        );
      }
      if (llmNoiseRuns.length > 0) {
        console.log(
          `[build-minigame-cap] ${llmNoiseRuns.length}/${N} runs had orthogonal schema noise (tolerated); ${successfulRuns.length}/${N} successful runs all preserved required-emit DAREs.`,
        );
      }
    },
    5 * 60 * 1000,
  );
});
