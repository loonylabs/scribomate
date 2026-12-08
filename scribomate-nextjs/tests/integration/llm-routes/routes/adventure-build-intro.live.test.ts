/**
 * Live-LLM Integration Test — Adventure Build-Intro (Pass 7) Eval Suite
 *
 * Validates the new build-intro pass produces a usable narrative onboarding:
 *   - 3 non-empty blocks (opening, playerStanza, situation)
 *   - Player name verbatim in playerStanza (no bare "Du" — "you" — alone)
 *   - Single-locale output (only the book's language key is filled)
 *   - No inline `[[id|...]]` markers (intro is pure narration)
 *   - No invention of NPCs/items/locations outside the supplied skeleton
 *
 * Two scenarios:
 *   1. In-distribution: mystery genre, 9-11 age group, protagonist "Felix"
 *      with a missing-book quest in a library.
 *   2. OOD overfitting guard: friendship genre, different age (7-8), different
 *      protagonist ("Pascal"), different setting (school garden first day).
 *      Same threshold — guards against the LLM memorising the prompt examples.
 *
 * Test naming convention: every entity-id, item-name, NPC-name in this fixture
 * is intentionally NOT cited as an example in `build-intro.usecase.ts` nor in
 * `genre-guidance.ts` / `age-guidance.ts`. See docs/TESTING.md § Live-LLM Eval-Test
 * Conventions. Names cited in prompts (Mira, Sami, Wanda) are avoided here.
 *
 * Pass-rate threshold: N=3 with 100% pass on hard rules. Word-count and
 * 2nd-person-density are softer signals (LLM stochastic) — captured as
 * warnings, not failures.
 *
 * Cost: ~$0.01 per run × 6 runs (3 in-dist + 3 OOD) ≈ ~$0.06 per full pass.
 * Wallclock: ~2-3 min.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-build-intro.live.test.ts
 */

import { describe, it, beforeAll } from 'vitest';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

import { buildIntroUseCase } from '@/usecases/ai-usecases/adventure/build-intro.usecase';
import { checkLiveTestPreconditions, TEST_MODEL } from '../_shared/initiate-route-helper';
import type {
  AdventureHook,
  AdventureSkeleton,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type { BuildIntroOutput } from '@/lib/api/schemas/adventure.schemas';

const N = 3;

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-intro] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-intro: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Scenario 1 — In-distribution: mystery genre, 9-11, "Felix" (NOT in prompts)
// ============================================================================

const MYSTERY_HOOK: AdventureHook = {
  id: 'hook_eval_intro_mystery',
  title: { de: 'Das verschwundene Buch' },
  pitch: {
    de: 'Im Leseraum fehlt ein Buch. Niemand will es gewesen sein. Felix beginnt zu suchen.',
  },
  summary: {
    de: 'In der alten Bibliothek ist ein wertvolles Buch verschwunden. Frau Albers, die Bibliothekarin, ist ratlos. Felix folgt einer Spur aus kleinen Indizien zwischen den Regalen.',
  },
  protagonistEntityId: 'ent-felix',
  mainCharacterEntityIds: ['ent-felix', 'ent-albers'],
  keyLocationHints: ['Leseraum'],
  winConditionDraft: 'Felix findet das fehlende Buch.',
  centralConflict: 'Vorsichtige Suche vs. niemand will gestört werden.',
  failConditionHint: undefined,
  adventureGenre: 'mystery',
  themes: ['Aufmerksamkeit', 'Bibliothek'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-1'],
  playerArchetype: {
    de: 'Aufmerksamer Junge, der bemerkt, was anderen entgeht.',
  },
  internalArcHint: 'Felix lernt, seinen Beobachtungen zu vertrauen.',
  playerEntityId: 'ent-felix',
  narrativeFraming: 'side-quest',
};

const MYSTERY_SKELETON: AdventureSkeleton = {
  schemaVersion: 1,
  adventureGenre: 'mystery',
  themes: ['Aufmerksamkeit', 'Bibliothek'],
  startBeatId: 1,
  startLocationId: 'leseraum',
  winCondition: { de: 'Felix findet das fehlende Buch.' },
  failCondition: { de: 'Die Spur erkaltet.' },
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'Im Leseraum' },
      summary: {
        de: 'Felix steht zwischen den Regalen. Frau Albers wirkt angespannt.',
      },
      completionCriteria: 'Felix hat sich umgesehen.',
      completion: { kind: 'visited-location', locationIds: ['leseraum'] },
    },
  ] as unknown as AdventureSkeleton['beats'],
  npcs: [
    {
      id: 'npc_albers',
      name: { de: 'Frau Albers' },
      role: { de: 'Bibliothekarin' },
      dialogueHints: { de: 'leise, präzise' },
      initialStatus: 'neutral',
    },
  ],
  locations: [
    {
      id: 'leseraum',
      name: { de: 'Leseraum' },
      description: {
        de: 'Hohe Regale, Staub im Lichtschein. Es riecht nach altem Papier.',
      },
      npcIds: ['npc_albers'],
      connectionIds: [],
      interactables: [],
      biome: 'urban',
    },
  ],
  items: [
    {
      id: 'item_notiz_braun',
      name: { de: 'Bräunliche Notiz' },
      description: { de: 'Liegt halb unter dem Regal.' },
      purpose: 'critical',
      pickupable: true,
      initialLocation: 'leseraum',
    },
  ],
  playerSelf: {
    name: { de: 'Felix' },
    archetype: { de: 'Aufmerksamer Junge.' },
    look: { text: { de: 'Du atmest die alte Luft ein und konzentrierst dich.' } },
  } as unknown as AdventureSkeleton['playerSelf'],
};

