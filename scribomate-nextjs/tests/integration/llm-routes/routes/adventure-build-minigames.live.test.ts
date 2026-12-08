/**
 * Live-LLM Integration Test — Adventure Mini-Game Build Eval Suite
 *
 * Two scenarios:
 *   1. build-interactables (mystery genre) — tests mini-game placement on
 *      Interactable DAREs, Class-C content well-formedness, pool adherence
 *   2. build-beats (heroic-quest with COMBAT beat) — tests combatMinigame
 *      selection on COMBAT beats, enforces Class-A/B-only combat-pool rule
 *      (catches the 2026-05-15 'insult-duel-as-combatMinigame-without-
 *      exchanges' regression)
 *
 * Scenario 1 — build-interactables:
 *
 *   1. ≥1 mini-game DARE present (the prompt strongly nudges, hard floor: 1)
 *   2. ≤1 dice DARE present (dice cap)
 *   3. Each mini-game kind is in the pre-filtered pool for this adventure
 *      (genre=mystery + age 9-11 → only games in MINIGAME_REGISTRY whose
 *      genreAffinity matches mystery or universal, ageMin ≤ 9)
 *   4. Class-C content well-formed (insult-duel exchanges length in 3-7,
 *      deduction.correctFactId references a known fact, voodoo-recipe
 *      correctItemIds reference known items)
 *
 * Pass-rate threshold: N=3 with 100% pass on hard rules (1, 2, 4) and
 * 67% on soft rules (3 — pool-adherence has occasional bleeding edge if
 * the LLM picks a universal game).
 *
 * Cost: ~$0.05 per run × 3 runs ≈ ~$0.15 per full pass. Wallclock: ~3 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-build-minigames.live.test.ts
 */

import { describe, it, beforeAll } from 'vitest';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

// 2026-05-17 split: mystery DAREs test now pivots to buildDaresUseCase. We
// feed a small synthetic Pass-A interactablesResult to seed it.
import { buildDaresUseCase } from '@/usecases/ai-usecases/adventure/build-dares.usecase';
import { buildBeatsUseCase } from '@/usecases/ai-usecases/adventure/build-beats.usecase';
import { buildSelfUseCase } from '@/usecases/ai-usecases/adventure/build-self.usecase';
import { MINIGAME_REGISTRY } from '@/lib/services/adventure/minigames/pool';
import { getAvailablePoolForAdventure } from '@/lib/services/adventure/minigames/poolForAdventure';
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
  BuildDaresOutput,
  InteractableDare,
} from '@/lib/api/schemas/adventure.schemas';

// 2026-05-17 split: dares moved to Pass-B. The mystery scenario below uses
// BuildDaresOutput; the COMBAT-beat + playerSelf scenarios use BuildBeatsOutput
// + BuildSelfOutput which already emit their own dare-shapes.
type ParsedDare = InteractableDare;
import type { BuildTargets } from '@/lib/services/adventure/sizing';

const N = 3;

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-minigames] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-minigames: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Synthetic mystery-genre input — gives the LLM enough material to pick
// any of the mystery-pool games (simon-says / number-cracker / wire-fix /
// deduction / frequency-scan).
// ============================================================================

