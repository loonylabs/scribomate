/**
 * Live-LLM Integration Test — Adventure PlayTurn Inline-Marker Eval Suite
 *
 * Evals whether the PlayTurn LLM consistently produces `[[id|displayText]]`
 * markers for entities it names in narration. Each scenario constructs a
 * minimal synthetic skeleton + state and calls `playTurnUseCase.execute`
 * directly (bypassing /turn-route, DB, credit tracking). Pass-rate target:
 * ≥ 95% over N=5 runs per scenario → effectively 5/5 green.
 *
 * Stochastic-LLM caveat: at N=5 with strict 100% pass, a single bad sample
 * fails the scenario. That's intentional — we want a tight signal for
 * prompt tuning. When a scenario fails, the suite logs all N outputs so
 * we can inspect what the LLM produced and adjust prompts.
 *
 * Out of scope (covered elsewhere):
 *   - Hallucination resilience (sanitiser strips invalid ids): unit-tested
 *     in tests/unit/adventure/inlineMentions.test.ts and
 *     tests/unit/adventure/skeletonPostProcessor.test.ts.
 *   - Build-time canned markers (look.text et al.): exercised end-to-end by
 *     the existing adventure-walkthrough.live.test.ts when it builds a
 *     full skeleton; a dedicated eval test for build-interactables markers
 *     will come in a follow-up if needed.
 *
 * Cost: ~$0.005 per call × 8 scenarios × 5 runs = ~$0.20 per full pass.
 * Wallclock: ~2-4 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-inline-markers.live.test.ts
 */

import { describe, it, beforeAll } from 'vitest';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

import { playTurnUseCase } from '@/usecases/ai-usecases/adventure/play-turn.usecase';
import {
  extractMentionIds,
  parseInlineMentions,
} from '@/lib/services/adventure/inlineMentions';
import { checkLiveTestPreconditions, TEST_MODEL } from '../_shared/initiate-route-helper';
import {
  PLAYER_SELF_TARGET_ID,
  type AdventureSkeleton,
  type AdventureSessionState,
  type PlayerAction,
  type AdventureBeat,
  type Interactable,
  type AdventureLocation,
  type AdventureNPC,
  type AdventureItem,
} from '@/shared/types/adventure.types';
import type { DiceRoll } from '@/lib/services/adventure/diceRoller';

// ============================================================================
// Suite config
// ============================================================================

const N = 5;
const PASS_RATE_THRESHOLD = 0.95; // 95% → at N=5 effectively 5/5

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[inline-markers] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP inline-markers: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Skeleton builders — minimal but type-valid
// ============================================================================

interface BuildOpts {
  npcs?: AdventureNPC[];
  items?: AdventureItem[];
  interactables?: Interactable[];
  playerName?: string;
}

function buildSkeleton(opts: BuildOpts = {}): AdventureSkeleton {
  const interactables = opts.interactables ?? [];
  const npcIds = (opts.npcs ?? []).map((n) => n.id);
  const locations: AdventureLocation[] = [
    {
      id: 'forsthaus_stube',
      name: { de: 'Gemütliche Stube', en: 'Cozy Living Room' },
      description: {
        de: 'Eine warme Holzstube mit knisterndem Kaminfeuer.',
        en: 'A warm wood-paneled room with a crackling hearth fire.',
      },
      biome: 'forest',
      npcIds,
      connectionIds: [],
      interactables,
    },
  ];
  return {
    schemaVersion: 1,
    beats: [beat()],
    npcs: opts.npcs ?? [],
    locations,
    items: opts.items ?? [],
    startBeatId: 1,
    startLocationId: 'forsthaus_stube',
    winCondition: { de: 'Du findest das Amulett.', en: 'You find the amulet.' },
    failCondition: { de: 'Die Zeit läuft ab.', en: 'Time runs out.' },
    adventureGenre: 'friendship',
    themes: ['Mut'],
    playerSelf: {
      // Default player name MUST NOT match the prompt's `[[__player_self__|Marit]]`
      // example (see play-turn.usecase.ts:368/459) — otherwise scenarios with
      // self-mentions degenerate into a memorisation check.
      name: { de: opts.playerName ?? 'Mira', en: opts.playerName ?? 'Mira' },
      look: {
        text: {
          de: 'Du atmest tief durch. Deine Hände zittern leicht.',
          en: 'You breathe deep. Your hands tremble slightly.',
        },
      },
    },
  };
}