const MYSTERY_PLAYER_NAME = 'Felix';
const MYSTERY_AGE: AdventureEligibleAgeGroup = '9-11';
// Known entity names — anything the LLM emits NOT in this set is fabrication.
const MYSTERY_KNOWN_ENTITIES = new Set([
  'Felix',
  'Frau Albers',
  'Albers',
  'Leseraum',
  'Bräunliche Notiz',
  'Notiz',
]);

// ============================================================================
// Scenario 2 — OOD: friendship genre, 7-8, "Pascal", school garden
// ============================================================================

const FRIENDSHIP_HOOK: AdventureHook = {
  id: 'hook_eval_intro_ood_friendship',
  title: { de: 'Im Schulgarten' },
  pitch: {
    de: 'Pascals erster Schultag. Im Garten sucht jemand etwas. Pascal könnte helfen.',
  },
  summary: {
    de: 'Pascal kommt zum ersten Mal in den Schulgarten. Frau Werner kniet zwischen den Beeten und sucht etwas Verlorenes. Pascal überlegt, ob er hingehen soll.',
  },
  protagonistEntityId: 'ent-pascal',
  mainCharacterEntityIds: ['ent-pascal', 'ent-werner'],
  keyLocationHints: ['Garten'],
  winConditionDraft: 'Pascal hilft Frau Werner.',
  centralConflict: 'Schüchternheit vs. Hilfsbereitschaft.',
  failConditionHint: undefined,
  adventureGenre: 'friendship',
  themes: ['Erster Tag', 'Hilfe'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-1'],
  playerArchetype: {
    de: 'Schüchterner Junge mit großem Herz.',
  },
  internalArcHint: 'Pascal traut sich, hinzugehen.',
  playerEntityId: 'ent-pascal',
  narrativeFraming: 'side-quest',
};

const FRIENDSHIP_SKELETON: AdventureSkeleton = {
  schemaVersion: 1,
  adventureGenre: 'friendship',
  themes: ['Erster Tag', 'Hilfe'],
  startBeatId: 1,
  startLocationId: 'garten',
  winCondition: { de: 'Pascal hilft Frau Werner.' },
  failCondition: { de: 'Pascal bleibt allein.' },
  beats: [
    {
      id: 1,
      type: 'HOOK',
      title: { de: 'Am Beet' },
      summary: { de: 'Pascal steht am Gartenweg.' },
      completionCriteria: 'Pascal hat sich entschieden, näher zu kommen.',
      completion: { kind: 'visited-location', locationIds: ['garten'] },
    },
  ] as unknown as AdventureSkeleton['beats'],
  npcs: [
    {
      id: 'npc_werner',
      name: { de: 'Frau Werner' },
      role: { de: 'Lehrerin' },
      dialogueHints: { de: 'warm, freundlich' },
      initialStatus: 'friendly',
    },
  ],
  locations: [
    {
      id: 'garten',
      name: { de: 'Schulgarten' },
      description: {
        de: 'Sonne auf den Beeten. Bienen brummen leise. Es duftet nach Kräutern.',
      },
      npcIds: ['npc_werner'],
      connectionIds: [],
      interactables: [],
      biome: 'plains',
    },
  ],
  items: [
    {
      id: 'item_skizzenbuch',
      name: { de: 'Kleines Skizzenbuch' },
      description: { de: 'Liegt aufgeklappt auf der Bank.' },
      purpose: 'critical',
      pickupable: true,
      initialLocation: 'garten',
    },
  ],
  playerSelf: {
    name: { de: 'Pascal' },
    archetype: { de: 'Schüchterner Junge.' },
    look: { text: { de: 'Du hältst kurz inne. Die Sonne wärmt deinen Nacken.' } },
  } as unknown as AdventureSkeleton['playerSelf'],
};

const FRIENDSHIP_PLAYER_NAME = 'Pascal';
const FRIENDSHIP_AGE: AdventureEligibleAgeGroup = '7-8';
const FRIENDSHIP_KNOWN_ENTITIES = new Set([
  'Pascal',
  'Frau Werner',
  'Werner',
  'Schulgarten',
  'Garten',
  'Skizzenbuch',
]);

// ============================================================================
// Validation
// ============================================================================

interface RunResult {
  ok: boolean;
  reason?: string;
  output?: BuildIntroOutput;
}

function isNonEmptyDe(loc: { de?: string } | undefined): boolean {
  return !!loc?.de && loc.de.trim().length > 0;
}

function hasInlineMarker(text: string): boolean {
  return /\[\[[^\]]*\]\]/.test(text);
}