const HOOK: AdventureHook = {
  id: 'hook_eval_minigames',
  title: { de: 'Das Geheimnis im Detektivbüro', en: 'The mystery in the detective office' },
  pitch: { de: 'Ein gestohlenes Tagebuch.', en: 'A stolen diary.' },
  summary: {
    de: 'Detektiv Marlow muss in seinem Büro herausfinden, wer das Tagebuch gestohlen hat. Hinweise sind versteckt; Schlösser, alte Akten, ein gesicherter Safe.',
    en: 'Detective Marlow must figure out who stole the diary in his office. Clues are hidden; locks, old files, a secured safe.',
  },
  protagonistEntityId: 'ent-marlow',
  mainCharacterEntityIds: ['ent-marlow'],
  keyLocationHints: ['Büro'],
  winConditionDraft: 'Marlow identifiziert den Dieb.',
  centralConflict: 'Verdacht vs. Beweis.',
  failConditionHint: undefined,
  adventureGenre: 'mystery',
  themes: ['Detektiv', 'Geheimnis'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-1'],
  playerArchetype: {
    de: 'Erfahrener Detektiv mit gutem Auge fürs Detail',
    en: 'Seasoned detective with a sharp eye',
  },
  internalArcHint: 'Marlow muss seinen Verstand schärfen, um zu siegen.',
  playerEntityId: 'ent-marlow',
  narrativeFraming: 'side-quest',
};

const TARGET_AGE_GROUP: AdventureEligibleAgeGroup = '9-11';

const BEATS: BuildBeatsOutput = {
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'Tatort', en: 'Scene' },
      summary: { de: 'Marlow betritt sein Büro.', en: 'Marlow enters his office.' },
      completionCriteria: 'Marlow ist im Büro.',
      completion: { kind: 'visited-location', locationIds: ['buero'] },
    },
    {
      id: 2,
      type: 'DISCOVERY',
      title: { de: 'Spurensuche', en: 'Tracking' },
      summary: { de: 'Hinweise sammeln.', en: 'Collect clues.' },
      completionCriteria: 'Drei Hinweise gefunden.',
      completion: {
        kind: 'all-of',
        triggers: [
          { kind: 'has-knowledge', factIds: ['fact_diebsspur', 'fact_alibi_geprueft'] },
          { kind: 'has-item', itemIds: ['item_tagebuch_seite'] },
        ],
      },
    },
  ],
  startBeatId: 1,
  winCondition: { de: 'Dieb gefasst.', en: 'Thief caught.' },
  failCondition: { de: 'Spuren verloren.', en: 'Trail cold.' },
  manifest: {
    npcs: [],
    locations: [{ id: 'buero', biomeHint: 'urban' }],
    items: [
      { id: 'item_tagebuch_seite', purposeHint: 'critical clue' },
      { id: 'item_alter_kaese', purposeHint: 'distractor / stinky' },
      { id: 'item_kerze', purposeHint: 'distractor / glow' },
      { id: 'item_knochenstaub', purposeHint: 'distractor / dead' },
    ],
    facts: [
      { id: 'fact_diebsspur', summaryHint: 'Spur des Diebs entdeckt' },
      { id: 'fact_alibi_geprueft', summaryHint: 'Alibi des Verdächtigen geprüft' },
    ],
  },
  worldOutlineHints: undefined,
} as unknown as BuildBeatsOutput;

const WORLD: BuildWorldOutput = {
  schemaVersion: 1,
  startLocationId: 'buero',
  startBeatId: 1,
  npcs: [],
  locations: [
    {
      id: 'buero',
      name: { de: 'Detektivbüro', en: 'Detective office' },
      description: {
        de: 'Ein staubiges Büro mit alten Akten und einem Safe.',
        en: 'A dusty office with old files and a safe.',
      },
      npcIds: [],
      connectionIds: [],
      interactables: [],
      biome: 'urban',
    },
  ],
  npcPlacements: {},
} as unknown as BuildWorldOutput;

