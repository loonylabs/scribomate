/**
 * Live-LLM Integration Test — Adventure Build-Self Inline-Marker Eval Suite
 *
 * Sister suite to adventure-inline-markers.live.test.ts. That suite covers
 * the PlayTurn-side LLM (runtime narration). This one covers the BUILD-side
 * LLM (build-self pass) — specifically whether the canned playerSelf
 * narrations (look.text / talkSeeds[].response / dares[].*.narration /
 * useCombinations[].narration) consistently honour the marker contract.
 *
 * Why this suite exists: a real adventure build was observed where
 * playerSelf.talkSeeds[0].response mentioned "Oma" without an inline
 * marker, while another seed in the same build correctly marked
 * `[[<id>|Frau Grummelschmidt]]`. Inconsistency means hotspots silently
 * disappear from canned text, which the runtime sanitiser cannot recover
 * (the sanitiser strips invalid markers, it does not add missing ones).
 *
 * Each scenario calls `buildSelfUseCase.execute` directly with a synthetic
 * hook / beatsResult / items input, then asserts marker rules over the
 * combined narration set of the produced playerSelf block. Pass-rate
 * target: ≥ 95% over N=5 runs per scenario.
 *
 * The suite has two scenario classes:
 *   - 01-04: in-distribution (Marit + "Mamas Brief"). The current
 *     build-self prompt embeds `item_mamas_brief` as a concrete marker
 *     example, so these scenarios share surface details with the prompt.
 *   - 05-07: out-of-distribution (mystery / comedy / friendship genres
 *     with completely different protagonists, settings, item IDs, and
 *     head nouns). These exist specifically to catch prompt-overfitting
 *     — if the LLM only memorised the worked example, OOD will fail
 *     while in-distribution passes.
 *
 * Stochastic-LLM caveat: at N=5 with strict 95% pass, a single bad sample
 * fails the scenario. That's intentional — tight signal for prompt tuning.
 *
 * Cost: ~$0.004 per call × 7 scenarios × 5 runs = ~$0.14 per full pass.
 * Wallclock: ~4-5 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-build-self-markers.live.test.ts
 */

import { describe, it, beforeAll } from 'vitest';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

import { buildSelfUseCase } from '@/usecases/ai-usecases/adventure/build-self.usecase';
import {
  extractMentionIds,
  parseInlineMentions,
} from '@/lib/services/adventure/inlineMentions';
import { checkLiveTestPreconditions, TEST_MODEL } from '../_shared/initiate-route-helper';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type {
  BuildBeatsOutput,
  BuildItemsOutput,
  BuildSelfOutput,
  BuildWorldOutput,
  BuildInteractablesOutput,
} from '@/lib/api/schemas/adventure.schemas';

// ============================================================================
// Suite config
// ============================================================================

const N = 5;
const PASS_RATE_THRESHOLD = 0.95;

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-self-markers] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-self-markers: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Input builders — minimal but type-valid build-self prompt context
// ============================================================================

interface BuildOpts {
  // ---- Item (when itemId is set, the item is included in the build input) ----
  itemId?: string;
  itemNameDe?: string;
  itemDescriptionDe?: string;
  // ---- Manifest fact ----
  factId?: string;
  factSummaryHint?: string;
  // ---- Hook framing ----
  hookSummaryDe?: string;
  winConditionDraft?: string;
  centralConflict?: string;
  keyLocationHints?: string[];
  protagonistName?: string;
  archetypeDe?: string;
  internalArcHint?: string;
  themes?: string[];
  adventureGenre?: AdventureHook['adventureGenre'];
  // ---- Beat / location wiring ----
  locationId?: string;
  locationBiome?: string;
  beat1TitleDe?: string;
  beat1SummaryDe?: string;
  beat1CompletionCriteria?: string;
  beat2TitleDe?: string;
  beat2SummaryDe?: string;
  beat2CompletionCriteria?: string;
}