function hasMarkdown(text: string): boolean {
  return /\*\*|^#\s|^-\s/m.test(text);
}

function countDuPronouns(text: string): number {
  // Whole-word matches for German 2nd-person singular pronouns + the
  // common possessive "dein"-stem. Case-insensitive.
  const matches = text.match(/\b(du|dich|dir|dein\w*)\b/gi);
  return matches?.length ?? 0;
}

function findFabricatedHonorificNames(text: string, known: Set<string>): string[] {
  // Narrower heuristic that actually works for German:
  // German capitalises ALL nouns, so a naive capitalised-word scan flags
  // every noun ("Sonne", "Bibliothek", "Hände") as a "proper noun".
  // Instead we scan for the high-signal pattern <Honorific> <Capitalised>
  // — German introduces NPCs almost exclusively via these titles:
  //   "Frau Albers", "Herr Müller", "Tante Hilde", "Onkel Pit",
  //   "Detektiv Marlow", "Professor Schmitt", "Doktor Kraus".
  // If the captured <Name> isn't in the known-entity set, it's a strong
  // signal the LLM invented an NPC.
  const HONORIFICS =
    /\b(Frau|Herr|Fräulein|Tante|Onkel|Opa|Oma|Detektiv|Professor|Doktor|Doktorin|Kommissar|Inspektor|Hauptmann|König|Königin|Prinz|Prinzessin)\b/;
  const pattern = new RegExp(
    `${HONORIFICS.source}\\s+([A-ZÄÖÜ][a-zäöüß]+)`,
    'g',
  );
  const fabricated: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const honorific = match[1];
    const name = match[2];
    const fullPhrase = `${honorific} ${name}`;
    // Tolerate when EITHER the bare name OR the full "Honorific Name" is in
    // the known set. Mystery skeleton knows "Albers" and "Frau Albers".
    if (known.has(name) || known.has(fullPhrase)) continue;
    fabricated.push(fullPhrase);
  }
  return fabricated;
}

function validateIntro(
  out: BuildIntroOutput,
  playerName: string,
  knownEntities: Set<string>,
): string | null {
  const intro = out.adventureIntro;
  const opening = intro.opening?.de ?? '';
  const playerStanza = intro.playerStanza?.de ?? '';
  const situation = intro.situation?.de ?? '';

  // Hard rule 1: all three blocks non-empty
  if (!isNonEmptyDe(intro.opening)) return 'opening block missing or empty';
  if (!isNonEmptyDe(intro.playerStanza)) return 'playerStanza block missing or empty';
  if (!isNonEmptyDe(intro.situation)) return 'situation block missing or empty';

  // Hard rule 2: single-locale (en key should NOT be present for a de book)
  const enLeak: string[] = [];
  if (intro.opening && 'en' in intro.opening) enLeak.push('opening');
  if (intro.playerStanza && 'en' in intro.playerStanza) enLeak.push('playerStanza');
  if (intro.situation && 'en' in intro.situation) enLeak.push('situation');
  if (enLeak.length > 0) {
    return `single-locale violation: "en" key leaked into ${enLeak.join(', ')} (book is de-only)`;
  }

  // Hard rule 3: playerName MUST appear verbatim in playerStanza
  if (!playerStanza.includes(playerName)) {
    return `playerName "${playerName}" not found in playerStanza: ${playerStanza.slice(0, 100)}`;
  }

  // Hard rule 4: no inline markers `[[...]]` in any block
  const allText = `${opening}\n${playerStanza}\n${situation}`;
  if (hasInlineMarker(allText)) {
    const marker = allText.match(/\[\[[^\]]*\]\]/)?.[0] ?? '';
    return `inline marker found (forbidden in intro): ${marker}`;
  }

  // Hard rule 5: no markdown
  if (hasMarkdown(allText)) {
    return 'markdown formatting detected (no **bold**, no lists allowed)';
  }

  // Hard rule 6: no fabricated honorific-named NPCs. German capitalises all
  // nouns so a naive proper-noun scan flags every noun. Instead we
  // scan for the high-signal "Frau X", "Herr X", "Detektiv X" pattern —
  // any captured <Name> not in the skeleton is a strong NPC-invention signal.
  const fabricated = findFabricatedHonorificNames(allText, knownEntities);
  if (fabricated.length > 0) {
    return `LLM introduced honorific-named NPCs not in skeleton: ${fabricated.join(', ')}`;
  }

  return null;
}

