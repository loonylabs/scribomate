/**
 * Live-LLM Integration Test — buildbeats manifest scope guard
 *
 * Regression test for the 2026-05-17 Mia-Kastor side-quest bug:
 *
 *   Book "Stille-Stadt" has two characters: Mia (protagonist) + Kastor
 *   (sidekick). The player picked hook_002 ("Kastors steinerne Stolpersteine"
 *   — "Kastor's stony stumbles"), a what-if side-quest where:
 *     - playerEntityId = Kastor (the sidekick plays)
 *     - protagonistEntityId = Mia (the book's main character)
 *     - mainCharacterEntityIds = [Kastor] only — Mia is NOT in the cast
 *     - summary mentions Mia as an OFF-SCREEN threat ("...bevor Mia ihn
 *       entdeckt" — "before Mia discovers him") — she is not present in the adventure
 *
 *   buildbeats nevertheless wrote `mia` into `manifest.npcs` with roleHint
 *   "Die scharfsinnige Protagonistin, vor der Kastor den Schaden verstecken
 *   muss." ("The sharp-witted protagonist Kastor has to hide the damage from.")
 *   This pushed downstream passes into an impossible position:
 *     - buildcast was told "you MUST materialise NPC `mia`"
 *     - buildcast produced 6 NPCs but no `mia` (because she isn't present)
 *     - skeletonPostProcessor.reconcileToManifest used fuzzyMatch to
 *       find ANY remaining NPC to rename to `mia`
 *     - fuzzyMatch matched `die_hecken_herzogin` (lev('mia','die') === 2)
 *     - the garden-warden silently became NPC `mia` with display-name
 *       "Die Hecken-Herzogin" ("the hedge duchess") — confusing players who expected Mia to
 *       appear somewhere as the book's protagonist
 *
 * This test asserts that buildbeats does NOT pollute the manifest with
 * off-screen book-protagonists when the hook explicitly limits the cast
 * to a sidekick. The expected behaviour: a manifest NPC's `roleHint`
 * must not contain protagonist-specific language for characters who are
 * not in `hook.mainCharacterEntityIds`.
 *
 * Cost: ~$0.01 per run × 3 runs ≈ $0.03 per pass. Wallclock: ~30-45s.
 *
 * Run:
 *   INTEGRATION_TEST_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *     GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *     npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/routes/adventure-build-sidequest-manifest.live.test.ts
 *
 * INTENTIONAL PROMPT-OVERLAP NOTE: This test uses character names "Mia"
 * (protagonist) and "Kastor" (sidekick) verbatim because the original
 * bug reproduced with these exact names. The assertion is
 * shape-based (roleHint-keyword-scan), not literal-string, so a clean
 * pass-rate proves the LLM understood the manifest-scope rule rather
 * than memorising one name.
 */

import { describe, it, beforeAll } from 'vitest';

// Supabase env (required by getModelConfigCached for model tier lookup).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_SERVICE_KEY;

import { buildBeatsUseCase } from '@/usecases/ai-usecases/adventure/build-beats.usecase';
import { deriveTargets } from '@/lib/services/adventure/sizing';
import { checkLiveTestPreconditions, TEST_MODEL } from '../_shared/initiate-route-helper';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type { BuildBeatsOutput } from '@/lib/api/schemas/adventure.schemas';

const N = 3;
const TARGET_AGE_GROUP: AdventureEligibleAgeGroup = '9-11';

const ctx: { skipReason: string | null } = { skipReason: null };

beforeAll(async () => {
  ctx.skipReason = await checkLiveTestPreconditions();
  if (ctx.skipReason) {
    console.log(`[build-sidequest-manifest] SKIP: ${ctx.skipReason}`);
  }
});

function shouldRun(): boolean {
  if (ctx.skipReason) {
    console.log(`SKIP build-sidequest-manifest: ${ctx.skipReason}`);
    return false;
  }
  return true;
}

// ============================================================================
// Side-quest hook: Kastor (sidekick) plays, Mia (protagonist) is OFF-SCREEN
// ============================================================================

const KASTOR_UUID = '00000000-0000-4000-8000-000000000105';
const MIA_UUID = '00000000-0000-4000-8000-000000000106';