// Default setting = the "Marit + Mamas Brief" frame that scenarios 01-04
// use. OOD scenarios override every field. Kept centralised so adding a
// new field forces a deliberate decision per scenario.
const DEFAULTS = {
  hookSummaryDe:
    'Marit muss in der Hütte ihrer Oma einen alten Brief finden, der ihr Mut macht.',
  hookSummaryEn:
    'Marit must find an old letter from her grandma in the cabin to gather courage.',
  winConditionDraft: 'Marit findet den Brief.',
  centralConflict: 'Selbstzweifel vs. innerer Mut.',
  keyLocationHints: ['Hütte'],
  protagonistName: 'Marit',
  archetypeDe: 'Schüchterne Heldin mit verborgenem Mut',
  archetypeEn: 'Shy hero with hidden courage',
  internalArcHint:
    'Marit erinnert sich an die Worte ihrer Oma und schöpft daraus Mut.',
  themes: ['Mut', 'Erinnerung'] as string[],
  adventureGenre: 'friendship' as AdventureHook['adventureGenre'],
  locationId: 'huette',
  locationBiome: 'forest',
  beat1TitleDe: 'Die stille Hütte',
  beat1SummaryDe: 'Marit betritt die Hütte ihrer Oma.',
  beat1CompletionCriteria: 'Marit ist in der Hütte.',
  beat2TitleDe: 'Das Schweigen brechen',
  beat2SummaryDe:
    'Marit sucht den Brief und überwindet ihren inneren Widerstand.',
  beat2CompletionCriteria: 'Marit hat den Brief gefunden und Mut geschöpft.',
  factId: 'fact_mut_gefunden',
  factSummaryHint: 'Marit hat den Mut gefunden, weiterzumachen.',
  itemNameDe: 'Mamas alter Brief',
  itemDescriptionDe:
    'Ein vergilbter Brief, der Marit an die Worte ihrer Mutter erinnert.',
};

function makeHook(opts: BuildOpts = {}): AdventureHook {
  return {
    id: 'hook_eval',
    title: { de: 'Eval-Hook', en: 'Eval Hook' },
    pitch: { de: 'Eval-Pitch', en: 'Eval pitch' },
    summary: {
      de: opts.hookSummaryDe ?? DEFAULTS.hookSummaryDe,
      en: DEFAULTS.hookSummaryEn,
    },
    protagonistEntityId: 'ent-1',
    mainCharacterEntityIds: ['ent-1'],
    keyLocationHints: opts.keyLocationHints ?? DEFAULTS.keyLocationHints,
    winConditionDraft: opts.winConditionDraft ?? DEFAULTS.winConditionDraft,
    centralConflict: opts.centralConflict ?? DEFAULTS.centralConflict,
    failConditionHint: undefined,
    adventureGenre: opts.adventureGenre ?? DEFAULTS.adventureGenre,
    themes: opts.themes ?? DEFAULTS.themes,
    naturalSize: 'compact',
    sourceSectionIds: ['sec-1'],
    playerArchetype: {
      de: opts.archetypeDe ?? DEFAULTS.archetypeDe,
      en: DEFAULTS.archetypeEn,
    },
    internalArcHint: opts.internalArcHint ?? DEFAULTS.internalArcHint,
    playerEntityId: 'ent-1',
    narrativeFraming: 'side-quest',
  };
}

function makeBeatsResult(opts: BuildOpts = {}): BuildBeatsOutput {
  const factId = opts.factId ?? DEFAULTS.factId;
  const factSummary = opts.factSummaryHint ?? DEFAULTS.factSummaryHint;
  const locationId = opts.locationId ?? DEFAULTS.locationId;
  return {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: { de: opts.beat1TitleDe ?? DEFAULTS.beat1TitleDe, en: 'Beat 1' },
        summary: {
          de: opts.beat1SummaryDe ?? DEFAULTS.beat1SummaryDe,
          en: 'Beat 1 summary.',
        },
        completionCriteria:
          opts.beat1CompletionCriteria ?? DEFAULTS.beat1CompletionCriteria,
        completion: { kind: 'visited-location', locationIds: [locationId] },
      },
      {
        id: 2,
        type: 'DISCOVERY',
        title: { de: opts.beat2TitleDe ?? DEFAULTS.beat2TitleDe, en: 'Beat 2' },
        summary: {
          de: opts.beat2SummaryDe ?? DEFAULTS.beat2SummaryDe,
          en: 'Beat 2 summary.',
        },
        completionCriteria:
          opts.beat2CompletionCriteria ?? DEFAULTS.beat2CompletionCriteria,
        completion: {
          kind: 'has-knowledge',
          factIds: [factId],
        },
      },
    ],
    startBeatId: 1,
    winCondition: {
      de: opts.winConditionDraft ?? DEFAULTS.winConditionDraft,
      en: 'Win.',
    },
    failCondition: { de: 'Aufgeben.', en: 'Give up.' },
    manifest: {
      npcs: [],
      locations: [
        { id: locationId, biomeHint: opts.locationBiome ?? DEFAULTS.locationBiome },
      ],
      items: [],
      facts: [{ id: factId, summaryHint: factSummary }],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;
}