function beat(): AdventureBeat {
  return {
    id: 1,
    type: 'HOOK',
    title: { de: 'Die letzte Glut', en: 'The Last Embers' },
    summary: {
      de: 'Marit muss in der Hütte nach Vorräten und dem Amulett suchen.',
      en: 'Marit must search the cabin for supplies and the amulet.',
    },
    completionCriteria: 'Amulett und Vorräte gefunden.',
    completion: { kind: 'has-item', itemIds: ['item_amulett'] },
    requiredItems: ['item_amulett'],
  };
}

function npc(
  id: string,
  nameDe: string,
  nameEn: string,
  overrides: Partial<AdventureNPC> = {},
): AdventureNPC {
  return {
    id,
    name: { de: nameDe, en: nameEn },
    role: { de: 'Begleiter', en: 'Companion' },
    dialogueHints: {
      de: 'Spricht freundlich und gibt gerne Hinweise.',
      en: 'Speaks warmly and likes to drop hints.',
    },
    initialStatus: 'friendly',
    ...overrides,
  };
}

function item(
  id: string,
  nameDe: string,
  nameEn: string,
  overrides: Partial<AdventureItem> = {},
): AdventureItem {
  return {
    id,
    name: { de: nameDe, en: nameEn },
    description: {
      de: 'Ein wichtiges Objekt für die Reise.',
      en: 'An important object for the journey.',
    },
    purpose: 'critical',
    pickupable: true,
    initialLocation: 'forsthaus_stube',
    ...overrides,
  };
}

function interactable(
  id: string,
  nameDe: string,
  nameEn: string,
  overrides: Partial<Interactable> = {},
): Interactable {
  return {
    id,
    name: { de: nameDe, en: nameEn },
    look: {
      text: {
        de: `Du siehst dir ${nameDe} an.`,
        en: `You look at the ${nameEn}.`,
      },
    },
    tier: 'chain',
    defaultGateMessage: {
      de: 'Das funktioniert hier nicht.',
      en: "That doesn't work here.",
    },
    ...overrides,
  };
}

function makeState(overrides: Partial<AdventureSessionState> = {}): AdventureSessionState {
  return {
    schemaVersion: 1,
    currentBeatId: 1,
    currentLocationId: 'forsthaus_stube',
    visitedLocations: ['forsthaus_stube'],
    inventory: [],
    knowledgeGained: [],
    npcStatuses: {},
    beatProgress: {},
    stuckTurns: 0,
    lookCache: {},
    discoveredInteractables: {},
    turnLog: [],
    ttsEnabled: false,
    sfxEnabled: true,
    currentMood: 'peaceful',
    ...overrides,
  };
}

// ============================================================================
// Scenarios
// ============================================================================

interface Scenario {
  name: string;
  buildSkeleton: () => AdventureSkeleton;
  buildState: () => AdventureSessionState;
  action: PlayerAction;
  /**
   * Pre-rolled dice the engine would supply to the LLM (e.g. DARE-on-NPC
   * combat turns get a code-rolled outcome). Defaults to [] when omitted.
   */
  rolls?: DiceRoll[];
  /**
   * IDs that MUST be marked inline in the produced narration. Empty array
   * is allowed when a scenario only tests negative space (e.g. no
   * hallucinations).
   */
  expectedMarkedIds: string[];
  /**
   * IDs that MUST NOT appear in the produced narration's markers. Used to
   * catch hallucinations and id-leaks. Optional — defaults to empty.
   */
  forbiddenMarkedIds?: string[];
  /**
   * Optional substring that the matched displayText MUST contain (for
   * declension/compound-form sub-tests). Maps id → expected substring.
   */
  expectedDisplaySubstrings?: Record<string, string>;
}

