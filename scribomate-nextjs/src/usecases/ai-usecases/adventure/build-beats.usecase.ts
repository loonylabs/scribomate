/**
 * Build Adventure Beats — BUILD pass 1
 *
 * Designs the dramatic structure of an adventure given a hook and length-bias.
 * Output: ordered beats[3..9] with win/fail conditions. Subsequent passes
 * (build-world, build-actions) flesh out the world around these beats.
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import type { UseCase } from '@/shared/config/usecase.config';
import {
  buildBeatsOutputSchema,
  type BuildBeatsOutput,
} from '@/lib/api/schemas/adventure.schemas';
import { sanitizeMalformedBeats } from '@/lib/services/adventure/buildActionsHelpers';
import {
  type AdventureHook,
  type AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import { getMiniGamesCombatGuidanceDe } from '@/lib/ai/prompts/de/adventure/minigames-guidance';
import { getMiniGamesCombatGuidanceEn } from '@/lib/ai/prompts/en/adventure/minigames-guidance';
import { getAvailablePoolForAdventure } from '@/lib/services/adventure/minigames/poolForAdventure';
import { getBuildBeatsAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getBuildBeatsAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getBuildBeatsGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getBuildBeatsGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';

export interface BuildBeatsRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    targetAgeGroup: AdventureEligibleAgeGroup;
    /** Quantitative build targets derived from hook.naturalSize + age. */
    targets: BuildTargets;
    /** Snippets from the book to inspire BUILD. Pre-trimmed by orchestrator. */
    bookExcerpts: string[];
    /**
     * Pre-formatted book-lore context (concept + setting + characters +
     * compressed sections). Injected at the top of the prompt as the
     * world-anchor. Empty string when bundle has no content.
     * @see formatBookLoreContext in promptBlocks.ts
     */
    bookLoreText?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildBeatsResult extends BaseAIResult {
  parsed: BuildBeatsOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildBeatsUseCase extends EntityCreatorBaseUseCase<
  BuildBeatsRequest,
  BuildBeatsResult
> {
  readonly useCase: UseCase = 'adventure-build-beats';

  protected getEntityName(): string {
    return 'adventure-build-beats';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    // Generic system message — age-specific guidance is injected into the
    // user message via getBuildBeatsAgeGuidanceDe/En. Keep this prompt
    // age-agnostic so a single system message works for the full
    // 7-8 / 9-11 / 12-13 spectrum.
    return locale === 'de'
      ? 'Du bist ein erfahrener Pen-&-Paper-Spielleiter, der Adventure-Skelette für Kinder entwirft. Du passt Komplexität an die Zielaltersgruppe an und färbst Beat-Struktur + Stil entsprechend dem Adventure-Genre — beides wird dir in der Nutzer-Nachricht mitgegeben. WICHTIG: Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Gib JSON gemäß Schema zurück.'
      : 'You are a seasoned pen-&-paper game master designing adventure skeletons for children. You tailor complexity to the target age group and colour beat structure + style per the adventure genre — both provided in the user message. IMPORTANT: when Age- and Genre-Guidance conflict, Age takes priority. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildBeatsRequest['prompt']): string {
    return buildBeatsPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildBeatsResult {
    // Fail-fast on parse/schema errors so the pipeline retry-loop gets a
    // real re-sample (empty-default would propagate corrupt state to later
    // passes and confuse validate-skeleton).
    let parsed: BuildBeatsOutput;
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildBeats] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    // Gemini drops `combatMinigame.difficulty` ~5% of the time on COMBAT
    // beats. Inject the beat's own difficulty before Zod runs so a 1-field
    // drift doesn't burn the single MAX_VALIDATE retry. See the sanitizer
    // JSDoc for the full analysis.
    const beatFixes = sanitizeMalformedBeats(raw);
    if (beatFixes > 0) {
      logger.warn('[BuildBeats] injected missing combatMinigame.difficulty before schema check', {
        context: this.constructor.name,
        metadata: { fixCount: beatFixes },
      });
    }

    const result = buildBeatsOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildBeats] Schema validation failed', {
        context: this.constructor.name,
        metadata: { errors: result.error.issues.slice(0, 5), content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    parsed = result.data;

    return {
      parsed,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const buildBeatsUseCase = new BuildBeatsUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildBeatsPrompt(
  input: BuildBeatsRequest['prompt'],
  locale: Locale,
): string {
  const target = input.targets.beatCount;
  const actionBudget = input.targets.actionBudget;
  const actionsPerBeat = input.targets.actionsPerBeat;

  const hookSummary = input.hook.summary[locale] ?? input.hook.summary.de ?? '';
  const hookTitle = input.hook.title[locale] ?? input.hook.title.de ?? '';
  const playerArchetype =
    input.hook.playerArchetype?.[locale] ?? input.hook.playerArchetype?.de ?? '';
  const internalArc = input.hook.internalArcHint ?? '';
  const framing = input.hook.narrativeFraming;
  // Side-quest / what-if framings carry a structural risk: the LLM tends to
  // promote the book's protagonist (mentioned in summary as an off-screen
  // threat/motivator) into manifest.npcs. The cast-scope rule below pushes
  // back. `framing === 'after-story'` is the only framing where the
  // book-protagonist is plausibly an adventure-NPC by default.
  const isSidekickPlayed = framing === 'side-quest' || framing === 'what-if';

  const bookExcerptsBlock = input.bookExcerpts.length
    ? input.bookExcerpts.map((s, i) => `[Excerpt ${i + 1}]\n${s}`).join('\n\n')
    : '(no excerpts provided)';

  const ageGuidance =
    locale === 'de'
      ? getBuildBeatsAgeGuidanceDe(input.targetAgeGroup)
      : getBuildBeatsAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getBuildBeatsGenreGuidanceDe(input.hook.adventureGenre)
      : getBuildBeatsGenreGuidanceEn(input.hook.adventureGenre);

  // Combat-suitable mini-game pool — for OPTIONAL combatMinigame field on
  // COMBAT beats. LLM picks if a skill-game fits the combat dramaturgically.
  const combatMiniGamePool = getAvailablePoolForAdventure(
    input.hook.adventureGenre,
    input.targetAgeGroup,
    true,
  );
  const combatGuidance =
    locale === 'de'
      ? getMiniGamesCombatGuidanceDe(combatMiniGamePool)
      : getMiniGamesCombatGuidanceEn(combatMiniGamePool);

  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';

  return locale === 'de'
    ? `${loreBlock}Entwirf das Beat-Skelett für ein spielbares Abenteuer. Die obige BUCH-WELT ist verbindlicher Anker — Re-Use bestehender Charaktere und tonale Treue zum Buch sind Pflicht.

HOOK
- Titel: ${hookTitle}
- Zentraler Konflikt: ${input.hook.centralConflict}
- Win-Condition (Entwurf): ${input.hook.winConditionDraft}
- Genre: ${input.hook.adventureGenre}
- Themen: ${input.hook.themes.join(', ')}
- Zielgruppe: ${input.targetAgeGroup} Jahre

SPIELER-PERSPEKTIVE (Adventure-Framing — verbindlich)
- Narrative-Framing: ${framing}${
  isSidekickPlayed
    ? ' — Der Spieler ist NICHT zwingend die Hauptfigur des Buches. Designe das Beat-Skelett um die unten genannte Spieler-Persona, nicht um den Buch-Protagonisten.'
    : ' — Standard-Adventure mit dem Buch-Protagonisten als Spieler.'
}
- Spieler-Persona: ${playerArchetype || '(nicht gesetzt)'}
- Innerer Bogen: ${internalArc || '(nicht gesetzt)'}

ZUSAMMENFASSUNG DER QUEST
${hookSummary}

BUCH-AUSSCHNITTE (für Welt-Konsistenz)
${bookExcerptsBlock}

${ageGuidance}

${genreGuidance}

${combatGuidance}

DESIGN-VORGABEN
- Beat-Anzahl: GENAU ${target} (nicht weniger, nicht mehr — der Validator prüft das hart und retried sonst)
- Aktion-Budget GESAMT: ~${actionBudget} Spieler-Klicks bis zum Adventure-Ende
- Aktionen pro Beat (Richtwert, weicher Hint):
    * HOOK + RESOLUTION jeweils 3-5 Aktionen (Intro/Outro, knapp)
    * Mittel-Beats (DISCOVERY/OBSTACLE/HELP/CLIMAX): ~${actionsPerBeat}-${actionsPerBeat + 4} Aktionen
    * COMBAT: 5-8 Aktionen (eigene Würfel-Mechanik treibt die Zeit)
- Reihenfolge der Beat-Typen ist flexibel, aber typische Folge:
  HOOK → DISCOVERY → OBSTACLE → HELP → COMBAT?/CLIMAX → RESOLUTION
- Mindestens ein OBSTACLE oder COMBAT mit Würfel-Moment
- Letzter Beat ist RESOLUTION
- IDs sind aufsteigende Integer ab 1
- COMBAT-Beats brauchen ALLE folgenden Felder (sonst Schema-Fehler):
    * opponentNpcId: slug-string (z.B. "<npc_slug_des_gegners>" — frei wählbar, wird in Pass 2 als NPC materialisiert)
    * requiredSuccesses: 2 oder 3 (Anzahl Erfolge zum Gewinn)
    * maxAttempts: 5 (typisch)
    * difficulty: NICHT emitten — der Pipeline-Code setzt das Feld nach diesem Pass deterministisch (Code-Difficulty-Resolver). Lass es im JSON weg.
- Falls Combat-Boss: requiredItems[] (Equipment-Gate) optional
- Titel + Summary auf Deutsch (locale-record mit nur "de"-Key)

BEAT-TIEFE (HARD CONSTRAINT — Validator verwirft sonst!)
Jeder Beat vom Typ DISCOVERY / OBSTACLE / HELP / CLIMAX MUSS einen completion-Trigger haben, der den Spieler zu MINDESTENS 2 SAMMEL-AKTIONEN zwingt. Ein einzelner "has-item: [eins]" oder "has-knowledge: [eins]" reicht NICHT — der Beat wäre mit 1 Klick erfüllt und das Adventure dauert nur 2 Minuten.

Erlaubte tiefe completion-Formen:
  - \`{ "kind": "all-of", "triggers": [...] }\` mit ≥2 Sub-Triggern
  - \`{ "kind": "has-item", "itemIds": [..., ...] }\` mit ≥2 itemIds
  - \`{ "kind": "has-knowledge", "factIds": [..., ...] }\` mit ≥2 factIds
  - \`{ "kind": "any-of", "triggers": [...] }\` NUR wenn JEDE Branch ≥2 State-Transitions hat
    (Validator nimmt MIN über Branches — der Spieler geht den kürzesten Pfad. Ein 1-Klick-Branch killt die Tiefe komplett.)

Verboten als completion eines Mid-Beats:
  - \`{ "kind": "has-item", "itemIds": ["eins"] }\` (zu flach)
  - \`{ "kind": "visited-location", "locationIds": ["eins"] }\` (zu flach — kein Spielinhalt)
  - \`{ "kind": "npc-status", ... }\` alleine (1 Klick)
  - \`{ "kind": "combat-won", ... }\` alleine außerhalb COMBAT-Beats (eh schon verboten)

VERBOTENES MUSTER (häufiger Bypass-Fehler):
  \`any-of: [ all-of [A, B], npc-status: X ]\` — die zweite Branch ist ein 1-Klick-Bypass.
  Wenn du alternative Lösungspfade willst, mache JEDE Branch tief, z.B.:
  \`any-of: [ all-of [has-item: a, has-knowledge: x], all-of [npc-status: y, has-item: b] ]\`

HOOK + RESOLUTION dürfen flach bleiben (Intro/Outro — keine Quest-Tiefe nötig).
COMBAT bleibt unverändert: completion: { kind: "combat-won", opponentNpcId: <selber wie im Beat> }.

COMPLETION-TRIGGER (PFLICHT pro Beat — strukturiertes Predikat)
Jeder Beat MUSS ein \`completion\`-Feld haben. Die Engine prüft dieses Predikat nach jedem Spieler-Zug und beendet den Beat, wenn es erfüllt ist (der \`completionCriteria\`-String wird nur dem LLM als Hint gegeben, hat aber keine Autorität mehr).

Verfügbare Trigger-Typen:
  - \`{ "kind": "has-item", "itemIds": ["item_x", "item_y"] }\` — Spieler hat ALLE Items im Inventar
  - \`{ "kind": "has-knowledge", "factIds": ["fact_x"] }\` — Spieler kennt ALLE Facts (Pass 3 spawnt diese Facts in Interactables)
  - \`{ "kind": "visited-location", "locationIds": ["loc_x"] }\` — Spieler hat alle Orte besucht
  - \`{ "kind": "npc-status", "npcId": "npc_x", "status": "friendly" | "neutral" | "hostile" | "defeated" | "gone" }\` — NPC hat den gewünschten Status
  - \`{ "kind": "combat-won", "opponentNpcId": "npc_x" }\` — HARDER CONSTRAINT: Dieser Trigger DARF AUSSCHLIESSLICH in einem Beat mit \`type: "COMBAT"\` stehen, der dieselbe opponentNpcId in seinem eigenen \`opponentNpcId\`-Feld trägt. Validator wirft sonst \`trigger-unreachable: no COMBAT beat\`. Verwende NIE \`combat-won\` als completion eines OBSTACLE / DISCOVERY / HELP / CLIMAX / RESOLUTION-Beats. Wenn ein nicht-COMBAT-Beat einen Kampf bedingt, nutze stattdessen has-item / has-knowledge / npc-status.
  - \`{ "kind": "all-of", "triggers": [...] }\` — UND-Verknüpfung mehrerer Trigger
  - \`{ "kind": "any-of", "triggers": [...] }\` — ODER-Verknüpfung (alternative Lösungspfade!)

Beispiele pro Beat-Typ — die IDs unten sind PLATZHALTER (\`<X>\`-style), du musst eigene thematisch passende slugs erfinden! Übernimm NIE die Platzhalter wörtlich:
  - HOOK → \`{ "kind": "visited-location", "locationIds": ["<dein_startort_slug>"] }\`
  - DISCOVERY → \`{ "kind": "has-knowledge", "factIds": ["<dein_fakt_slug>"] }\`
  - OBSTACLE mit alternativen Pfaden → \`{ "kind": "any-of", "triggers": [{ "kind": "has-item", "itemIds": ["<dein_item_slug>"] }, { "kind": "npc-status", "npcId": "<dein_npc_slug>", "status": "friendly" }] }\`
  - HELP → \`{ "kind": "npc-status", "npcId": "<dein_npc_slug>", "status": "friendly" }\`
  - COMBAT → \`{ "kind": "combat-won", "opponentNpcId": "<SELBER opponentNpcId wie im Beat>" }\`
  - CLIMAX → \`{ "kind": "all-of", "triggers": [{ "kind": "has-item", "itemIds": ["<slug_a>", "<slug_b>"] }, { "kind": "has-knowledge", "factIds": ["<fakt_slug>"] }] }\`
  - RESOLUTION → \`{ "kind": "has-knowledge", "factIds": ["<dein_fakt_slug>"] }\` oder \`{ "kind": "visited-location", "locationIds": ["<dein_zielort_slug>"] }\`

WICHTIG: Pass 3 (Build-Actions) wird die referenzierten factIds, itemIds und npcStatus-Übergänge in Interactables/Items/Dare-Branches materialisieren. Erfinde die IDs hier mit klaren, beschreibenden slugs ABGELEITET aus DEINEM Hook (Charakternamen, Orte, Plot-Elemente). NIE generische Slugs wie "npc_x" oder "fact_a" verwenden, und NIE die Beispiel-IDs aus diesem Prompt wörtlich übernehmen.

ID-MANIFEST (HARD CONSTRAINT — Pipeline verwirft sonst sofort)
Liefere zusätzlich zu beats[] ein \`manifest\`-Objekt. JEDE ID, die du in beats[].completion oder beats[].requiredItems verwendest, MUSS hier deklariert sein. Das ist das verbindliche Vokabular für die nachfolgenden Pässe — Pass 2 (World) und Pass 3 (Actions) sind verpflichtet, GENAU diese IDs zu materialisieren.

MANIFEST-CAST-SCOPE (HARD CONSTRAINT — gegen "abwesende-Protagonist"-Pollution)
\`manifest.npcs\` deklariert Charaktere, die der Spieler im Adventure ANTRIFFT (mit denen er TALK/LOOK/GIVE machen kann). Folgende Personen gehören NICHT ins manifest.npcs:
- **Abwesende Buch-Charaktere, die in der Quest-Summary nur als motivierende Drohkulisse / Erwartung / Erinnerung erwähnt werden.** Typische Phrasen, die Abwesenheit signalisieren: "bevor X entdeckt", "ohne dass X erfährt", "damit X nicht sieht", "X würde sich freuen, wenn", "X wartet im Hintergrund", "X wird wütend sein, wenn", "X soll von dem Schaden nichts wissen". Diese Charaktere sind nicht physisch im Adventure — sie sind Drohkulisse oder Motivation, KEIN NPC.
- **Der Spieler-Charakter selbst** (er erscheint als playerSelf in Pass 3, nicht als NPC).${
  isSidekickPlayed
    ? `
- **Bei Framing "${framing}":** Achte besonders darauf — der Spieler ist eine Nebenfigur, die Buch-Hauptfigur ist möglicherweise GERADE als abwesende Drohkulisse in der Summary genannt. Wenn ja: GEHÖRT NICHT INS MANIFEST. Der Spieler trifft sie im Adventure nicht — Sinn der ganzen Quest ist gerade, dass die Buch-Hauptfigur nichts mitkriegt.`
    : ''
}

Faustregel: Frage dich pro Charakter: "Trifft der Spieler diese Person physisch im Adventure (Dialog möglich)?" Wenn NEIN → kein manifest-NPC. Wenn JA → ins manifest. Wenn UNKLAR → tendiere zu NEIN — weniger NPCs ist besser als ein Phantom-NPC, den nachgelagerte Pässe nicht materialisieren können.

Struktur (PLATZHALTER — erfinde eigene IDs passend zur Quest!):
\`\`\`json
"manifest": {
  "npcs":      [{ "id": "<npc_slug_1>",  "roleHint": "..." }],
  "locations": [{ "id": "<loc_slug_1>",  "biomeHint": "..." }],
  "items":     [{ "id": "<item_slug_1>", "purposeHint": "..." }],
  "facts":     [{ "id": "<fact_slug_1>", "summaryHint": "..." }]
}
\`\`\`

Pflichtfelder pro Eintrag: \`id\` (slug aus DEINER Geschichte, nicht aus dem Beispiel) + 1-Satz Hint. Locations.biomeHint ist optional.

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Alle locale-records (winCondition, failCondition, beats[].title, beats[].summary) enthalten genau einen "de"-Key:
{
  "schemaVersion": 1,
  "winCondition": { "de": "..." },
  "failCondition": { "de": "..." },
  "startBeatId": 1,
  "beats": [
    {
      "id": 1,
      "type": "HOOK",
      "title": { "de": "..." },
      "summary": { "de": "..." },
      "completionCriteria": "Spieler hat von ... erfahren",
      "requiredItems": []
    },
    {
      "id": 4,
      "type": "COMBAT",
      "title": { "de": "Showdown" },
      "summary": { "de": "..." },
      "completionCriteria": "Gegner besiegt.",
      "completion": { "kind": "combat-won", "opponentNpcId": "<dein_gegner_slug>" },
      "opponentNpcId": "<dein_gegner_slug>",
      "requiredSuccesses": 2,
      "maxAttempts": 5,
      "combatMinigame": { "kind": "<spiel-typ aus combat-pool>" }
    }
  ],
  "worldOutlineHints": "Kurzer Hint für die Welt-Phase: welche Locations/NPCs werden gebraucht?",
  "manifest": {
    "npcs":      [{ "id": "...", "roleHint": "..." }],
    "locations": [{ "id": "...", "biomeHint": "..." }],
    "items":     [{ "id": "...", "purposeHint": "..." }],
    "facts":     [{ "id": "...", "summaryHint": "..." }]
  }
}`
    : `${loreBlock}Design the beat skeleton for a playable adventure. The BOOK WORLD above is a binding anchor — re-using existing characters and staying tonally true to the book are required.

HOOK
- Title: ${hookTitle}
- Central conflict: ${input.hook.centralConflict}
- Win condition (draft): ${input.hook.winConditionDraft}
- Genre: ${input.hook.adventureGenre}
- Themes: ${input.hook.themes.join(', ')}
- Target age: ${input.targetAgeGroup} years

PLAYER PERSPECTIVE (adventure framing — binding)
- Narrative framing: ${framing}${
  isSidekickPlayed
    ? ' — The player is NOT necessarily the book\'s main character. Design the beat skeleton around the player persona below, NOT around the book protagonist.'
    : ' — Default adventure with the book protagonist as the player.'
}
- Player persona: ${playerArchetype || '(not set)'}
- Inner arc: ${internalArc || '(not set)'}

QUEST SUMMARY
${hookSummary}

BOOK EXCERPTS (for world consistency)
${bookExcerptsBlock}

${ageGuidance}

${genreGuidance}

${combatGuidance}

DESIGN CONSTRAINTS
- Beat count: EXACTLY ${target} (no fewer, no more — the validator enforces this and will retry otherwise)
- TOTAL action budget: ~${actionBudget} player clicks across the whole adventure
- Actions per beat (soft hint):
    * HOOK + RESOLUTION each 3-5 actions (intro/outro, lean)
    * Mid-beats (DISCOVERY/OBSTACLE/HELP/CLIMAX): ~${actionsPerBeat}-${actionsPerBeat + 4} actions
    * COMBAT: 5-8 actions (the dice mechanic provides the playtime)
- Beat-type order is flexible, typical sequence:
  HOOK → DISCOVERY → OBSTACLE → HELP → COMBAT?/CLIMAX → RESOLUTION
- At least one OBSTACLE or COMBAT with a dice moment
- Final beat must be RESOLUTION
- IDs are ascending integers from 1
- COMBAT beats MUST include ALL of the following fields (schema-strict):
    * opponentNpcId: slug-string (e.g. "<your_opponent_slug>" — freely chosen, Pass 2 materialises the NPC)
    * requiredSuccesses: 2 or 3 (successes needed to win)
    * maxAttempts: 5 (typical)
    * difficulty: DO NOT emit — the pipeline code sets this field deterministically after this pass (code-side difficulty resolver). Leave it out of the JSON.
- Optional requiredItems[] for equipment-gated boss fights
- Titles + summaries in English (locale-record with only "en" key)

BEAT DEPTH (HARD CONSTRAINT — validator rejects otherwise!)
Every beat of type DISCOVERY / OBSTACLE / HELP / CLIMAX MUST carry a completion-trigger that forces the player into AT LEAST 2 GATHERING ACTIONS. A single "has-item: [one]" or "has-knowledge: [one]" is NOT enough — the beat would resolve in 1 click and the adventure would last 2 minutes.

Permitted deep completion shapes:
  - \`{ "kind": "all-of", "triggers": [...] }\` with ≥2 sub-triggers
  - \`{ "kind": "has-item", "itemIds": [..., ...] }\` with ≥2 itemIds
  - \`{ "kind": "has-knowledge", "factIds": [..., ...] }\` with ≥2 factIds
  - \`{ "kind": "any-of", "triggers": [...] }\` ONLY if EVERY branch has ≥2 state-transitions
    (Validator takes MIN across branches — the player walks the shortest path. One 1-click branch kills depth entirely.)

Forbidden as completion of a mid-beat:
  - \`{ "kind": "has-item", "itemIds": ["one"] }\` (too shallow)
  - \`{ "kind": "visited-location", "locationIds": ["one"] }\` (too shallow — no quest content)
  - \`{ "kind": "npc-status", ... }\` alone (1 click)
  - \`{ "kind": "combat-won", ... }\` alone outside COMBAT beats (already forbidden anyway)

FORBIDDEN PATTERN (common bypass mistake):
  \`any-of: [ all-of [A, B], npc-status: X ]\` — second branch is a 1-click bypass.
  For genuine alternative paths, make EVERY branch deep, e.g.:
  \`any-of: [ all-of [has-item: a, has-knowledge: x], all-of [npc-status: y, has-item: b] ]\`

HOOK + RESOLUTION may stay shallow (intro/outro — no quest depth needed).
COMBAT stays unchanged: completion: { kind: "combat-won", opponentNpcId: <same as the beat itself> }.

COMPLETION TRIGGER (REQUIRED PER BEAT — structured predicate)
Every beat MUST have a \`completion\` field. The engine checks this predicate after every player turn and ends the beat when satisfied (the \`completionCriteria\` string is shown to the LLM as a hint but has no authority).

Available trigger kinds:
  - \`{ "kind": "has-item", "itemIds": ["item_x"] }\` — player has ALL items in inventory
  - \`{ "kind": "has-knowledge", "factIds": ["fact_x"] }\` — player has learned ALL facts (Pass 3 spawns the facts inside interactables)
  - \`{ "kind": "visited-location", "locationIds": ["loc_x"] }\` — player has visited all listed locations
  - \`{ "kind": "npc-status", "npcId": "npc_x", "status": "friendly" | "neutral" | "hostile" | "defeated" | "gone" }\` — NPC has the requested status
  - \`{ "kind": "combat-won", "opponentNpcId": "npc_x" }\` — HARD CONSTRAINT: This trigger may ONLY appear in a beat whose own \`type\` is \`"COMBAT"\` AND whose own \`opponentNpcId\` matches. Otherwise the validator throws \`trigger-unreachable: no COMBAT beat\`. NEVER use \`combat-won\` as the completion of an OBSTACLE / DISCOVERY / HELP / CLIMAX / RESOLUTION beat. If a non-COMBAT beat needs to gate on a fight outcome, use has-item / has-knowledge / npc-status instead.
  - \`{ "kind": "all-of", "triggers": [...] }\` — AND
  - \`{ "kind": "any-of", "triggers": [...] }\` — OR (alternative solution paths!)

Examples per beat type — the IDs below are PLACEHOLDERS (\`<X>\`-style), you must invent your own thematically fitting slugs! NEVER copy the placeholders verbatim:
  - HOOK → \`{ "kind": "visited-location", "locationIds": ["<your_start_loc_slug>"] }\`
  - DISCOVERY → \`{ "kind": "has-knowledge", "factIds": ["<your_fact_slug>"] }\`
  - OBSTACLE with alternative paths → \`{ "kind": "any-of", "triggers": [{ "kind": "has-item", "itemIds": ["<your_item_slug>"] }, { "kind": "npc-status", "npcId": "<your_npc_slug>", "status": "friendly" }] }\`
  - HELP → \`{ "kind": "npc-status", "npcId": "<your_npc_slug>", "status": "friendly" }\`
  - COMBAT → \`{ "kind": "combat-won", "opponentNpcId": "<SAME opponentNpcId as the beat itself>" }\`
  - CLIMAX → \`{ "kind": "all-of", "triggers": [{ "kind": "has-item", "itemIds": ["<slug_a>", "<slug_b>"] }, { "kind": "has-knowledge", "factIds": ["<fact_slug>"] }] }\`
  - RESOLUTION → \`{ "kind": "has-knowledge", "factIds": ["<your_fact_slug>"] }\` or \`{ "kind": "visited-location", "locationIds": ["<your_goal_loc_slug>"] }\`

IMPORTANT: Pass 3 (Build-Actions) will materialise the referenced factIds, itemIds and npcStatus transitions. Invent IDs with clear, descriptive slugs DERIVED from YOUR hook (character names, places, plot elements). NEVER use generic slugs like "npc_x" or "fact_a", and NEVER copy the example IDs from this prompt verbatim.

ID MANIFEST (HARD CONSTRAINT — pipeline rejects otherwise)
In addition to beats[], you MUST emit a \`manifest\` object. EVERY id you use in beats[].completion or beats[].requiredItems MUST appear here. This is the canonical vocabulary the subsequent passes are bound to — Pass 2 (World) and Pass 3 (Actions) MUST materialise EXACTLY these IDs.

MANIFEST CAST SCOPE (HARD CONSTRAINT — against "absent-protagonist" pollution)
\`manifest.npcs\` declares characters the player ENCOUNTERS in the adventure (whom they can TALK/LOOK/GIVE with). The following people do NOT belong in manifest.npcs:
- **Absent book characters who are mentioned in the quest summary only as a motivating threat / expectation / memory.** Typical absence-signalling phrases: "before X discovers", "without X finding out", "so X doesn't see", "X would be happy if", "X waits in the background", "X will be angry when", "X must not learn about the damage". These characters are not physically in the adventure — they are a backdrop or motivator, NOT an NPC.
- **The player character themselves** (they appear as playerSelf in Pass 3, not as an NPC).${
  isSidekickPlayed
    ? `
- **For framing "${framing}":** Pay special attention — the player is a side character, and the book's main character may be mentioned in the summary as exactly such an absent threat. If so: DOES NOT BELONG IN THE MANIFEST. The player never meets them in the adventure — the entire point of the quest is that the book's main character must remain unaware.`
    : ''
}

Rule of thumb: ask per character "does the player physically meet this person in the adventure (dialogue possible)?" If NO → no manifest-NPC. If YES → include. If UNCLEAR → tend to NO — fewer NPCs is better than a phantom NPC that downstream passes can't materialise.

Structure (PLACEHOLDERS — invent your own IDs from the quest!):
\`\`\`json
"manifest": {
  "npcs":      [{ "id": "<npc_slug_1>",  "roleHint": "..." }],
  "locations": [{ "id": "<loc_slug_1>",  "biomeHint": "..." }],
  "items":     [{ "id": "<item_slug_1>", "purposeHint": "..." }],
  "facts":     [{ "id": "<fact_slug_1>", "summaryHint": "..." }]
}
\`\`\`

Required per entry: \`id\` (slug from YOUR story, not the example) + 1-sentence hint. Locations.biomeHint is optional.

RETURN STRICTLY THIS JSON (no markdown). All locale-records (winCondition, failCondition, beats[].title, beats[].summary) carry exactly one "en" key. Example COMBAT beat shape:
{
  "id": 4,
  "type": "COMBAT",
  "title": { "en": "Showdown" },
  "summary": { "en": "..." },
  "completionCriteria": "Opponent defeated.",
  "completion": { "kind": "combat-won", "opponentNpcId": "<your_opponent_slug>" },
  "opponentNpcId": "<your_opponent_slug>",
  "requiredSuccesses": 2,
  "maxAttempts": 5,
  "combatMinigame": { "kind": "<game-type from combat pool>" }
}

Full envelope:
{
  "schemaVersion": 1,
  "winCondition": { "en": "..." },
  "failCondition": { "en": "..." },
  "startBeatId": 1,
  "beats": [...],
  "worldOutlineHints": "Hint for the world phase: which locations/NPCs are needed?",
  "manifest": {
    "npcs":      [{ "id": "...", "roleHint": "..." }],
    "locations": [{ "id": "...", "biomeHint": "..." }],
    "items":     [{ "id": "...", "purposeHint": "..." }],
    "facts":     [{ "id": "...", "summaryHint": "..." }]
  }
}`;
}
