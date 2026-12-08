/**
 * Live-LLM Integration Test — Adventure Build-Interactables Item-Marker Eval Suite
 *
 * Sister suite to adventure-build-self-markers.live.test.ts. That suite
 * covers playerSelf narrations. This one covers `build-interactables` —
 * specifically the "every pickupable item must be reachable via an
 * inline marker" contract.
 *
 * Background: a real Emily-Schulhof adventure was observed where the
 * build-items pass produced `item_krautertee` with `pickupable: true,
 * initialLocation: 'loc_kueche'`, but the build-interactables pass
 * generated three kitchen ("Küche") interactables (table / teapot / window)
 * without ANY `[[item_krautertee|…]]` marker in their `look.text`. The
 * Adventure UI only exposes items as clickable hotspots via inline
 * markers — items without one are UI-unreachable, leading to dead-end
 * hints (solver suggests "TAKE Tee" but player can't click it).
 *
 * This suite drives `buildInteractablesUseCase` with a synthetic input
 * that includes a critical pickupable item placed in a location with
 * 2-3 ix-slots, then asserts that AT LEAST ONE narration surface of
 * that location contains a `[[itemId|…]]` marker. Surfaces checked:
 *   - interactables[].look.text (canned variant)
 *   - interactables[].useCombinations[*].narration
 *
 * Pass-rate target: ≥ 95% over N=5 runs per scenario.
 *
 * Scenario classes:
 *   - 01-03: in-distribution (DE-friendship, mystery, comedy with item
 *     names that do NOT mirror the build-interactables prompt's worked
 *     examples — currently `item_kraehenfeder` / `item_amulett` /
 *     `item_schluessel` per the marker-rule section).
 *   - 04-05: OOD scenarios with completely fresh item IDs, head nouns
 *     and settings — catches prompt-overfitting if the LLM merely
 *     pattern-matched a worked example.
 *
 * INTENTIONAL DISCIPLINE: every `itemId`, item name and head noun
 * below was checked against `build-interactables.usecase.ts` to ensure
 * no overlap with the prompt's worked examples.
 *
 * Cost: ~$0.010 per call × 5 scenarios × 5 runs = ~$0.25 per full pass.
 * Wallclock: ~6-8 min.
 *
 * Run:
 *   npm run test:adventure:build-interactables-markers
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
import { extractMentionIds } from '@/lib/services/adventure/inlineMentions';
import { checkLiveTestPreconditions, TEST_MODEL } from '../_shared/initiate-route-helper';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
  LocaleString,
} from '@/shared/types/adventure.types';
import type {
  BuildBeatsOutput,
  BuildInteractablesOutput,
  BuildItemsOutput,
  BuildWorldOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type { BuildTargets } from '@/lib/services/adventure/sizing';

// ============================================================================
// Suite config
// ============================================================================

const N = 5;
const PASS_RATE_THRESHOLD = 0.95;

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-interactables-markers] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-interactables-markers: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Input scaffolding — minimal but type-valid build-interactables prompt context
// ============================================================================

interface BuildOpts {
  /** Locale the LLM should write in. Drives both the DE/EN prompt-switch
   *  inside the use-case AND which `LocaleString`-key the test scaffolds
   *  fill (so the LLM doesn't accidentally lift the protagonistName /
   *  hookSummary verbatim from the wrong locale slot). Default: 'de'. */
  bookLanguage?: 'de' | 'en';
  itemId: string;
  /** Item display name in the scenario's target locale. */
  itemName: string;
  itemDescription: string;
  // ---- Hook framing (all strings in target locale) ----
  hookSummary: string;
  winConditionDraft: string;
  centralConflict: string;
  keyLocationHints: string[];
  protagonistName: string;
  archetype: string;
  internalArcHint: string;
  themes: string[];
  adventureGenre: AdventureHook['adventureGenre'];
  // ---- Location wiring ----
  locationId: string;
  locationName: string;
  locationDescription: string;
  locationBiome: string;
  // ---- Beats ----
  beat1Summary: string;
  beat2Summary: string;
  // ---- Manifest fact ----
  factId: string;
  factSummaryHint: string;
}

/** Build a single-locale LocaleString record, keyed by the scenario's bookLanguage. */
function loc(opts: BuildOpts, text: string): { de?: string; en?: string } {
  return opts.bookLanguage === 'en' ? { en: text } : { de: text };
}