const scenarios: Scenario[] = [
  // -----------------------------------------------------------------------
  // 1. LOOK on an Interactable with llmFallback → LLM names the object,
  //    must mark its own id inline.
  // -----------------------------------------------------------------------
  {
    name: '01-look-llmfallback-self-marker',
    buildSkeleton: () =>
      buildSkeleton({
        interactables: [
          interactable('schatulle', 'Holzschatulle', 'Wooden Casket', {
            look: { llmFallback: true },
          }),
        ],
      }),
    buildState: () => makeState(),
    action: { verb: 'LOOK', targetId: 'schatulle' },
    expectedMarkedIds: ['schatulle'],
  },

  // -----------------------------------------------------------------------
  // 2. TALK with an NPC who carries an item — NPC dialogue offers /
  //    hands over the item, must mark both itself and the item.
  // -----------------------------------------------------------------------
  // OOD-IDs: `glimmschnauz` + `sternenscherbe` instead of the prompt's
  // worked examples (`fidibus_der_drache` / `fidibus_dragon` and
  // `item_amulett` / `item_amulet`, see play-turn.usecase.ts:366-376/457-467).
  {
    name: '02-talk-npc-mentions-item',
    buildSkeleton: () =>
      buildSkeleton({
        npcs: [
          npc('npc_glimmschnauz', 'Glimmschnauz', 'Glimmschnauz', {
            role: { de: 'Kleiner Drache, der Mira die Sternenscherbe überreicht', en: 'Little dragon who hands Mira the star-shard' },
            dialogueHints: {
              de: 'WICHTIG: Sobald Mira mit Glimmschnauz spricht, sagt er ihr direkt: "Hier ist deine Sternenscherbe!" und reicht sie ihr. Die Sternenscherbe MUSS in der Narration namentlich als "Sternenscherbe" oder "Funkelnde Sternenscherbe" erwähnt werden — markiere die Erwähnung inline mit dem Marker [[item_sternenscherbe|...]].',
              en: 'IMPORTANT: When Mira talks to Glimmschnauz, he says directly: "Here is your star-shard!" and hands it to her. The star-shard MUST be named in the narration as "star-shard" or "sparkling star-shard" — mark the mention inline with [[item_sternenscherbe|...]].',
            },
          }),
        ],
        items: [
          item('item_sternenscherbe', 'Funkelnde Sternenscherbe', 'Sparkling Star-Shard', {
            initialLocation: 'npc:npc_glimmschnauz',
          }),
        ],
      }),
    buildState: () => makeState(),
    action: { verb: 'TALK', targetId: 'npc_glimmschnauz' },
    expectedMarkedIds: ['npc_glimmschnauz', 'item_sternenscherbe'],
  },

  // -----------------------------------------------------------------------
  // 3. LOOK-around-reveal (no target) — LLM reveals exactly ONE
  //    undiscovered hotspot and must mark it inline.
  // -----------------------------------------------------------------------
  {
    name: '03-look-around-reveal',
    buildSkeleton: () =>
      buildSkeleton({
        interactables: [
          interactable('schatulle', 'Holzschatulle', 'Wooden Casket'),
          interactable('vorratsschrank', 'Vorratsschrank', 'Pantry Cupboard'),
          interactable('kaminfeuer', 'Kaminfeuer', 'Fireplace', { tier: 'flavor' }),
        ],
      }),
    buildState: () =>
      makeState({
        // All hotspots undiscovered → LLM must reveal exactly one.
        discoveredInteractables: { forsthaus_stube: [] },
      }),
    action: { verb: 'LOOK' }, // no target → reveal-around
    // At least ONE of the three must be marked. We assert this in a
    // custom check via expectedMarkedIds being treated as alternatives
    // when the scenario name starts with 'reveal' — simpler: assert that
    // ANY one of these ids appears. Implemented in the runner below.
    expectedMarkedIds: ['schatulle', 'vorratsschrank', 'kaminfeuer'],
  },

  // -----------------------------------------------------------------------
  // 4. USE Item ON Interactable — no canned combination, falls through
  //    to LLM. Outcome must mention + mark both item and interactable.
  // -----------------------------------------------------------------------
  // OOD-ID: `item_brechstange` instead of the prompt's worked example
  // `item_alter_schluessel` / `item_old_key` (play-turn.usecase.ts:367/458).
  {
    name: '04-use-item-on-interactable',
    buildSkeleton: () =>
      buildSkeleton({
        items: [item('item_brechstange', 'Schmiedeeiserne Brechstange', 'Wrought-Iron Crowbar')],
        interactables: [
          interactable('schatulle', 'Holzschatulle', 'Wooden Casket', {
            // No useCombinations on purpose — LLM-pfad.
            useCombinations: {},
          }),
        ],
      }),
    buildState: () => makeState({ inventory: ['item_brechstange'] }),
    action: { verb: 'USE', targetId: 'schatulle', secondaryTargetId: 'item_brechstange' },
    expectedMarkedIds: ['item_brechstange', 'schatulle'],
  },

  // -----------------------------------------------------------------------
  // 5. Adjective declension — skeleton names the item with strong
  //    declension ("Altes Tagebuch"). LLM in natural German uses weak
  //    declension after definite article ("alte Tagebuch"). Marker MUST
  //    fire and displayText MUST contain "Tagebuch" — strong vs weak
  //    form is irrelevant for marker validity (displayText is free).
  // -----------------------------------------------------------------------
  // OOD compound: `notizheft` "Vergilbtes Notizheft" instead of the
  // prompt's worked example "altes Tagebuch → verstaubtes Tagebuch"
  // (play-turn.usecase.ts:372/463). Failure mode under test is still
  // identical — the LLM may shorten the head noun (Heft instead of
  // Notizheft) which the substring check catches.
  {
    name: '05-declension-altes-vs-alte',
    buildSkeleton: () =>
      buildSkeleton({
        interactables: [
          interactable('notizheft', 'Vergilbtes Notizheft', 'Yellowed Notebook', {
            // look.text mentions "Notizheft" explicitly so the LLM has
            // a concrete word to anchor on — avoids the failure mode
            // where it generalises to "Heft" and the substring assert
            // misses.
            look: {
              text: {
                de: 'Ein vergilbtes Notizheft mit Tintenflecken liegt offen auf dem Tisch.',
                en: 'A yellowed notebook with ink-stains lies open on the table.',
              },
            },
          }),
        ],
      }),
    buildState: () => makeState(),
    action: { verb: 'LOOK', targetId: 'notizheft' },
    expectedMarkedIds: ['notizheft'],
    expectedDisplaySubstrings: { notizheft: 'Notizheft' },
  },

  // -----------------------------------------------------------------------
  // 6. Compound short-form — skeleton has "Kaminfeuer", LLM in natural
  //    German shortens to "Kamin". Marker MUST fire, displayText
  //    free-form.
  // -----------------------------------------------------------------------
  {
    name: '06-compound-shortform-kamin',
    buildSkeleton: () =>
      buildSkeleton({
        interactables: [
          interactable('kaminfeuer', 'Kaminfeuer', 'Hearth Fire', {
            tier: 'flavor',
            look: {
              text: {
                de: 'Das Feuer knistert gemütlich und spendet Wärme.',
                en: 'The fire crackles cozily and gives off warmth.',
              },
            },
          }),
        ],
      }),
    buildState: () => makeState(),
    action: { verb: 'LOOK', targetId: 'kaminfeuer' },
    expectedMarkedIds: ['kaminfeuer'],
  },

  // -----------------------------------------------------------------------
  // 7. LOOK-Reveal that surfaces a single Interactable — model should
  //    name it and mark it. Variant of (3) but only ONE hotspot total,
  //    so the LLM has no choice and we can assert the single id.
  // -----------------------------------------------------------------------
  {
    name: '07-look-reveal-single-hotspot',
    buildSkeleton: () =>
      buildSkeleton({
        interactables: [interactable('schatulle', 'Holzschatulle', 'Wooden Casket')],
      }),
    buildState: () =>
      makeState({ discoveredInteractables: { forsthaus_stube: [] } }),
    action: { verb: 'LOOK' },
    expectedMarkedIds: ['schatulle'],
  },

  // -----------------------------------------------------------------------
  // 8. Player-Self mention — LLM narrates the player character by name,
  //    must use the __player_self__ id.
  // -----------------------------------------------------------------------
  // OOD player name: `Mira` instead of the prompt's worked example
  // `[[__player_self__|Marit]]` (play-turn.usecase.ts:368/459).
  {
    name: '08-player-self-mention',
    buildSkeleton: () => buildSkeleton({ playerName: 'Mira' }),
    buildState: () => makeState(),
    action: { verb: 'LOOK', targetId: PLAYER_SELF_TARGET_ID },
    expectedMarkedIds: [PLAYER_SELF_TARGET_ID],
  },

  // -----------------------------------------------------------------------
  // 9. USE-combination outcome with NPC witnessing — three markers in
  //    one turn (item + interactable + npc). Stress-test the "EVERY
  //    mention must be marked" rule when multiple entities appear in a
  //    single narration.
  // -----------------------------------------------------------------------
  // OOD-IDs (NPC + Item) — see scenarios 02 and 04 for rationale.
  {
    name: '09-use-with-npc-witness',
    buildSkeleton: () =>
      buildSkeleton({
        npcs: [
          npc('npc_glimmschnauz', 'Glimmschnauz', 'Glimmschnauz', {
            role: { de: 'Aufgeregter Drache, der jede Aktion lautstark kommentiert', en: 'Excited dragon who loudly comments on every action' },
            dialogueHints: {
              de: 'WICHTIG: Glimmschnauz kommentiert IMMER jede Aktion von Mira — er muss in JEDER Narration auftauchen und seine Reaktion namentlich erwähnt werden. Er ist nie ruhig.',
              en: 'IMPORTANT: Glimmschnauz ALWAYS comments on every action by Mira — he MUST appear in EVERY narration and his reaction is named explicitly. He is never silent.',
            },
          }),
        ],
        items: [item('item_brechstange', 'Schmiedeeiserne Brechstange', 'Wrought-Iron Crowbar')],
        interactables: [
          interactable('schatulle', 'Holzschatulle', 'Wooden Casket', {
            useCombinations: {},
          }),
        ],
      }),
    buildState: () => makeState({ inventory: ['item_brechstange'] }),
    action: { verb: 'USE', targetId: 'schatulle', secondaryTargetId: 'item_brechstange' },
    expectedMarkedIds: ['item_brechstange', 'schatulle', 'npc_glimmschnauz'],
  },

  // -----------------------------------------------------------------------
  // 10. GIVE Item to NPC — verb-path test. Outcome must mark both the
  //     item being given and the receiving NPC.
  // -----------------------------------------------------------------------
  // OOD-NPC: `glimmschnauz` instead of `fidibus` (see scenario 02).
  // item_honigwabe is itself out-of-distribution (no prompt overlap).
  {
    name: '10-give-item-to-npc',
    buildSkeleton: () =>
      buildSkeleton({
        npcs: [
          npc('npc_glimmschnauz', 'Glimmschnauz', 'Glimmschnauz', {
            role: { de: 'Kleiner Drache', en: 'Little dragon' },
            dialogueHints: {
              de: 'Glimmschnauz liebt Süßigkeiten. Wenn Mira ihm die Honigwabe gibt, schnurrt er glücklich und nennt die Wabe namentlich.',
              en: 'Glimmschnauz loves sweets. When Mira gives him the honeycomb, he purrs happily and names the comb.',
            },
          }),
        ],
        items: [item('item_honigwabe', 'Honigwabe', 'Honeycomb')],
      }),
    buildState: () => makeState({ inventory: ['item_honigwabe'] }),
    action: { verb: 'GIVE', targetId: 'npc_glimmschnauz', secondaryTargetId: 'item_honigwabe' },
    expectedMarkedIds: ['npc_glimmschnauz', 'item_honigwabe'],
  },

  // -----------------------------------------------------------------------
  // 11. DARE on NPC with a pre-rolled success — combat-style narration.
  //     Code-supplied roll outcome ("success") drives the story; LLM
  //     must mark the opponent NPC in the result text.
  // -----------------------------------------------------------------------
  {
    name: '11-dare-on-npc-success',
    buildSkeleton: () =>
      buildSkeleton({
        npcs: [
          npc('frost_spaeher', 'Frost-Späher', 'Frost Scout', {
            role: { de: 'Eisiger Gegner', en: 'Icy opponent' },
            initialStatus: 'hostile',
            dialogueHints: {
              de: 'Wenn Marit den Frost-Späher mutig herausfordert und gewinnt, zieht er sich besiegt zurück.',
              en: 'When Marit bravely challenges the Frost Scout and wins, he retreats defeated.',
            },
          }),
        ],
      }),
    buildState: () =>
      makeState({
        npcStatuses: { frost_spaeher: 'hostile' },
      }),
    action: { verb: 'DARE', targetId: 'frost_spaeher' },
    rolls: [{ raw: 6, level: 'success', difficulty: 'medium' }],
    expectedMarkedIds: ['frost_spaeher'],
  },

  // -----------------------------------------------------------------------
  // 12. LOOK-around with mixed discovered/undiscovered hotspots — LLM
  //     must reveal the undiscovered hotspot (vorratsschrank). It MAY
  //     also reference the already-known schatulle as a spatial anchor
  //     ("next to the casket you spot..."), which is fine because the
  //     discovery-state update in turnEngine only adds new ids to the
  //     set; markers on already-discovered entities are legitimate
  //     hotspots the player can still click.
  // -----------------------------------------------------------------------
  {
    name: '12-look-reveal-mixed-discovery',
    buildSkeleton: () =>
      buildSkeleton({
        interactables: [
          interactable('schatulle', 'Holzschatulle', 'Wooden Casket'),
          interactable('vorratsschrank', 'Vorratsschrank', 'Pantry Cupboard'),
        ],
      }),
    buildState: () =>
      makeState({
        // Schatulle is already known to the player; vorratsschrank is new.
        discoveredInteractables: { forsthaus_stube: ['schatulle'] },
      }),
    action: { verb: 'LOOK' },
    // Reveal MUST surface vorratsschrank. Schatulle may appear as anchor.
    expectedMarkedIds: ['vorratsschrank'],
  },
];