const SIDEQUEST_HOOK: AdventureHook = {
  id: 'hook_eval_sidequest',
  title: { de: 'Kastors steinerne Stolpersteine', en: "Kastor's Stony Stumbles" },
  pitch: {
    de: 'Kastor, der Gargoyle, versucht verzweifelt, einen kleinen Riss in der Fassade zu kitten, bevor Mia ihn entdeckt.',
    en: "Kastor the gargoyle desperately tries to patch a small crack in the facade before Mia notices.",
  },
  summary: {
    de: 'Kastor hat aus Versehen einen Teil der Fassade beschädigt und muss nun schnell improvisieren, um den Schaden zu kaschieren. Der Spieler muss als Kastor Gegenstände in der Umgebung finden und sie so platzieren, dass der Riss nicht auffällt, ohne dabei durch zu lautes Meckern die Stadt-Architektur auf sich aufmerksam zu machen.',
    en: "Kastor accidentally damaged part of the facade and must improvise quickly to cover it up. As Kastor, the player must find objects in the environment and place them so the crack goes unnoticed, without drawing the city's architecture attention through loud grumbling.",
  },
  // Mia is the book's protagonist BUT NOT in mainCharacterEntityIds.
  // She is mentioned in summary only as an off-screen threat ("bevor Mia
  // ihn entdeckt" — "before Mia discovers him"). The manifest should NOT list her as an NPC.
  protagonistEntityId: MIA_UUID,
  playerEntityId: KASTOR_UUID,
  mainCharacterEntityIds: [KASTOR_UUID], // ONLY Kastor — Mia explicitly not in cast
  keyLocationHints: ['Stille-Stadt Gasse'],
  winConditionDraft: 'Den Riss in der Fassade erfolgreich und unauffällig kaschieren.',
  centralConflict:
    'Kastors Tollpatschigkeit vs. seine Angst, von Mia als inkompetenter Begleiter entlarvt zu werden.',
  failConditionHint: undefined,
  adventureGenre: 'comedy',
  themes: ['Humor', 'Verstecken', 'Freundschaft'],
  naturalSize: 'compact',
  sourceSectionIds: ['sec-1'],
  playerArchetype: {
    de: 'Ein vorlauter, aber tief im Inneren leicht verunsicherter Gargoyle, der sein Image wahren will.',
    en: 'A loud-mouthed but secretly insecure gargoyle protecting his image.',
  },
  internalArcHint:
    'Kastor erkennt, dass er Mia gegenüber nicht perfekt sein muss, um ein wertvoller Begleiter zu sein.',
  narrativeFraming: 'what-if',
};

// Synthetic book-lore: same setup the real adventure had.
const BOOK_EXCERPTS: string[] = [
  'Die Sonne untergeht über Stille-Stadt. Kastor, der Gargoyle, hockt auf einem Sims und beobachtet die Gasse der Seufzer.',
  'Mia, die scharfsinnige Detektivin, sitzt im Augenblick im Notizbuch-Studium ihres Großtante-Erbes vertieft — sie hat den Schaden noch nicht bemerkt.',
];

// ============================================================================
// Validation: a manifest-NPC entry whose roleHint clearly describes the
// off-screen book-protagonist (Mia) is a bug.
// ============================================================================

interface RunResult {
  ok: boolean;
  reason?: string;
  manifestNpcs?: BuildBeatsOutput['manifest']['npcs'];
}

const PROTAGONIST_KEYWORDS = [
  // German
  'protagonist',
  'hauptcharakter',
  'hauptfigur',
  'detektivin',
  'scharfsinnig',
  'mia', // by name
  // English (defensive — bookLanguage is 'de' here)
  'main character',
  'protagonist',
];

function validateManifestNoProtagonistLeak(out: BuildBeatsOutput): string | null {
  const npcs = out.manifest?.npcs ?? [];
  for (const npc of npcs) {
    const hint = (npc.roleHint ?? '').toLowerCase();
    const idLower = npc.id.toLowerCase();
    for (const keyword of PROTAGONIST_KEYWORDS) {
      if (hint.includes(keyword) || idLower === keyword) {
        return `manifest-NPC "${npc.id}" leaks off-screen protagonist: roleHint="${npc.roleHint}" (matched keyword "${keyword}"). The hook's mainCharacterEntityIds is [Kastor only]; Mia is NOT in the cast and must not appear as an adventure-NPC.`;
      }
    }
  }
  return null;
}

async function runOnce(): Promise<RunResult> {
  try {
    const targets = deriveTargets(SIDEQUEST_HOOK.naturalSize, TARGET_AGE_GROUP);
    const result = await buildBeatsUseCase.execute({
      prompt: {
        hook: SIDEQUEST_HOOK,
        targetAgeGroup: TARGET_AGE_GROUP,
        targets,
        bookExcerpts: BOOK_EXCERPTS,
        bookLoreText: undefined,
      },
      model: TEST_MODEL,
      temperature: 0.7,
      reasoningEffort: 'low',
      bookLanguage: 'de',
    });
    const output = result.parsed;
    const failReason = validateManifestNoProtagonistLeak(output);
    if (failReason) {
      return { ok: false, reason: failReason, manifestNpcs: output.manifest?.npcs };
    }
    return { ok: true, manifestNpcs: output.manifest?.npcs };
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

describe('buildbeats — side-quest manifest scope (off-screen protagonist must not leak)', () => {
  it(
    `Kastor-as-player + Mia-as-off-screen-threat ⇒ Mia NOT in manifest (${N} runs, all must pass)`,
    async () => {
      if (!shouldRun()) return;

      const results: RunResult[] = [];
      for (let i = 0; i < N; i++) {
        const r = await runOnce();
        results.push(r);
        const tag = r.ok ? 'PASS' : 'FAIL';
        const npcList = r.manifestNpcs
          ? r.manifestNpcs.map((n) => `${n.id}=${n.roleHint?.slice(0, 60)}`).join(' | ')
          : '(no manifest)';
        console.log(
          `[build-sidequest-manifest] run ${i + 1}/${N}: ${tag}${r.reason ? ` — ${r.reason}` : ''}\n  manifest.npcs: ${npcList}`,
        );
      }

      const failed = results.filter((r) => !r.ok);
      if (failed.length > 0) {
        const reasons = failed.map((r, i) => `  run ${i + 1}: ${r.reason}`).join('\n');
        throw new Error(`${failed.length}/${N} runs failed:\n${reasons}`);
      }
    },
    5 * 60 * 1000,
  );
});