function makeHook(opts: BuildOpts): AdventureHook {
  const evalTitle = opts.bookLanguage === 'en' ? 'Eval Hook' : 'Eval-Hook';
  const evalPitch = opts.bookLanguage === 'en' ? 'Eval pitch' : 'Eval-Pitch';
  return {
    id: 'hook_eval',
    title: loc(opts, evalTitle),
    pitch: loc(opts, evalPitch),
    summary: loc(opts, opts.hookSummary),
    protagonistEntityId: 'ent-1',
    mainCharacterEntityIds: ['ent-1'],
    keyLocationHints: opts.keyLocationHints,
    winConditionDraft: opts.winConditionDraft,
    centralConflict: opts.centralConflict,
    failConditionHint: undefined,
    adventureGenre: opts.adventureGenre,
    themes: opts.themes,
    naturalSize: 'compact',
    sourceSectionIds: ['sec-1'],
    playerArchetype: loc(opts, opts.archetype),
    internalArcHint: opts.internalArcHint,
    playerEntityId: 'ent-1',
    narrativeFraming: 'side-quest',
  };
}

function makeBeatsResult(opts: BuildOpts): BuildBeatsOutput {
  const beat1Title = opts.bookLanguage === 'en' ? 'Arrival' : 'Ankunft';
  const beat2Title = opts.bookLanguage === 'en' ? 'Discovery' : 'Entdeckung';
  const completion1 =
    opts.bookLanguage === 'en' ? 'Player is at the location.' : 'Spieler ist am Ort.';
  const completion2 =
    opts.bookLanguage === 'en'
      ? 'Item collected, insight gained.'
      : 'Item gefunden, Erkenntnis gewonnen.';
  const fail = opts.bookLanguage === 'en' ? 'Give up.' : 'Aufgeben.';
  return {
    schemaVersion: 1,
    beats: [
      {
        id: 1,
        type: 'HOOK',
        title: loc(opts, beat1Title),
        summary: loc(opts, opts.beat1Summary),
        completionCriteria: completion1,
        completion: { kind: 'visited-location', locationIds: [opts.locationId] },
      },
      {
        id: 2,
        type: 'DISCOVERY',
        title: loc(opts, beat2Title),
        summary: loc(opts, opts.beat2Summary),
        completionCriteria: completion2,
        completion: {
          kind: 'all-of',
          triggers: [
            { kind: 'has-item', itemIds: [opts.itemId] },
            { kind: 'has-knowledge', factIds: [opts.factId] },
          ],
        },
      },
    ],
    startBeatId: 1,
    winCondition: loc(opts, opts.winConditionDraft),
    failCondition: loc(opts, fail),
    manifest: {
      npcs: [],
      locations: [{ id: opts.locationId, biomeHint: opts.locationBiome }],
      items: [
        {
          id: opts.itemId,
          purpose: 'critical',
          pickupableHint: true,
          locationHint: opts.locationId,
        },
      ],
      facts: [{ id: opts.factId, summaryHint: opts.factSummaryHint }],
    },
    worldOutlineHints: undefined,
  } as unknown as BuildBeatsOutput;
}

function makeItems(opts: BuildOpts): BuildItemsOutput['items'] {
  return [
    {
      id: opts.itemId,
      name: loc(opts, opts.itemName),
      description: loc(opts, opts.itemDescription),
      purpose: 'critical',
      requiredForBeat: 2,
      pickupable: true,
      initialLocation: opts.locationId,
    },
  ] as unknown as BuildItemsOutput['items'];
}

function makeWorldResult(opts: BuildOpts): BuildWorldOutput {
  return {
    schemaVersion: 1,
    startLocationId: opts.locationId,
    npcs: [],
    locations: [
      {
        id: opts.locationId,
        name: loc(opts, opts.locationName),
        description: loc(opts, opts.locationDescription),
        npcIds: [],
        connectionIds: [],
        interactableIds: [
          `ix_${opts.locationId}_a`,
          `ix_${opts.locationId}_b`,
          `ix_${opts.locationId}_c`,
        ],
        biome: opts.locationBiome,
      },
    ],
  } as unknown as BuildWorldOutput;
}