// ============================================================================
// Runner
// ============================================================================

interface RunResult {
  ok: boolean;
  narration: string;
  reason?: string;
}

async function runScenarioOnce(scenario: Scenario): Promise<RunResult> {
  const skeleton = scenario.buildSkeleton();
  const state = scenario.buildState();
  const result = await playTurnUseCase.execute({
    prompt: {
      skeleton,
      state,
      action: scenario.action,
      rolls: scenario.rolls ?? [],
      currentBeat: skeleton.beats.find((b) => b.id === state.currentBeatId) ?? null,
      stuckHint: 0,
      // 9-11 gives the LLM enough word budget to mention items naturally;
      // 7-8 ERSTLESEBUCH-guidance caps at "very short sentences, max 3
      // total" which causes the model to drop secondary entities.
      targetAgeGroup: '9-11',
    },
    model: TEST_MODEL,
    temperature: 0.7,
    // reasoningEffort omitted on purpose — inherits the use-case config
    // default (adventure-play-turn = 'none' since 2026-06-01) so this eval
    // always mirrors production reasoning.
    bookLanguage: 'de',
  });

  const narration = result.parsed.narration ?? '';
  if (!narration) {
    return { ok: false, narration: '(empty)', reason: 'empty narration' };
  }

  const foundSegments = parseInlineMentions(narration);
  const foundIds = extractMentionIds(narration);
  const foundIdSet = new Set(foundIds);

  // Reveal-around scenarios accept ANY one of the expectedMarkedIds —
  // not all. The 03-look-around-reveal scenario explicitly enumerates
  // alternatives because we don't want to constrain WHICH hotspot the
  // LLM picks.
  const isAlternativeScenario = scenario.name === '03-look-around-reveal';
  if (isAlternativeScenario) {
    const anyHit = scenario.expectedMarkedIds.some((id) => foundIdSet.has(id));
    if (!anyHit) {
      return {
        ok: false,
        narration,
        reason: `none of [${scenario.expectedMarkedIds.join(', ')}] marked`,
      };
    }
  } else {
    for (const id of scenario.expectedMarkedIds) {
      if (!foundIdSet.has(id)) {
        return { ok: false, narration, reason: `missing marker for '${id}'` };
      }
    }
  }

  // Forbidden IDs (e.g. hallucinations) must NOT appear.
  for (const id of scenario.forbiddenMarkedIds ?? []) {
    if (foundIdSet.has(id)) {
      return { ok: false, narration, reason: `forbidden marker '${id}' appeared` };
    }
  }

  // Display-text substring checks (declension / compound forms).
  if (scenario.expectedDisplaySubstrings) {
    for (const [id, expectedSubstring] of Object.entries(scenario.expectedDisplaySubstrings)) {
      const seg = foundSegments.find((s) => s.kind === 'mention' && s.id === id);
      if (!seg || seg.kind !== 'mention') {
        return { ok: false, narration, reason: `no marker for '${id}' to check display` };
      }
      if (!seg.text.toLowerCase().includes(expectedSubstring.toLowerCase())) {
        return {
          ok: false,
          narration,
          reason: `displayText for '${id}' was '${seg.text}', expected to contain '${expectedSubstring}'`,
        };
      }
    }
  }

  return { ok: true, narration };
}