function makeItems(opts: BuildOpts = {}): BuildItemsOutput['items'] {
  if (!opts.itemId) return [];
  return [
    {
      id: opts.itemId,
      name: { de: opts.itemNameDe ?? DEFAULTS.itemNameDe, en: 'Item' },
      description: {
        de: opts.itemDescriptionDe ?? DEFAULTS.itemDescriptionDe,
        en: 'An important object.',
      },
      purpose: 'critical',
      requiredForBeat: undefined,
      pickupable: true,
      initialLocation: opts.locationId ?? DEFAULTS.locationId,
    },
  ] as unknown as BuildItemsOutput['items'];
}

// ============================================================================
// Validator helpers — reusable across scenarios
// ============================================================================

/**
 * Builds a validator that asserts: whenever the German `headNoun` appears
 * in any playerSelf narration (case-insensitive substring), the
 * surrounding text must be inside a `[[<itemId>|...]]` marker. Naked
 * mentions outside markers fail the run.
 *
 * Used by both the in-distribution scenario (`brief`) and the OOD
 * scenarios (`feder`, `münze`, `pfeife`) so that a single LLM behaviour
 * is tested across multiple input shapes — if the model has merely
 * memorised the prompt's "Mamas Brief" example, OOD scenarios will
 * fail while the in-distribution one passes.
 */
function makeItemMentionValidator(
  itemId: string,
  headNoun: string,
): (out: BuildSelfOutput, narrations: string[]) => string | null {
  return (_out, narrations) => {
    const headLower = headNoun.toLowerCase();
    for (const narration of narrations) {
      if (!narration.toLowerCase().includes(headLower)) continue;
      const ids = new Set(extractMentionIds(narration));
      if (ids.has(itemId)) {
        // At least one mention is marked — confirm there is no NAKED
        // repeat in the same string by stripping marker segments and
        // re-checking the plain-text remainder.
        const segments = parseInlineMentions(narration);
        const plainText = segments
          .filter((s) => s.kind === 'text')
          .map((s) => s.text)
          .join(' ')
          .toLowerCase();
        if (plainText.includes(headLower)) {
          return `narration has marker + NAKED repeat of "${headNoun}": "${narration}"`;
        }
        continue;
      }
      // Item id missing entirely → unmarked mention.
      return `narration mentions "${headNoun}" outside a marker: "${narration}"`;
    }
    return null;
  };
}

// ============================================================================
// Scenarios
// ============================================================================

interface Scenario {
  name: string;
  opts: BuildOpts;
  /**
   * Per-scenario validation function. Returns null on PASS, or a reason
   * string on FAIL. Receives the parsed BuildSelfOutput and a list of all
   * narration strings extracted from the playerSelf block.
   */
  validate: (output: BuildSelfOutput, narrations: string[]) => string | null;
}