const TARGETS: BuildTargets = {
  actionBudget: 6,
  beatCount: 2,
  minLocations: 1,
  minChainHotspots: 2,
  minUseCombos: 1,
  actionsPerBeat: 3,
};

// ============================================================================
// Validator — the rule under test
// ============================================================================

interface RunResult {
  ok: boolean;
  reason?: string;
  itemId: string;
  locationId: string;
  scannedTexts: string[];
  output: BuildInteractablesOutput | null;
}

/**
 * Return EVERY non-empty locale variant of a LocaleString. We scan all
 * locales (not just `de`) because EN-scenarios produce only an `en`-key
 * — the `pickDe` shortcut would still work via fallback, but iterating
 * all locales mirrors `isItemMarkedInLocation`'s behaviour (which uses
 * `Object.values(s)`) and makes future bilingual builds testable too.
 */
function allLocaleTexts(s: LocaleString | undefined): string[] {
  if (!s) return [];
  return Object.values(s).filter((v): v is string => typeof v === 'string' && v.length > 0);
}

/**
 * Collect every `interactable.look.text` string for the given location.
 *
 * IMPORTANT: We deliberately do NOT scan `useCombinations[*].narration`,
 * even though those texts also get marker-parsed at runtime. The reason
 * is reachability — a USE-combination's narration is only ever shown
 * AFTER the player has successfully invoked that combination, which for
 * an item key requires the item to already be in the inventory. So a
 * `[[itemId|…]]` marker in a combo's narration cannot be the first
 * clickable surface the player encounters. To pick the item up the
 * marker MUST live in a `look.text` (or the player has no way to ever
 * acquire it).
 *
 * The location's description is also out of scope because the Adventure
 * UI renders it as plain text without marker parsing.
 */
function collectLookNarrations(
  output: BuildInteractablesOutput,
  locationId: string,
): string[] {
  const out: string[] = [];
  for (const ix of output.interactables) {
    if (ix.locationId !== locationId) continue;
    if ('text' in ix.look) {
      out.push(...allLocaleTexts(ix.look.text));
    }
  }
  return out;
}

function validateItemMarkerPresent(
  output: BuildInteractablesOutput,
  itemId: string,
  locationId: string,
): { ok: boolean; reason?: string; scannedTexts: string[] } {
  const texts = collectLookNarrations(output, locationId);
  if (texts.length === 0) {
    return {
      ok: false,
      reason: `no interactable look.text produced for ${locationId}`,
      scannedTexts: [],
    };
  }
  for (const text of texts) {
    const ids = new Set(extractMentionIds(text));
    if (ids.has(itemId)) {
      return { ok: true, scannedTexts: texts };
    }
  }
  return {
    ok: false,
    reason: `no [[${itemId}|…]] marker in any of the ${texts.length} look.text narrations of ${locationId} (markers in useCombinations.narration are NOT pickup-reachable)`,
    scannedTexts: texts,
  };
}

// ============================================================================
// Scenarios
// ============================================================================

interface Scenario {
  name: string;
  opts: BuildOpts;
}