const ITEMS: BuildItemsOutput['items'] = [
  {
    id: 'item_tagebuch_seite',
    name: { de: 'Lose Tagebuchseite', en: 'Loose diary page' },
    description: { de: 'Ein zerknüllte Seite.', en: 'A crumpled page.' },
    purpose: 'critical',
    requiredForBeat: 2,
    pickupable: true,
    initialLocation: 'buero',
  },
  {
    id: 'item_alter_kaese',
    name: { de: 'Alter Käse', en: 'Old cheese' },
    description: { de: 'Stinkt sehr.', en: 'Smells strongly.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'buero',
  },
  {
    id: 'item_kerze',
    name: { de: 'Glimmernde Kerze', en: 'Glowing candle' },
    description: { de: 'Leuchtet schwach.', en: 'Glows weakly.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'buero',
  },
  {
    id: 'item_knochenstaub',
    name: { de: 'Knochenstaub', en: 'Bone dust' },
    description: { de: 'Vom Friedhof.', en: 'From the graveyard.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'buero',
  },
] as unknown as BuildItemsOutput['items'];

const TARGETS: BuildTargets = {
  actionBudget: 30,
  beatCount: 2,
  minLocations: 1,
  minChainHotspots: 2,
  minUseCombos: 1,
  actionsPerBeat: 6,
};

// ============================================================================
// Validation
// ============================================================================

interface RunResult {
  ok: boolean;
  reason?: string;
  output?: BuildDaresOutput;
}

function flattenDares(out: BuildDaresOutput): Array<{ ixId: string; dare: ParsedDare }> {
  // 2026-05-17 split: dares are now Pass-B output objects with explicit
  // `{ interactableId, dare }` shape rather than inline on interactables.
  return out.dares.map((d) => ({ ixId: d.interactableId, dare: d.dare }));
}

function validateMiniGameRules(out: BuildDaresOutput): string | null {
  const dares = flattenDares(out);
  const minigameDares = dares.filter((d) => d.dare.kind === 'minigame');
  const diceDares = dares.filter((d) => d.dare.kind === 'dice');

  // Rule 1: ≥1 mini-game DARE
  if (minigameDares.length === 0) {
    return `no mini-game DAREs in output (have ${dares.length} total DAREs, all dice)`;
  }

  // Rule 2: ≤1 dice DARE
  if (diceDares.length > 1) {
    return `dice-DARE cap exceeded: have ${diceDares.length}, max 1`;
  }

  // Rule 3: each mini-game in the available pool for this adventure
  const pool = new Set(
    getAvailablePoolForAdventure(HOOK.adventureGenre, TARGET_AGE_GROUP).map((g) => g.kind),
  );
  for (const { dare } of minigameDares) {
    if (dare.kind !== 'minigame') continue;
    if (!pool.has(dare.minigame.kind)) {
      return `picked mini-game kind "${dare.minigame.kind}" not in adventure pool (${[...pool].join(', ')})`;
    }
  }

  // Rule 4: Class-C content well-formed
  const knownFacts = new Set(['fact_diebsspur', 'fact_alibi_geprueft']);
  const knownItems = new Set(ITEMS.map((i) => i.id));
  for (const { dare } of minigameDares) {
    if (dare.kind !== 'minigame') continue;
    const mg = dare.minigame;
    if (mg.kind === 'deduction') {
      if (!knownFacts.has(mg.correctFactId)) {
        return `deduction.correctFactId "${mg.correctFactId}" not in manifest facts`;
      }
    }
    if (mg.kind === 'voodoo-recipe') {
      const missing = mg.correctItemIds.filter((id) => !knownItems.has(id));
      if (missing.length > 0) {
        return `voodoo-recipe.correctItemIds reference unknown items: ${missing.join(', ')}`;
      }
    }
    if (mg.kind === 'insult-duel') {
      const len = mg.exchanges.length;
      if (len < 3 || len > 7) {
        return `insult-duel.exchanges.length=${len} outside schema bounds 3-7`;
      }
    }
  }

  // Pool registry sanity — kind must be in MINIGAME_REGISTRY
  for (const { dare } of minigameDares) {
    if (dare.kind !== 'minigame') continue;
    if (!MINIGAME_REGISTRY[dare.minigame.kind]) {
      return `picked mini-game kind "${dare.minigame.kind}" not in MINIGAME_REGISTRY`;
    }
  }

  return null;
}

// Synthetic Pass-A interactablesResult — minimal seed so Pass B has slots to pick from.
const MYSTERY_INTERACTABLES: BuildInteractablesOutput = {
  interactables: [
    {
      id: 'ix_safe',
      name: { de: 'Tresor', en: 'Safe' },
      look: { text: { de: 'Schwerer Stahltresor.', en: 'Heavy steel safe.' } },
      locationId: 'buero',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Verschlossen.', en: 'Locked.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_akten',
      name: { de: 'Alte Akten', en: 'Old files' },
      look: { text: { de: 'Stapel von Akten.', en: 'Stack of files.' } },
      locationId: 'buero',
      tier: 'chain' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Du musst sie genauer prüfen.', en: 'You must examine them.' },
      gateOverrides: undefined,
    },
    {
      id: 'ix_notiz',
      name: { de: 'Zerknitterte Notiz', en: 'Crumpled note' },
      look: { text: { de: 'Eine Notiz mit kryptischen Zeichen.', en: 'A note with cryptic marks.' } },
      locationId: 'buero',
      tier: 'easter-egg' as const,
      useCombinations: undefined,
      removeAfterUse: undefined,
      defaultGateMessage: { de: 'Die Notiz ergibt noch keinen Sinn.', en: 'The note makes no sense yet.' },
      gateOverrides: undefined,
    },
  ],
};

async function runOnce(): Promise<RunResult> {
  try {
    const result = await buildDaresUseCase.execute({
      prompt: {
        hook: HOOK,
        beatsResult: BEATS,
        worldResult: WORLD,
        items: ITEMS,
        interactablesResult: MYSTERY_INTERACTABLES,
        targetAgeGroup: TARGET_AGE_GROUP,
        targets: TARGETS,
      },
      model: TEST_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: 'de',
    });
    const output = result.parsed;
    const failReason = validateMiniGameRules(output);
    if (failReason) {
      return { ok: false, reason: failReason, output };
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

describe('build-interactables — mini-games live-LLM eval', () => {
  it(`mystery adventure produces valid mini-game DAREs (${N} runs, all must pass)`, async () => {
    if (!shouldRun()) return;

    const results: RunResult[] = [];
    for (let i = 0; i < N; i++) {
      const r = await runOnce();
      results.push(r);
      const tag = r.ok ? 'PASS' : 'FAIL';
      console.log(`[build-minigames] run ${i + 1}/${N}: ${tag}${r.reason ? ` — ${r.reason}` : ''}`);
    }

    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
      throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
    }
  }, 5 * 60 * 1000);
});

// ============================================================================
// Scenario 2 — build-beats with a COMBAT beat
//
// Regression test for 2026-05-15 "insult-duel-as-combatMinigame-without-
// exchanges" bug: the LLM picked a Class C game for a COMBAT beat's
// combatMinigame, then omitted the required exchanges/recipe/distractor
// content because the schema for combatMinigame doesn't enforce class.
//
// Pool-filter fix flipped insult-duel.combatSuitable=false. This test
// verifies the LLM no longer picks Class-C kinds for combatMinigame.
// ============================================================================

const HEROIC_HOOK: AdventureHook = {
  id: 'hook_eval_combat',
  title: { de: 'Der Drachen-Showdown', en: 'The Dragon Showdown' },
  pitch: { de: 'Ein einsamer Ritter, ein Drache.', en: 'A lone knight, a dragon.' },
  summary: {
    de: 'Sir Eldric muss den Drachen in seiner Höhle besiegen, um das Königreich zu retten. Drei Schritte: Erkundung, Vorbereitung, Endkampf.',
    en: 'Sir Eldric must defeat the dragon in his cave to save the kingdom. Three steps: scouting, preparation, final fight.',
  },
  protagonistEntityId: 'ent-eldric',
  mainCharacterEntityIds: ['ent-eldric'],
  keyLocationHints: ['Drachenhöhle'],
  winConditionDraft: 'Eldric besiegt den Drachen.',
  centralConflict: 'Mut vs. überwältigender Gegner.',
  failConditionHint: undefined,
  adventureGenre: 'heroic-quest',
  themes: ['Heldenmut', 'Drache'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-1'],
  playerArchetype: {
    de: 'Erfahrener Ritter mit schwerem Schwert',
    en: 'Seasoned knight with a heavy sword',
  },
  internalArcHint: 'Eldric überwindet seine Selbstzweifel.',
  playerEntityId: 'ent-eldric',
  narrativeFraming: 'side-quest',
};

const HEROIC_BOOK_EXCERPTS: string[] = [
  'Die Sonne untergeht. Eldric steht vor der Höhle, in der der Drache haust.',
  'Sein Schwert ist schwer in seiner Hand. Er weiß, dass er nur eine Chance hat.',
];

// build-beats requires beats.length >= 3 (schema floor). Use a 5-beat layout
// matching the 9-11 age-group default — gives the LLM room to put HOOK + 2-3
// mid-beats + COMBAT + RESOLUTION. (Scenario 1's TARGETS uses beatCount=2
// because build-interactables doesn't validate that field — only counts
// hotspots.)
const BEATS_TARGETS: BuildTargets = {
  actionBudget: 60,
  beatCount: 5,
  minLocations: 2,
  minChainHotspots: 5,
  minUseCombos: 3,
  actionsPerBeat: 12,
};

async function runBuildBeatsOnce(): Promise<RunResult> {
  try {
    const result = await buildBeatsUseCase.execute({
      prompt: {
        hook: HEROIC_HOOK,
        targetAgeGroup: TARGET_AGE_GROUP,
        targets: BEATS_TARGETS,
        bookExcerpts: HEROIC_BOOK_EXCERPTS,
        bookLoreText: undefined,
      },
      model: TEST_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: 'de',
    });

    const beats = result.parsed.beats;
    const combatBeats = beats.filter((b) => b.type === 'COMBAT');
    if (combatBeats.length === 0) {
      // Acceptable — LLM chose not to add a COMBAT beat (e.g. went pure
      // OBSTACLE+CLIMAX). Test passes vacuously.
      return { ok: true };
    }

    // Validate combatMinigame on each COMBAT beat
    const classCKinds = new Set(['deduction', 'insult-duel', 'voodoo-recipe']);
    for (const beat of combatBeats) {
      const cb = beat as typeof beat & { combatMinigame?: { kind: string } };
      if (!cb.combatMinigame) continue; // optional — fine if absent
      if (classCKinds.has(cb.combatMinigame.kind)) {
        return {
          ok: false,
          reason: `COMBAT beat ${beat.id} has Class-C combatMinigame "${cb.combatMinigame.kind}" — forbidden (the prompt's combat-pool excludes Class-C games)`,
        };
      }
      // Cross-check against MINIGAME_REGISTRY
      const meta = MINIGAME_REGISTRY[cb.combatMinigame.kind as keyof typeof MINIGAME_REGISTRY];
      if (!meta) {
        return {
          ok: false,
          reason: `COMBAT beat ${beat.id} combatMinigame.kind "${cb.combatMinigame.kind}" not in MINIGAME_REGISTRY`,
        };
      }
      if (!meta.combatSuitable) {
        return {
          ok: false,
          reason: `COMBAT beat ${beat.id} combatMinigame.kind "${cb.combatMinigame.kind}" has combatSuitable=false in registry`,
        };
      }
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: `execute() threw: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

describe('build-beats — combatMinigame live-LLM eval', () => {
  it(`heroic-quest adventure picks only Class-A/B combatMinigame on COMBAT beats (${N} runs, all must pass)`, async () => {
    if (!shouldRun()) return;

    const results: RunResult[] = [];
    for (let i = 0; i < N; i++) {
      const r = await runBuildBeatsOnce();
      results.push(r);
      const tag = r.ok ? 'PASS' : 'FAIL';
      console.log(`[build-beats-combatMinigame] run ${i + 1}/${N}: ${tag}${r.reason ? ` — ${r.reason}` : ''}`);
    }

    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
      throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
    }
  }, 5 * 60 * 1000);
});

// ============================================================================
// Scenario 3 — build-self (playerSelf.dares discriminated-union schema)
//
// Regression test for 2026-05-15 "build-self forgot to teach the kind
// discriminator" bug (book 6f74846d): LLM emitted playerSelf.dares[0]
// without `kind`, schema rejected with "No matching discriminator".
//
// Each dare entry must have kind:"minigame" + minigame:{...} OR kind:"dice"
// + recoveryOnFail:{...}. Class-C is allowed on playerSelf (single-shot,
// unlike combatMinigame).
// ============================================================================

const FRIENDSHIP_BEATS: BuildBeatsOutput = {
  schemaVersion: 1,
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'Erster Tag', en: 'First day' },
      summary: { de: 'Marit kommt in der neuen Klasse an.', en: 'Marit arrives at the new class.' },
      completionCriteria: 'Marit ist im Klassenzimmer.',
      completion: { kind: 'visited-location', locationIds: ['klassenzimmer'] },
    },
    {
      id: 2,
      type: 'DISCOVERY',
      title: { de: 'Beobachten', en: 'Observe' },
      summary: { de: 'Marit beobachtet die Mitschüler.', en: 'Marit observes the classmates.' },
      completionCriteria: 'Marit hat die Stimmung erkannt.',
      completion: {
        kind: 'has-knowledge',
        factIds: ['stimmung_erkannt', 'mut_gefasst'],
      },
    },
    {
      id: 3,
      type: 'RESOLUTION',
      title: { de: 'Hand ausstrecken', en: 'Reach out' },
      summary: { de: 'Marit spricht jemanden an.', en: 'Marit speaks to someone.' },
      completionCriteria: 'Marit hat einen ersten Freund gefunden.',
      completion: { kind: 'has-knowledge', factIds: ['freundschaft_begonnen'] },
    },
  ],
  startBeatId: 1,
  winCondition: { de: 'Marit hat eine Freundin gefunden.', en: 'Marit made a friend.' },
  failCondition: { de: 'Der Tag bleibt einsam.', en: 'The day stays lonely.' },
  manifest: {
    npcs: [],
    locations: [{ id: 'klassenzimmer', biomeHint: 'urban' }],
    items: [
      { id: 'item_freundschaftsband', purposeHint: 'Symbol für Freundschaft' },
      { id: 'item_brotbox', purposeHint: 'Mittagessen' },
    ],
    facts: [
      { id: 'stimmung_erkannt', summaryHint: 'Marit hat die Klassenstimmung verstanden' },
      { id: 'mut_gefasst', summaryHint: 'Marit hat Mut zum Hingehen gefasst' },
      { id: 'freundschaft_begonnen', summaryHint: 'Erste Freundschaft etabliert' },
    ],
  },
  worldOutlineHints: undefined,
} as unknown as BuildBeatsOutput;

const FRIENDSHIP_ITEMS: BuildItemsOutput['items'] = [
  {
    id: 'item_freundschaftsband',
    name: { de: 'Buntes Freundschaftsband', en: 'Colorful friendship bracelet' },
    description: { de: 'Geknüpft aus bunten Fäden.', en: 'Knotted from colorful threads.' },
    purpose: 'critical',
    pickupable: true,
    initialLocation: 'klassenzimmer',
  },
  {
    id: 'item_brotbox',
    name: { de: 'Mamas Brotbox', en: 'Mom\'s lunchbox' },
    description: { de: 'Liebevoll gepackt.', en: 'Packed with love.' },
    purpose: 'optional',
    pickupable: true,
    initialLocation: 'klassenzimmer',
  },
] as unknown as BuildItemsOutput['items'];

async function runBuildSelfOnce(): Promise<RunResult> {
  try {
    const result = await buildSelfUseCase.execute({
      prompt: {
        hook: {
          id: 'hook_eval_self',
          title: { de: 'Marits erster Tag', en: 'Marit\'s first day' },
          pitch: { de: 'Schüchtern in neuer Klasse.', en: 'Shy in a new class.' },
          summary: {
            de: 'Marit ist schüchtern und sucht ihre erste Freundin in der neuen Klasse.',
            en: 'Marit is shy and looks for her first friend in the new class.',
          },
          protagonistEntityId: 'ent-marit',
          mainCharacterEntityIds: ['ent-marit'],
          keyLocationHints: ['Klassenzimmer'],
          winConditionDraft: 'Marit findet eine Freundin.',
          centralConflict: 'Schüchternheit vs. Wunsch nach Freundschaft.',
          failConditionHint: undefined,
          adventureGenre: 'friendship',
          themes: ['Mut', 'Erste Freundschaft'],
          naturalSize: 'compact',
          sourceSectionIds: ['sec-1'],
          playerArchetype: {
            de: 'Schüchterne Heldin mit verborgenem Mut',
            en: 'Shy hero with hidden courage',
          },
          internalArcHint: 'Marit schöpft Mut, um Hallo zu sagen.',
          playerEntityId: 'ent-marit',
          narrativeFraming: 'side-quest',
        },
        beatsResult: FRIENDSHIP_BEATS,
        items: FRIENDSHIP_ITEMS,
        // Minimal world + interactables stubs — this scenario asserts only
        // the `kind` discriminator of playerSelf.dares, not marker rules.
        worldResult: {
          schemaVersion: 1,
          startLocationId: 'klassenzimmer',
          npcs: [],
          locations: [
            {
              id: 'klassenzimmer',
              name: { de: 'Klassenzimmer', en: 'Classroom' },
              description: { de: '', en: '' },
              npcIds: [],
              connectionIds: [],
              interactableIds: [],
              biome: 'urban',
            },
          ],
        } as unknown as BuildWorldOutput,
        interactablesResult: { interactables: [] } as unknown as BuildInteractablesOutput,
        targetAgeGroup: TARGET_AGE_GROUP,
        protagonistName: 'Marit',
      },
      model: TEST_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: 'de',
    });

    const ps = result.parsed.playerSelf;
    const dares = ps.dares ?? [];
    if (dares.length === 0) {
      // Acceptable — LLM may produce a playerSelf with only talkSeeds /
      // useCombinations. Test passes vacuously (dares are optional 0-2).
      return { ok: true };
    }

    // Each dare must have a valid kind discriminator
    for (const dare of dares) {
      const d = dare as unknown as { kind?: string; id: string; minigame?: { kind: string } };
      if (d.kind !== 'minigame' && d.kind !== 'dice') {
        return {
          ok: false,
          reason: `playerSelf.dare "${d.id}" has invalid kind="${d.kind}" — must be 'minigame' or 'dice'`,
        };
      }
      if (d.kind === 'minigame') {
        if (!d.minigame) {
          return {
            ok: false,
            reason: `playerSelf.dare "${d.id}" kind=minigame missing minigame field`,
          };
        }
        if (!MINIGAME_REGISTRY[d.minigame.kind as keyof typeof MINIGAME_REGISTRY]) {
          return {
            ok: false,
            reason: `playerSelf.dare "${d.id}" minigame.kind="${d.minigame.kind}" not in registry`,
          };
        }
      }
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: `execute() threw: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

describe('build-self — playerSelf.dares live-LLM eval', () => {
  it(`friendship adventure produces valid playerSelf.dares discriminated unions (${N} runs, all must pass)`, async () => {
    if (!shouldRun()) return;

    const results: RunResult[] = [];
    for (let i = 0; i < N; i++) {
      const r = await runBuildSelfOnce();
      results.push(r);
      const tag = r.ok ? 'PASS' : 'FAIL';
      console.log(`[build-self-dares] run ${i + 1}/${N}: ${tag}${r.reason ? ` — ${r.reason}` : ''}`);
    }

    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
      throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
    }
  }, 5 * 60 * 1000);
});