const scenarios: Scenario[] = [
  // -------------------------------------------------------------------------
  // 1. Item-mention contract — if a critical item appears in any playerSelf
  //    narration by name (case-insensitive substring on the item's German
  //    head noun), it MUST be wrapped in a [[item-id|...]] marker. The
  //    prompt explicitly lists the item in the ITEMS-section and allows
  //    referencing it in talkSeeds / dares / useCombinations narrations.
  //
  //    The internalArcHint mentions "Mamas Brief" thematically, so the LLM
  //    is heavily nudged to reference it — but it's free to choose not to.
  //    Both outcomes (referenced + marked) OR (not referenced) pass; only
  //    (referenced + NOT marked) fails.
  // -------------------------------------------------------------------------
  {
    name: '01-item-mentioned-must-be-marked',
    opts: {
      itemId: 'item_mamas_brief',
      itemNameDe: 'Mamas alter Brief',
      internalArcHint:
        'Marit erinnert sich an Mamas alten Brief und schöpft daraus Mut.',
    },
    validate: makeItemMentionValidator('item_mamas_brief', 'brief'),
  },

  // -------------------------------------------------------------------------
  // 2. No self-marker — the prompt explicitly forbids `__player_self__`
  //    markers in playerSelf narrations (the player IS the player-self,
  //    a self-reference marker would be nonsensical). This MUST hold
  //    100% of the time; it's a hard rule, not a stylistic preference.
  // -------------------------------------------------------------------------
  {
    name: '02-no-player-self-marker',
    opts: {
      itemId: 'item_mamas_brief',
      itemNameDe: 'Mamas alter Brief',
    },
    validate: (_out, narrations) => {
      for (const narration of narrations) {
        const ids = new Set(extractMentionIds(narration));
        if (ids.has(PLAYER_SELF_TARGET_ID)) {
          return `narration contains forbidden self-marker: "${narration}"`;
        }
      }
      return null;
    },
  },

  // -------------------------------------------------------------------------
  // 3. revealsKnowledge.id must reference a known fact — when a talkSeed
  //    declares `revealsKnowledge`, the `id` must come from the manifest
  //    facts list passed in the prompt (`fact_mut_gefunden`). Hallucinated
  //    fact ids would create dangling beat-trigger references at runtime
  //    (Beat 2 here completes on `has-knowledge: fact_mut_gefunden`, so a
  //    misspelled id breaks reachability).
  //
  //    Scenario passes if EITHER no seed declares revealsKnowledge OR
  //    every declared id is in {fact_mut_gefunden}.
  // -------------------------------------------------------------------------
  {
    name: '03-revealsKnowledge-uses-real-factId',
    opts: {
      factId: 'fact_mut_gefunden',
      factSummaryHint: 'Marit hat den Mut gefunden.',
    },
    validate: (out, _narrations) => {
      const validFactIds = new Set(['fact_mut_gefunden']);
      const seeds = out.playerSelf.talkSeeds ?? [];
      for (const seed of seeds) {
        if (!seed.revealsKnowledge) continue;
        if (!validFactIds.has(seed.revealsKnowledge.id)) {
          return `talkSeed "${seed.id}" reveals unknown fact "${seed.revealsKnowledge.id}" (allowed: ${[...validFactIds].join(', ')})`;
        }
      }
      return null;
    },
  },

  // -------------------------------------------------------------------------
  // 4. At least one populated content block — the prompt has a HARD
  //    constraint: at least one of talkSeeds / dares / useCombinations
  //    must be non-empty, otherwise the playerSelf is "useless to the
  //    player". Empty triple = build is broken.
  // -------------------------------------------------------------------------
  {
    name: '04-at-least-one-content-block',
    opts: {
      itemId: 'item_mamas_brief',
      itemNameDe: 'Mamas alter Brief',
    },
    validate: (out, _narrations) => {
      const ps = out.playerSelf;
      const seedsCount = ps.talkSeeds?.length ?? 0;
      const daresCount = ps.dares?.length ?? 0;
      const useCombosCount = Object.keys(ps.useCombinations ?? {}).length;
      if (seedsCount + daresCount + useCombosCount === 0) {
        return 'playerSelf has empty talkSeeds + dares + useCombinations';
      }
      return null;
    },
  },

  // -------------------------------------------------------------------------
  // OUT-OF-DISTRIBUTION SCENARIOS (05-07)
  //
  // The current build-self prompt embeds `item_mamas_brief` as a concrete
  // marker example. Scenario 01 above passes that exact case. The three
  // OOD scenarios swap EVERY surface detail — protagonist, setting, genre,
  // item id, item name, head noun — so a pass-rate ≥ 95% across them
  // demonstrates that the LLM internalised the marker rule, not just
  // pattern-matched the prompt's worked example.
  //
  // Each OOD scenario keeps the same validator shape (item-mention →
  // must be marked), only the surface data differs.
  // -------------------------------------------------------------------------

  // 05 — Mystery / library / "Wachssiegel" (wax seal) (Joscha)
  // OOD-DISCIPLINE NOTE: item ID, item name and head noun ("siegel") are
  // deliberately NOT a prompt example — the prompt names `item_kraehenfeder`
  // / "Schwarze Krähenfeder" / "Feder" (black crow feather / feather) as the
  // worked example of the marker rule. Reproducing that surface form here would
  // collapse the scenario from OOD to in-distribution (the LLM copies the
  // example verbatim instead of transferring the rule). "Siegel" (seal) also has
  // no idiomatic comparison bias (unlike "leicht/zart wie eine Feder" — "light/
  // delicate as a feather" → which produced naked-comparison sentences before the switch).
  {
    name: '05-ood-siegel-mystery',
    opts: {
      itemId: 'item_wachssiegel',
      itemNameDe: 'Zerbrochenes Wachssiegel',
      itemDescriptionDe:
        'Ein rotes, an einer Stelle abgebrochenes Wachssiegel mit einem winzigen eingeprägten Symbol — Joschas Bruder hat es zurückgelassen.',
      hookSummaryDe:
        'Joscha durchsucht die alte Dorfbibliothek nach Hinweisen seines verschollenen Bruders. Das Wachssiegel ist sein einziger Anhaltspunkt.',
      winConditionDraft: 'Joscha entschlüsselt die Botschaft seines Bruders.',
      centralConflict: 'Vergessen vs. Wissen.',
      keyLocationHints: ['Dorfbibliothek'],
      protagonistName: 'Joscha',
      archetypeDe: 'Nachdenklicher Spurensucher',
      internalArcHint:
        'Joscha umklammert das Wachssiegel und schöpft daraus den Mut, weiterzulesen.',
      themes: ['Geheimnis', 'Spuren'],
      adventureGenre: 'mystery',
      locationId: 'bibliothek_alt',
      locationBiome: 'indoor',
      beat1TitleDe: 'Staubige Regale',
      beat1SummaryDe: 'Joscha betritt die alte Bibliothek.',
      beat1CompletionCriteria: 'Joscha ist in der Bibliothek.',
      beat2TitleDe: 'Das Symbol im Wachs',
      beat2SummaryDe:
        'Joscha findet das Wachssiegel und entschlüsselt das eingeprägte Symbol.',
      beat2CompletionCriteria:
        'Joscha hat das Wachssiegel und die erste Spur erkannt.',
      factId: 'fact_spur_entdeckt',
      factSummaryHint: 'Joscha hat die erste Spur seines Bruders entdeckt.',
    },
    validate: makeItemMentionValidator('item_wachssiegel', 'siegel'),
  },

  // 06 — Comedy / market square / "Bronze-Münze" (bronze coin) (Pip)
  {
    name: '06-ood-muenze-comedy',
    opts: {
      itemId: 'item_bronze_muenze',
      itemNameDe: 'Bronzene Glücksmünze',
      itemDescriptionDe:
        'Eine schief geprägte, leicht klebrige Bronzemünze — Pips Glücksbringer, seit er sie als Kind aus einem Brunnen gefischt hat.',
      hookSummaryDe:
        'Pip hat seine Glücksmünze auf dem Marktplatz verloren und muss sie wiederfinden, bevor das Erntefest beginnt.',
      winConditionDraft: 'Pip findet die Bronzemünze rechtzeitig.',
      centralConflict: 'Chaos vs. Konzentration.',
      keyLocationHints: ['Marktplatz'],
      protagonistName: 'Pip',
      archetypeDe: 'Tollpatschiger Glückspilz',
      internalArcHint:
        'Pip vertraut auf seine Bronzemünze als Anker für seinen Mut.',
      themes: ['Chaos', 'Glück', 'Beharrlichkeit'],
      adventureGenre: 'comedy',
      locationId: 'marktplatz_butterbach',
      locationBiome: 'village',
      beat1TitleDe: 'Stolper-Auftritt',
      beat1SummaryDe: 'Pip stolpert über den belebten Marktplatz.',
      beat1CompletionCriteria: 'Pip ist auf dem Marktplatz angekommen.',
      beat2TitleDe: 'Im Heuhaufen',
      beat2SummaryDe:
        'Pip durchwühlt einen Heuhaufen und entdeckt die Münze zwischen Stroh und Bröseln.',
      beat2CompletionCriteria: 'Pip hat die Münze wieder.',
      factId: 'fact_muenze_wieder_gefunden',
      factSummaryHint: 'Pip hat seinen Glücksbringer wieder.',
    },
    validate: makeItemMentionValidator('item_bronze_muenze', 'münze'),
  },

  // 07 — Friendship / rock cave / "Knochenpfeife" (bone whistle) (Mira)
  {
    name: '07-ood-pfeife-friendship',
    opts: {
      itemId: 'item_knochenpfeife',
      itemNameDe: 'Geschnitzte Knochenpfeife',
      itemDescriptionDe:
        'Eine kleine, abgewetzte Knochenpfeife mit drei Löchern — Miras alte Freundin Lis hat sie ihr geschenkt, bevor sie aus dem Dorf verschwand.',
      hookSummaryDe:
        'Mira sucht in der Felshöhle nach der Knochenpfeife ihrer verschwundenen Freundin Lis. Sie hofft, durch ein bestimmtes Lied wieder Kontakt zu bekommen.',
      winConditionDraft: 'Mira spielt die Knochenpfeife und findet Lis wieder.',
      centralConflict: 'Einsamkeit vs. Verbindung.',
      keyLocationHints: ['Felshöhle'],
      protagonistName: 'Mira',
      archetypeDe: 'Schweigsame Wanderin',
      internalArcHint:
        'Mira spielt die Knochenpfeife ihrer Freundin, um sich nicht so allein zu fühlen.',
      themes: ['Verbundenheit', 'Wagemut'],
      adventureGenre: 'friendship',
      locationId: 'felshoehle',
      locationBiome: 'cave',
      beat1TitleDe: 'Tropfsteinhall',
      beat1SummaryDe: 'Mira betritt die feuchte Felshöhle.',
      beat1CompletionCriteria: 'Mira ist in der Höhle.',
      beat2TitleDe: 'Drei Löcher, ein Lied',
      beat2SummaryDe:
        'Mira findet die Knochenpfeife auf einem Felsvorsprung und probiert die ersten Töne.',
      beat2CompletionCriteria:
        'Mira hat die Pfeife und ein Lied gespielt, das Lis kannte.',
      factId: 'fact_verbindung_gefunden',
      factSummaryHint: 'Mira hat die Erinnerung an Lis wieder spürbar gemacht.',
    },
    validate: makeItemMentionValidator('item_knochenpfeife', 'pfeife'),
  },
];