const scenarios: Scenario[] = [
  // 01 — IN-DIST friendship, fresh item id ("emily-tee" — sister of the real
  // production bug; no prompt overlap with worked examples).
  {
    name: '01-friendship-kueche-kraeutertee',
    opts: {
      itemId: 'item_kraeutertee',
      itemName: 'Dampfender Kräutertee',
      itemDescription:
        'Ein warmer Tee in einer bauchigen Tasse — beruhigt die Nerven.',
      hookSummary:
        'Emily flüchtet in die Küche nach einem schweren Tag. Der Tee wartet schon auf dem Tisch.',
      winConditionDraft: 'Emily findet ihre Mitte mit Hilfe des Tees.',
      centralConflict: 'Wut vs. Ruhe.',
      keyLocationHints: ['Heimische Küche'],
      protagonistName: 'Emily',
      archetype: 'Verletzliches Mädchen mit innerer Stärke',
      internalArcHint:
        'Emily setzt sich an den Küchentisch und atmet tief durch.',
      themes: ['Ruhe', 'Geborgenheit'],
      adventureGenre: 'friendship',
      locationId: 'loc_kueche',
      locationName: 'Die heimische Küche',
      locationDescription:
        'Die warme Küche riecht nach Abendessen. Auf dem Tisch dampft eine Tasse.',
      locationBiome: 'indoor',
      beat1Summary: 'Emily betritt die Küche.',
      beat2Summary:
        'Emily nimmt sich den Tee und atmet tief durch — die Wut weicht.',
      factId: 'fact_atemtechnik',
      factSummaryHint: 'Tiefes Atmen hilft dir, deine Wut zu kontrollieren.',
    },
  },

  // 02 — IN-DIST mystery, fresh item ("Lupe" — magnifying glass)
  {
    name: '02-mystery-bibliothek-lupe',
    opts: {
      itemId: 'item_messingrahmen_lupe',
      itemName: 'Lupe mit Messingrahmen',
      itemDescription:
        'Eine alte, schwere Lupe mit einem Messingrahmen — vergrößert kleinste Spuren.',
      hookSummary:
        'Maja durchsucht das Studierzimmer ihres verstorbenen Großvaters nach einem Hinweis.',
      winConditionDraft: 'Maja entdeckt das versteckte Symbol im Bücherregal.',
      centralConflict: 'Trauer vs. Neugier.',
      keyLocationHints: ['Altes Studierzimmer'],
      protagonistName: 'Maja',
      archetype: 'Stille Spurensucherin',
      internalArcHint:
        'Maja nimmt die Lupe ihres Großvaters und sucht damit nach der ersten Spur.',
      themes: ['Spuren', 'Erinnerung'],
      adventureGenre: 'mystery',
      locationId: 'loc_studierzimmer',
      locationName: 'Altes Studierzimmer',
      locationDescription:
        'Das Zimmer ist staubig, das Licht fällt schräg durch die hohen Fenster auf den Schreibtisch.',
      locationBiome: 'indoor',
      beat1Summary: 'Maja betritt das Studierzimmer.',
      beat2Summary:
        'Maja entdeckt mit der Lupe ein Symbol in einem alten Buch.',
      factId: 'fact_symbol_entdeckt',
      factSummaryHint:
        'Du hast das Symbol erkannt, das auf das nächste Versteck verweist.',
    },
  },

  // 03 — IN-DIST comedy, fresh item ("Quietsche-Ente" — squeaky duck)
  {
    name: '03-comedy-badezimmer-quietscheente',
    opts: {
      itemId: 'item_quietscheente',
      itemName: 'Gelbe Quietsche-Ente',
      itemDescription:
        'Eine quietschegelbe Badeente mit verschmitztem Lächeln — Pips Lieblingsspielzeug.',
      hookSummary:
        'Pip hat seine Quietsche-Ente im Badezimmer versteckt, um sie vor seiner Schwester zu schützen.',
      winConditionDraft: 'Pip holt seine Ente zurück, ohne erwischt zu werden.',
      centralConflict: 'List vs. Tollpatschigkeit.',
      keyLocationHints: ['Familien-Badezimmer'],
      protagonistName: 'Pip',
      archetype: 'Schelmischer Tüftler',
      internalArcHint:
        'Pip will sich an seine Ente erinnern und den genialen Plan ausführen.',
      themes: ['Schalk', 'Geheimnisse'],
      adventureGenre: 'comedy',
      locationId: 'loc_badezimmer',
      locationName: 'Familien-Badezimmer',
      locationDescription:
        'Eine kleine, vollgestellte Nasszelle. Die Wanne ist schon halb voll Wasser.',
      locationBiome: 'indoor',
      beat1Summary: 'Pip schleicht sich ins Badezimmer.',
      beat2Summary:
        'Pip findet seine Quietsche-Ente und schleicht wieder raus.',
      factId: 'fact_geheimes_versteck',
      factSummaryHint:
        'Du hast das geheime Versteck gefunden und weißt nun, wo deine Schätze sicher sind.',
    },
  },

  // 04 — OOD adventure / outdoor / "Pfeilspitze" (arrowhead) (Linus)
  {
    name: '04-ood-adventure-waldlichtung-pfeilspitze',
    opts: {
      itemId: 'item_obsidian_pfeilspitze',
      itemName: 'Schwarze Obsidian-Pfeilspitze',
      itemDescription:
        'Eine scharfkantige, blauschwarze Pfeilspitze aus Obsidian — uralt, glitzert leicht.',
      hookSummary:
        'Linus folgt einer alten Karte zu einer Waldlichtung, auf der eine versteckte Pfeilspitze ruhen soll.',
      winConditionDraft: 'Linus findet die Pfeilspitze und enthüllt ihr Geheimnis.',
      centralConflict: 'Zaghaftigkeit vs. Entdeckermut.',
      keyLocationHints: ['Verborgene Waldlichtung'],
      protagonistName: 'Linus',
      archetype: 'Vorsichtiger Spurenleser',
      internalArcHint:
        'Linus prüft die Pfeilspitze und erkennt, dass sie zu der Geschichte seines Urgroßvaters passt.',
      themes: ['Spur', 'Mut'],
      adventureGenre: 'treasure-hunt',
      locationId: 'loc_waldlichtung',
      locationName: 'Verborgene Waldlichtung',
      locationDescription:
        'Eine sonnendurchflutete Lichtung. Moos und Farn überwuchern einen alten Steinhaufen in der Mitte.',
      locationBiome: 'forest',
      beat1Summary: 'Linus betritt die Lichtung.',
      beat2Summary:
        'Linus durchsucht den Steinhaufen und findet die Pfeilspitze.',
      factId: 'fact_obsidian_herkunft',
      factSummaryHint:
        'Du hast erkannt, dass die Pfeilspitze von deinem Urgroßvater stammt.',
    },
  },

  // 05 — OOD fantasy / cave / "Kristallscherbe" (crystal shard) (Eskil)
  {
    name: '05-ood-fantasy-hoehle-kristallscherbe',
    opts: {
      itemId: 'item_violette_kristallscherbe',
      itemName: 'Violette Kristallscherbe',
      itemDescription:
        'Ein faustgroßer, scharfkantiger Kristall in tiefem Violett — pulsiert leicht in der Hand.',
      hookSummary:
        'Eskil steigt in eine vergessene Höhle hinab, um eine zerbrochene Reliquie wiederherzustellen.',
      winConditionDraft:
        'Eskil findet die Kristallscherbe und versteht ihre Bestimmung.',
      centralConflict: 'Angst vor der Dunkelheit vs. Pflicht.',
      keyLocationHints: ['Vergessene Höhle'],
      protagonistName: 'Eskil',
      archetype: 'Stiller Hüter alter Versprechen',
      internalArcHint:
        'Eskil hebt die Kristallscherbe an und spürt, dass sie zu seinem Amulett gehört.',
      themes: ['Reliquie', 'Pflicht'],
      adventureGenre: 'heroic-quest',
      locationId: 'loc_hoehle',
      locationName: 'Vergessene Höhle',
      locationDescription:
        'Tropfsteine glitzern im fahlen Licht. Der Boden ist mit feinem Staub bedeckt.',
      locationBiome: 'cave',
      beat1Summary: 'Eskil steigt in die Höhle hinab.',
      beat2Summary:
        'Eskil entdeckt die Kristallscherbe im Staub und erkennt ihre Bedeutung.',
      factId: 'fact_kristall_zugehoerigkeit',
      factSummaryHint:
        'Du hast erkannt, dass die Scherbe zu deinem Amulett gehört.',
    },
  },

  // 06 — EN, friendship / bedroom / "Medal" (Hannah)
  // Fresh item-id + head noun + setting — no overlap with the DE prompt's
  // worked examples (item_kraehenfeder / item_amulett / item_schluessel).
  // "medal" is a concrete physical noun without idiomatic comparison bias.
  {
    name: '06-en-friendship-bedroom-medal',
    opts: {
      bookLanguage: 'en',
      itemId: 'item_bronze_medal',
      itemName: 'Tarnished Bronze Medal',
      itemDescription:
        'A small, slightly tarnished bronze medal Hannah won at her first swim meet — feels heavier than it looks.',
      hookSummary:
        'Hannah retreats to her bedroom after a bad day. She remembers the medal she won years ago and looks for it among her keepsakes.',
      winConditionDraft: 'Hannah finds the medal and remembers her strength.',
      centralConflict: 'Self-doubt vs. quiet pride.',
      keyLocationHints: ['Cozy bedroom'],
      protagonistName: 'Hannah',
      archetype: 'Quiet girl who has forgotten her own courage',
      internalArcHint:
        "Hannah holds the medal and remembers she has done hard things before.",
      themes: ['Memory', 'Self-worth'],
      adventureGenre: 'friendship',
      locationId: 'loc_bedroom',
      locationName: 'Cozy bedroom',
      locationDescription:
        'Late afternoon sun spills across the bed. A keepsake box sits on the desk, lid half-open.',
      locationBiome: 'indoor',
      beat1Summary: 'Hannah enters her bedroom and sinks onto the bed.',
      beat2Summary:
        'Hannah opens the keepsake box, finds the medal, and remembers the swim meet.',
      factId: 'fact_remembered_strength',
      factSummaryHint:
        'You remembered that you have already done hard things before.',
    },
  },

  // 07 — EN OOD, mystery / greenhouse / "Pollen vial"
  {
    name: '07-en-ood-mystery-greenhouse-pollen',
    opts: {
      bookLanguage: 'en',
      itemId: 'item_pollen_vial',
      itemName: 'Glass Vial with Yellow Pollen',
      itemDescription:
        "A slim glass vial sealed with cork, half-filled with bright yellow pollen — Lukas's last sample.",
      hookSummary:
        "Mira sneaks into the school greenhouse to find her brother Lukas's last sample before it disappears.",
      winConditionDraft: 'Mira secures the vial and decodes its label.',
      centralConflict: 'Caution vs. curiosity.',
      keyLocationHints: ['Old school greenhouse'],
      protagonistName: 'Mira',
      archetype: 'Careful investigator with a stubborn streak',
      internalArcHint:
        'Mira finds the vial and realises which flowerbed her brother was researching.',
      themes: ['Clue', 'Sibling'],
      adventureGenre: 'mystery',
      locationId: 'loc_greenhouse',
      locationName: 'Old school greenhouse',
      locationDescription:
        'Steam fogs the glass. Tropical plants crowd the benches; a workbench in the corner is cluttered with notes and tools.',
      locationBiome: 'indoor',
      beat1Summary: 'Mira slips into the greenhouse through the side door.',
      beat2Summary:
        'Mira searches the workbench, finds the pollen vial, and reads its handwritten label.',
      factId: 'fact_pollen_origin',
      factSummaryHint:
        'You recognised which flowerbed the pollen came from.',
    },
  },
];