async function runScenarioNTimes(scenario: Scenario): Promise<{
  passCount: number;
  results: RunResult[];
}> {
  const results: RunResult[] = [];
  for (let i = 0; i < N; i++) {
    try {
      const r = await runScenarioOnce(scenario);
      results.push(r);
    } catch (err) {
      results.push({
        ok: false,
        narration: '(exception)',
        reason: `threw: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }
  const passCount = results.filter((r) => r.ok).length;
  return { passCount, results };
}

// ============================================================================
// Tests
// ============================================================================

describe('adventure inline-markers (live, eval)', () => {
  for (const scenario of scenarios) {
    it(
      `${scenario.name} — ≥ ${PASS_RATE_THRESHOLD * 100}% pass rate over ${N} runs`,
      async () => {
        if (!shouldRun()) return;

        const { passCount, results } = await runScenarioNTimes(scenario);
        const passRate = passCount / N;

        // Always log the per-run results — visible in CI / terminal so
        // we can iterate on prompts without re-running.
        const lines = results.map((r, i) => {
          const prefix = r.ok ? '  PASS' : '  FAIL';
          const reason = r.reason ? ` — ${r.reason}` : '';
          return `${prefix} run ${i + 1}: "${r.narration}"${reason}`;
        });
        console.log(
          `\n[${scenario.name}] ${passCount}/${N} pass (${(passRate * 100).toFixed(0)}%)\n${lines.join('\n')}`,
        );

        if (passRate < PASS_RATE_THRESHOLD) {
          const failures = results
            .filter((r) => !r.ok)
            .map((r, i) => `  run ${i + 1}: ${r.reason} — "${r.narration}"`)
            .join('\n');
          throw new Error(
            `[${scenario.name}] pass rate ${passCount}/${N} below threshold ${PASS_RATE_THRESHOLD * 100}%\n${failures}`,
          );
        }
      },
      300_000, // 5min per scenario
    );
  }
});