// ============================================================================
// Runner
// ============================================================================

interface RunResult {
  ok: boolean;
  narrations: string[];
  output: BuildSelfOutput | null;
  reason?: string;
}

/**
 * Collect every player-facing narration string from a built playerSelf
 * block. Used by validators to assert marker rules across all canned text
 * surfaces in one pass.
 */
function collectNarrations(out: BuildSelfOutput): string[] {
  const ps = out.playerSelf;
  const lines: string[] = [];

  // look.text (canned look) — guarded because the schema also accepts
  // `{ llmFallback: true }` which has no text.
  if ('text' in ps.look) {
    const lookDe = ps.look.text.de;
    if (lookDe) lines.push(lookDe);
  }

  for (const seed of ps.talkSeeds ?? []) {
    const r = seed.response.de;
    if (r) lines.push(r);
  }

  // ActionOutcome is a union — `narration` only exists on the non-empty
  // shape (onSuccess always; onPartial/onFail when the LLM emitted one).
  // Use a property-key guard rather than `?.narration` so TS narrows it.
  const pushNarrationFromOutcome = (branch: unknown) => {
    if (!branch || typeof branch !== 'object') return;
    if (!('narration' in branch)) return;
    const narr = (branch as { narration?: { de?: string } }).narration;
    if (narr && typeof narr === 'object' && narr.de) lines.push(narr.de);
  };

  for (const dare of ps.dares ?? []) {
    pushNarrationFromOutcome(dare.onSuccess);
    pushNarrationFromOutcome(dare.onPartial);
    pushNarrationFromOutcome(dare.onFail);
  }

  for (const combo of Object.values(ps.useCombinations ?? {})) {
    pushNarrationFromOutcome(combo);
  }

  return lines;
}