// ============================================================================
// Runner
// ============================================================================

async function runScenarioOnce(scenario: Scenario): Promise<RunResult> {
  const opts = scenario.opts;
  const hook = makeHook(opts);
  const beatsResult = makeBeatsResult(opts);
  const items = makeItems(opts);
  const worldResult = makeWorldResult(opts);
  const targetAgeGroup: AdventureEligibleAgeGroup = '9-11';

  let output: BuildInteractablesOutput | null = null;
  try {
    const result = await buildInteractablesUseCase.execute({
      prompt: {
        hook,
        beatsResult,
        worldResult,
        items,
        targetAgeGroup,
        targets: TARGETS,
        bookLoreText: undefined,
      },
      model: TEST_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: opts.bookLanguage ?? 'de',
    });
    output = result.parsed;
  } catch (err) {
    return {
      ok: false,
      itemId: opts.itemId,
      locationId: opts.locationId,
      scannedTexts: [],
      output: null,
      reason: `execute() threw: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!output) {
    return {
      ok: false,
      itemId: opts.itemId,
      locationId: opts.locationId,
      scannedTexts: [],
      output: null,
      reason: 'no parsed output',
    };
  }

  const verdict = validateItemMarkerPresent(output, opts.itemId, opts.locationId);
  return {
    ok: verdict.ok,
    reason: verdict.reason,
    itemId: opts.itemId,
    locationId: opts.locationId,
    scannedTexts: verdict.scannedTexts,
    output,
  };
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
        itemId: scenario.opts.itemId,
        locationId: scenario.opts.locationId,
        scannedTexts: [],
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

describe('adventure build-interactables-markers (live, eval)', () => {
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
          const preview =
            r.scannedTexts.length === 0
              ? '      (no narrations scanned)'
              : r.scannedTexts.map((t) => `      "${t}"`).join('\n');
          return `${prefix} run ${i + 1}:${reason}\n${preview}`;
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
      300_000,
    );
  }
});