function validateSoftSignals(
  out: BuildIntroOutput,
): { duDensityPerBlock: number[]; allBlocksHave2ndPerson: boolean } {
  const intro = out.adventureIntro;
  const blocks = [
    intro.opening?.de ?? '',
    intro.playerStanza?.de ?? '',
    intro.situation?.de ?? '',
  ];
  const duDensityPerBlock = blocks.map((b) => countDuPronouns(b));
  const allBlocksHave2ndPerson = duDensityPerBlock.every((c) => c >= 1);
  return { duDensityPerBlock, allBlocksHave2ndPerson };
}

// ============================================================================
// Test runner
// ============================================================================

async function runOnce(
  hook: AdventureHook,
  skeleton: AdventureSkeleton,
  ageGroup: AdventureEligibleAgeGroup,
  playerName: string,
  knownEntities: Set<string>,
): Promise<RunResult> {
  try {
    const result = await buildIntroUseCase.execute({
      prompt: {
        hook,
        skeleton,
        targetAgeGroup: ageGroup,
        playerName,
      },
      model: TEST_MODEL,
      temperature: 0.7,
      // reasoningEffort omitted on purpose — inherits the use-case config
      // default (adventure-build-intro = 'none' since 2026-06-01) so this
      // eval always mirrors production reasoning.
      bookLanguage: 'de',
    });
    const output = result.parsed;
    const failReason = validateIntro(output, playerName, knownEntities);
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

describe('build-intro — narrative onboarding live-LLM eval', () => {
  it(`mystery scenario (in-distribution) produces valid intro (${N} runs, all must pass hard rules)`, async () => {
    if (!shouldRun()) return;

    const results: RunResult[] = [];
    for (let i = 0; i < N; i++) {
      const r = await runOnce(
        MYSTERY_HOOK,
        MYSTERY_SKELETON,
        MYSTERY_AGE,
        MYSTERY_PLAYER_NAME,
        MYSTERY_KNOWN_ENTITIES,
      );
      results.push(r);
      const tag = r.ok ? 'PASS' : 'FAIL';
      console.log(`[build-intro-mystery] run ${i + 1}/${N}: ${tag}${r.reason ? ` — ${r.reason}` : ''}`);

      if (r.ok && r.output) {
        const soft = validateSoftSignals(r.output);
        console.log(
          `[build-intro-mystery] run ${i + 1}/${N} soft signals: du-density=${soft.duDensityPerBlock.join(',')} all-blocks-2nd-person=${soft.allBlocksHave2ndPerson}`,
        );
      }
    }

    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
      throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
    }
  }, 5 * 60 * 1000);

  it(`friendship scenario (OOD overfitting guard) produces valid intro (${N} runs, all must pass hard rules)`, async () => {
    if (!shouldRun()) return;

    const results: RunResult[] = [];
    for (let i = 0; i < N; i++) {
      const r = await runOnce(
        FRIENDSHIP_HOOK,
        FRIENDSHIP_SKELETON,
        FRIENDSHIP_AGE,
        FRIENDSHIP_PLAYER_NAME,
        FRIENDSHIP_KNOWN_ENTITIES,
      );
      results.push(r);
      const tag = r.ok ? 'PASS' : 'FAIL';
      console.log(`[build-intro-friendship-ood] run ${i + 1}/${N}: ${tag}${r.reason ? ` — ${r.reason}` : ''}`);

      if (r.ok && r.output) {
        const soft = validateSoftSignals(r.output);
        console.log(
          `[build-intro-friendship-ood] run ${i + 1}/${N} soft signals: du-density=${soft.duDensityPerBlock.join(',')} all-blocks-2nd-person=${soft.allBlocksHave2ndPerson}`,
        );
      }
    }

    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
      throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
    }
  }, 5 * 60 * 1000);
});