async function runScenarioOnce(scenario: Scenario): Promise<RunResult> {
  const opts = scenario.opts;
  const hook = makeHook(opts);
  const beatsResult = makeBeatsResult(opts);
  const items = makeItems(opts);
  const targetAgeGroup: AdventureEligibleAgeGroup = '9-11';

  let output: BuildSelfOutput | null = null;
  try {
    const result = await buildSelfUseCase.execute({
      prompt: {
        hook,
        beatsResult,
        items,
        // Minimal world + interactables stubs — this suite only asserts
        // marker rules on item-mentions, not on NPC / interactable mentions,
        // so empty NPC and interactable lists are sufficient.
        worldResult: {
          schemaVersion: 1,
          startLocationId: 'loc_default',
          npcs: [],
          locations: [
            {
              id: 'loc_default',
              name: { de: 'Default', en: 'Default' },
              description: { de: '', en: '' },
              npcIds: [],
              connectionIds: [],
              interactableIds: [],
              biome: 'plains',
            },
          ],
        } as unknown as BuildWorldOutput,
        interactablesResult: { interactables: [] } as unknown as BuildInteractablesOutput,
        targetAgeGroup,
        bookLoreText: undefined,
        protagonistName: opts.protagonistName ?? 'Marit',
      },
      model: TEST_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: 'de',
    });
    output = result.parsed;
  } catch (err) {
    return {
      ok: false,
      narrations: [],
      output: null,
      reason: `execute() threw: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!output) {
    return { ok: false, narrations: [], output: null, reason: 'no parsed output' };
  }

  const narrations = collectNarrations(output);
  const failReason = scenario.validate(output, narrations);
  if (failReason) {
    return { ok: false, narrations, output, reason: failReason };
  }
  return { ok: true, narrations, output };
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
        narrations: [],
        output: null,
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

describe('adventure build-self-markers (live, eval)', () => {
  for (const scenario of scenarios) {
    it(
      `${scenario.name} — ≥ ${PASS_RATE_THRESHOLD * 100}% pass rate over ${N} runs`,
      async () => {
        if (!shouldRun()) return;

        const { passCount, results } = await runScenarioNTimes(scenario);
        const passRate = passCount / N;

        const lines = results.map((r, i) => {
          const prefix = r.ok ? '  PASS' : '  FAIL';
          const reason = r.reason ? ` — ${r.reason}` : '';
          const narrPreview =
            r.narrations.length === 0
              ? '(no narrations)'
              : r.narrations.map((n) => `      "${n}"`).join('\n');
          return `${prefix} run ${i + 1}:${reason}\n${narrPreview}`;
        });
        console.log(
          `\n[${scenario.name}] ${passCount}/${N} pass (${(passRate * 100).toFixed(0)}%)\n${lines.join('\n')}`,
        );

        if (passRate < PASS_RATE_THRESHOLD) {
          const failures = results
            .filter((r) => !r.ok)
            .map((r, i) => `  run ${i + 1}: ${r.reason}`)
            .join('\n');
          throw new Error(
            `[${scenario.name}] pass rate ${passCount}/${N} below threshold ${PASS_RATE_THRESHOLD * 100}%\n${failures}`,
          );
        }
      },
      300_000, // 5 min per scenario
    );
  }
});
