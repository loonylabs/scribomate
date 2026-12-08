/**
 * Build Adventure Self — BUILD pass 3c
 *
 * Last of three smaller passes that replace the legacy `build-actions`
 * monolith. Designs ONLY the `playerSelf` block:
 *   - canonical look text (player's internal self-perception)
 *   - talkSeeds (1-3 inner-voice / memory entries)
 *   - dares (0-2 self-challenges)
 *   - useCombinations (item-IDs or "knowledge:<factId>" keys)
 *
 * Consumes the realised items[] from pass 3a and manifest.facts from beats —
 * useCombinations-keys can therefore be validated against real IDs (a
 * dropSelfUseCombosWithUnknownKeys helper runs after this pass).
 */
import {
  EntityCreatorBaseUseCase,
  BaseEntityCreatorRequest,
  type Locale,
} from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import type { UseCase } from '@/shared/config/usecase.config';
import {
  buildSelfOutputSchema,
  type BuildSelfOutput,
  type BuildBeatsOutput,
  type BuildItemsOutput,
  type BuildWorldOutput,
  type BuildInteractablesOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import { getBuildSelfAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getBuildSelfAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getBuildSelfGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getBuildSelfGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';
import { buildClassCExamplesDe } from '@/lib/ai/prompts/de/adventure/minigames-guidance';
import { buildClassCExamplesEn } from '@/lib/ai/prompts/en/adventure/minigames-guidance';
import { getAvailablePoolForAdventure } from '@/lib/services/adventure/minigames/poolForAdventure';
import type { MiniGameMetadata } from '@/lib/services/adventure/minigames/pool';
import {
  resolveDifficulty,
  formatMiniGameCountHints,
} from '@/lib/services/adventure/difficultyResolver';
import { BookType, isValidBookType } from '@/shared/config/book-types.config';

export interface BuildSelfRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    beatsResult: BuildBeatsOutput;
    /** Items produced by build-items pass — referenced as useCombinations keys. */
    items: BuildItemsOutput['items'];
    /**
     * World result from pass 2b — required so the LLM can reference NPCs (and
     * occasionally locations) by valid IDs in talkSeeds + dare narrations.
     * Before this was added, the marker hard-constraint listed NPCs as a
     * valid mention source but the prompt never exposed the NPC list, leaving
     * the LLM to either invent slugs (server-stripped) or skip marker usage.
     */
    worldResult: BuildWorldOutput;
    /**
     * Interactables result from pass 3b — required for the same reason as
     * worldResult: the marker hard-constraint allows referencing interactables
     * by ID, but without the list the LLM has nothing to anchor against.
     */
    interactablesResult: BuildInteractablesOutput;
    targetAgeGroup: AdventureEligibleAgeGroup;
    /**
     * Canonical BookType — drives the code-side difficulty curve per slot.
     * Optional for test-fixture ergonomics; the prompt builder falls back to
     * ChildrensBook when missing/invalid (safest curve default).
     */
    bookType?: BookType;
    /** Pre-formatted book-lore context. Drives voice + theme alignment. */
    bookLoreText?: string;
    /**
     * Protagonist display name resolved from `cnt_book_entities` (canonical
     * source of "Du spielst als"-name). Empty string when no protagonist
     * entity exists — the LLM falls back to the hook's framing.
     */
    protagonistName?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildSelfResult extends BaseAIResult {
  parsed: BuildSelfOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildSelfUseCase extends EntityCreatorBaseUseCase<
  BuildSelfRequest,
  BuildSelfResult
> {
  readonly useCase: UseCase = 'adventure-build-self';

  protected getEntityName(): string {
    return 'adventure-build-self';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du gestaltest die innere Stimme des Spielers (playerSelf): canned look-Text, talkSeeds (innere Stimme / Erinnerungen), Mutproben mit sich selbst, useCombinations für Item- und Wissens-Anwendung auf sich selbst. Voice angemessen zu Age- und Genre-Guidance. WICHTIG: Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Gib JSON gemäß Schema zurück.'
      : 'You design the player\'s inner voice (playerSelf): canned look text, talkSeeds (inner voice / memories), self-challenges, and useCombinations for applying items or knowledge to oneself. Voice should match Age- and Genre-Guidance. IMPORTANT: when Age- and Genre-Guidance conflict, Age takes priority. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildSelfRequest['prompt']): string {
    return buildSelfPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildSelfResult {
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildSelf] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    const result = buildSelfOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildSelf] Schema validation failed', {
        context: this.constructor.name,
        metadata: { errors: result.error.issues.slice(0, 5), content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    return {
      parsed: result.data,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const buildSelfUseCase = new BuildSelfUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildSelfPrompt(
  input: BuildSelfRequest['prompt'],
  locale: Locale,
): string {
  const ageGuidance =
    locale === 'de'
      ? getBuildSelfAgeGuidanceDe(input.targetAgeGroup)
      : getBuildSelfAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getBuildSelfGenreGuidanceDe(input.hook.adventureGenre)
      : getBuildSelfGenreGuidanceEn(input.hook.adventureGenre);

  // Mini-Games — playerSelf.dares can be 'minigame' or 'dice' (same as
  // Interactable.dare). Filtered pool by adventure-genre + age. Class-C
  // games (deduction / insult-duel / voodoo-recipe) are allowed on playerSelf
  // dares (single-shot, no per-attempt repetition like COMBAT has).
  const miniGamePool = getAvailablePoolForAdventure(
    input.hook.adventureGenre,
    input.targetAgeGroup,
  );
  const poolDescription = describeMiniGamePool(miniGamePool, locale);

  // PlayerSelf supports 0-2 dares. The slot-plan tells the LLM the per-position
  // difficulty tier + per-kind content sizes for whichever dare it emits.
  // `applySelfDifficulty` writes the same value post-parse based on
  // dares.length, so prompt-plan and code stay in sync.
  const SELF_DARE_MAX = 2;
  const slotBookType: BookType =
    input.bookType && isValidBookType(input.bookType)
      ? input.bookType
      : BookType.ChildrensBook;
  const selfPoolKinds = miniGamePool.map((g) => g.kind);
  const selfSlotLines: string[] = [];
  const selfSlotLinesEn: string[] = [];
  for (let i = 0; i < SELF_DARE_MAX; i++) {
    const tier = resolveDifficulty({
      ageGroup: input.targetAgeGroup,
      bookType: slotBookType,
      position: i,
      total: SELF_DARE_MAX,
    });
    const countHints = formatMiniGameCountHints(selfPoolKinds, tier);
    const countDe = countHints ? ` · Content-Größen: ${countHints}` : '';
    const countEn = countHints ? ` · Content sizes: ${countHints}` : '';
    selfSlotLines.push(`  Slot ${i + 1} (optional): tier=${tier}${countDe}`);
    selfSlotLinesEn.push(`  Slot ${i + 1} (optional): tier=${tier}${countEn}`);
  }
  const selfSlotPlanDe =
    `SELF-DARE-SLOT-PLAN (BINDEND, nur relevant wenn du dares emittierst — pro DARE in der Reihenfolge deiner Emission):\n` +
    selfSlotLines.join('\n') +
    `\nEmittiere KEIN \`difficulty\`-Feld in deinen dares — der Pipeline-Code setzt es deterministisch. Halte dich an die Content-Größen für deinen Slot.`;
  const selfSlotPlanEn =
    `SELF DARE SLOT PLAN (BINDING, only relevant if you emit dares — per dare in the order you emit them):\n` +
    selfSlotLinesEn.join('\n') +
    `\nDO NOT emit a \`difficulty\` field on your dares — the pipeline code sets it deterministically. Match the content sizes above for your slot.`;

  const beatsSummary = input.beatsResult.beats
    .map((b) => `${b.id}. ${b.type} — ${b.completionCriteria}`)
    .join('\n');

  // Items: surface display name so canned narrations can use natural wording
  // (e.g. "Mamas Brief" instead of `item_mamas_brief`).
  const itemsSummary = input.items
    .map((it) => {
      const name = it.name?.[locale] ?? it.name?.de ?? '';
      const nameTag = name ? ` "${name}"` : '';
      const beatTag = it.requiredForBeat ? `, beat=${it.requiredForBeat}` : '';
      return `- ${it.id}${nameTag} (purpose=${it.purpose}${beatTag})`;
    })
    .join('\n');

  // NPCs: surface the full cast (id + name + status + dialogueHints) so the
  // marker hard-constraint below has actual valid IDs to anchor against.
  // Without this list the LLM either invents slugs (server-stripped at
  // skeletonPostProcessor) or skips marker usage entirely.
  const npcsSummary = input.worldResult.npcs.length
    ? input.worldResult.npcs
        .map((n) => {
          const name = n.name[locale] ?? n.name.de;
          const hint = n.dialogueHints?.[locale] ?? n.dialogueHints?.de;
          const voice = hint ? ` — voice: ${hint}` : '';
          return `- ${n.id}: "${name}" (${n.initialStatus})${voice}`;
        })
        .join('\n')
    : locale === 'de'
      ? '(keine NPCs)'
      : '(no NPCs)';

  // Interactables: marker hard-constraint allows referencing them by ID, so
  // the LLM needs the full slug list to mark them ("[[ix_alte_truhe|alte Truhe]]").
  const interactablesSummary = input.interactablesResult.interactables.length
    ? input.interactablesResult.interactables
        .map((ix) => {
          const name = ix.name[locale] ?? ix.name.de;
          return `- ${ix.id}: "${name}"`;
        })
        .join('\n')
    : locale === 'de'
      ? '(keine Interactables)'
      : '(no interactables)';

  // Facts: surface summaryHint so talkSeeds[].revealsKnowledge.summary can be
  // semantically coherent instead of LLM-invented from the bare slug.
  const factsManifest = input.beatsResult.manifest.facts;
  const factsSummary = factsManifest.length
    ? factsManifest
        .map((f) => `- ${f.id}${f.summaryHint ? ` — ${f.summaryHint}` : ''}`)
        .join('\n')
    : locale === 'de'
      ? '(keine Pflicht-Facts)'
      : '(no required facts)';

  const archetypeDe =
    input.hook.playerArchetype?.de
    ?? input.hook.playerArchetype?.en
    ?? '(nicht gesetzt)';
  const archetypeEn =
    input.hook.playerArchetype?.en
    ?? input.hook.playerArchetype?.de
    ?? '(not set)';
  const internalArc = input.hook.internalArcHint ?? (locale === 'de' ? '(nicht gesetzt)' : '(not set)');
  const protagonist =
    input.protagonistName && input.protagonistName.length > 0
      ? input.protagonistName
      : locale === 'de'
        ? '(unbekannt — wähle einen passenden Namen aus dem Buch)'
        : '(unknown — pick a fitting name from the book)';

  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';

  return locale === 'de'
    ? `${loreBlock}Entwirf den PLAYER-SELF-BLOCK für dieses Adventure. Der Spieler-Charakter wird als interner "Hotspot" modelliert, der auf LOOK / TALK / DARE / USE reagiert.

HOOK-FRAMING (Hook-Output — verbindlich)
- playerArchetype: ${archetypeDe}
- internalArcHint: ${internalArc}
- protagonistName: ${protagonist}

BEATS (Übersicht für triggerCondition.currentBeatId)
${beatsSummary}

NPCS (gültige Marker-IDs für talkSeeds, dares, useCombinations — siehe HOTSPOT-MARKER unten)
${npcsSummary}

INTERACTABLES (gültige Marker-IDs für talkSeeds + Erinnerungen)
${interactablesSummary}

ITEMS (verfügbar für useCombinations-Keys — von Pass 3a)
${itemsSummary || '(keine Items definiert)'}

PFLICHT-FACTS (verfügbar für "knowledge:<factId>"-Keys + talkSeeds[].revealsKnowledge.id)
${factsSummary}

${ageGuidance}

${genreGuidance}

PLAYER-SELF-REGELN (HARD CONSTRAINT)
- name: MUSS der Real-Name des Helden sein (siehe protagonistName oben). KEINE Beschreibung, KEIN Archetyp — der konkrete Name.
- look.text: 1-2 Sätze, was der Spieler an sich selbst wahrnimmt
  (z.B. "Du atmest tief durch, deine Hände zittern leicht — aber dein Blick ist klar.").
  Alternativ "llmFallback": true wenn keine canned-Variante passt — aber CANNED ist bevorzugt.
- talkSeeds: 1-3 Einträge — innere Stimme / Erinnerung / Mama-Ratschlag.
  Jedes Seed:
    - id: Slug für den Seed (z.B. "seed_mamas_worte")
    - response: { "de": "..." } — der Selbstgesprächs-Text
    - triggerCondition (optional): { currentBeatId?: N, requiredKnowledge?: [...] }
    - revealsKnowledge (optional): { id: "<fact_slug>", summary: { "de": "..." } }
      NUR setzen wenn das Selbstgespräch plot-relevant ist. Feld heißt "id", NICHT "factId".
- dares: 0-2 Einträge — Mutproben mit sich selbst. Jeder dare ist eine
  diskriminierte Union — du wählst pro dare GENAU EINE Variante:

  Variante (A) — kind:"minigame" (das normale, wenn passend):
    {
      "id": "dare_<slug>",
      "kind": "minigame",
      "minigame": { "kind": "<typ aus pool>" },
      "triggerCondition": null oder { currentBeatId?: N, requiredKnowledge?: [...] },
      "onSuccess": { ... }, "onPartial": { ... }, "onFail": { ... }
    }

  Variante (B) — kind:"dice" (klassischer W6-Würfel):
    {
      "id": "dare_<slug>",
      "kind": "dice",
      "triggerCondition": null oder { currentBeatId?: N, requiredKnowledge?: [...] },
      "onSuccess": { ... }, "onPartial": { ... }, "onFail": { ... },
      "recoveryOnFail": { "activatesInteractableIds": [] }
    }
    WICHTIG: \`recoveryOnFail\` ist PFLICHT-Feld (Schema-Constraint, Zod-validiert). Bei playerSelf-Dares ist die Recovery-Mechanik (Aktivieren von Interactables im selben Beat) nicht aktiv — aber das Feld MUSS trotzdem mit leerem \`activatesInteractableIds: []\` Array gesetzt werden, weil Zod sonst die ganze Antwort verwirft.

  Verfügbarer Mini-Game-Pool (vorgefiltert nach Genre + Alter):
${poolDescription}

${selfSlotPlanDe}

  Class-A/B-Skill-Spiele brauchen nur das \`kind\`-Feld; Class-C-Spiele
  brauchen PFLICHT-Zusatzfelder INNERHALB des minigame-Objects (siehe Pool oben
  + Inline-Schema unten).

${buildClassCExamplesDe(miniGamePool)}

  onSuccess sollte häufig ein knowledgeGained mit einem Mut-Fact emittieren.
- useCombinations: 0-3 Einträge. Keys können sein:
    (a) eine Item-ID aus der ITEMS-Liste oben (z.B. "<heilkraut_slug>" → Heilung)
    (b) "knowledge:<factId>" mit factId aus PFLICHT-FACTS oben
      (z.B. "knowledge:<mamas_advice_slug>" → Erinnerung als Werkzeug)
  Andere Keys werden vom Pipeline-Code automatisch entfernt — Erfindungen lohnen sich nicht.
  Outcome: { narration: { "de": "..." }, events: [...] } wie üblich.

PFLICHT: Du MUSST einen playerSelf-Block liefern. Wenn der Hook keinen klaren inneren Bogen nahelegt,
gib trotzdem mindestens canned look + 1 talkSeed (z.B. ein Selbstgespräch passend zu Tonalität/Themen).
Mindestens EINER von talkSeeds, dares oder useCombinations MUSS befüllt sein — sonst ist der Block
leer und für den Spieler nutzlos.

HOTSPOT-MARKER (in look.text, talkSeeds[].response, dares[].narration, useCombinations[].narration) — HARD CONSTRAINT
- Wenn du eine **gelistete** Entity (NPC / Item / Interactable aus den CONTEXT-Blöcken oben) namentlich erwähnst: \`[[<id>|<angezeigter Text>]]\`.
- Items dürfen referenziert werden (ITEMS-Liste oben), NPCs ebenfalls (sind dem Spieler bekannt).
- KEIN Marker auf \`__player_self__\` — du BIST der Player-Self, Selbst-Refs sind unsinnig.
- Location-IDs sind als Marker VERBOTEN.
- **CAST-SCOPE (klärt "gelistete"):** Die Marker-Pflicht gilt NUR für Entities aus den NPCS / INTERACTABLES / ITEMS Blöcken oben. Charaktere, die im HOOK-FRAMING / internalArcHint / Genre-Guidance erwähnt werden, aber NICHT in diesen Listen erscheinen (z.B. eine abwesende Mutter, Großtante oder andere Bezugsperson), sind **nicht markerfähig** — formuliere sie naked ("wie Mama immer sagte"). Verboten ist ein Marker mit semantisch falscher ID-DisplayText-Map: \`[[item_mamas_brief|Mama]]\` mappt das Item "Brief" auf den NPC-Namen "Mama" — das ist KEIN korrekter Marker, das ist ein semantischer Mismatch. Die Marker-ID muss zum DisplayText passen.
- JEDE Erwähnung einer **gelisteten** Entity markieren — auch wenn sie bereits in einem anderen Block dieses playerSelf-Outputs markiert wurde, auch wenn es nur kurz heißt "den Brief" / "das Buch" / "der Schlüssel". Wiederholungen + Kurzformen brauchen ihren eigenen Marker.
- Indirekte Erwähnungen ("der Brief", "das Geschenk", "die Kleine", "das Ding", "der Schatz") MÜSSEN ebenso markiert werden, sobald das Substantiv eine in ITEMS oder NPCs gelistete Entity bezeichnet.
- **dare.onFail / onPartial gelten genauso:** Verlierer- und Halb-Erfolg-Branches werden vom Spieler genauso gelesen wie Sieger-Branches — gleiche Marker-Pflicht. Wenn das Item z.B. "Schwarze Krähenfeder" heißt und du in dare.onFail "die Feder" schreibst, MUSS das als \`[[item_kraehenfeder|Feder]]\` markiert sein. NICHT naked lassen, nur weil der Branch ein Loser-Branch ist.
- WICHTIG für useCombinations-Outcomes: Der useCombinations-Key (Item-ID oder \`knowledge:*\`) ERSETZT KEINEN Marker. Auch wenn der Key bereits \`item_mamas_brief\` heißt, MUSS der Text "Du liest [[item_mamas_brief|Mamas Brief]]" lauten — nicht "Du liest den Brief". Der Key macht den Outcome anwendbar, der Marker macht den Text klickbar; das sind zwei verschiedene Dinge.
- Beispiele (Item \`item_mamas_brief\` mit Anzeigename "Mamas alter Brief"):
  ✓ RICHTIG: "Du hältst [[item_mamas_brief|Mamas Brief]] fest. [[item_mamas_brief|Der Brief]] wärmt dich."
  ✗ FALSCH:  "Du hältst [[item_mamas_brief|Mamas Brief]] fest. Der Brief wärmt dich."  (zweite Erwähnung naked)
  ✗ FALSCH:  "Du liest den Brief von Mama noch einmal."  (Mention ohne Marker, auch wenn useCombinations-Key \`item_mamas_brief\` lautet)
  ✗ FALSCH:  "[[item_mamas_brief|Mama]] hat den Brief geschrieben."  (Marker-ID = Item, DisplayText = NPC-Name → semantischer Mismatch; "Mama" ist abwesend und nicht markerfähig — schreibe naked: "Mama hat [[item_mamas_brief|den Brief]] geschrieben.")
- SELBST-PRÜFUNG vor Antwort: Geh jede deiner Narrations (look.text + alle talkSeeds[].response + alle dares-Branches + alle useCombinations-Outcomes) Wort für Wort durch. Für JEDES Substantiv, das ein in ITEMS / NPCs gelistetes Entity bezeichnet — auch indirekt, auch wiederholt — prüfe ob ein \`[[id|wortform]]\`-Marker drum steht. Diese Prüfung ist die letzte nicht-optionale Stufe.

OUTCOME-EVENT-VOKABULAR (für talkSeeds[].revealsKnowledge ist es synthetisch knowledgeGained; für dares + useCombinations.events sind direkte Events erlaubt):
- { "type": "knowledgeGained", "factId": "...", "summary": { "de": "..." } }
- { "type": "inventoryAdd"/"inventoryRemove", "itemId": "..." }
- { "type": "npcStatusChange", "npcId": "...", "status": "..." }
- { "type": "moodChange", "mood": "peaceful|tense|mysterious|dangerous" }
- { "type": "sfx", "key": "dice|success|failure|combat_hit|item_pickup|door_open|footsteps|magic" }

SUMMARY-FORMULIERUNG (HARD CONSTRAINT für jedes \`knowledgeGained.summary\` UND \`revealsKnowledge.summary\`):
- IMMER in 2.-Person-Du formulieren ("du", "dir", "dein"). Der Spieler IST die Hauptfigur — der Summary wird im Hint-System dem Spieler direkt angezeigt.
- Der Name des Protagonisten (siehe protagonistName oben) DARF NICHT im Summary vorkommen. Auch keine 3.-Person-Pronomen ("sie", "er", "ihm", "ihr") für den Spieler selbst.
- Kurzform, ein Satz, max ~15 Wörter. Konkrete Erkenntnis, kein abstraktes Schlagwort.
- KEIN Hotspot-Marker im summary (Marker gehören nur in narration-Texte, nicht in Event-Felder).
- ✓ RICHTIG: "Tiefes Atmen hilft dir, deine Angst und Wut zu kontrollieren."
- ✗ FALSCH: "Tiefes Atmen hilft Emily, ihre Angst und Wut zu kontrollieren." (3. Person + Name)
- ✗ FALSCH: "Selbstbeherrschung." (kein Satz)

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Die IDs unten sind PLATZHALTER — übernimm sie NIEMALS wörtlich. MUSS einen "playerSelf"-Top-Level-Key haben. Alle locale-records enthalten genau einen "de"-Key:
{
  "playerSelf": {
    "name": { "de": "..." },
    "bookEntityId": null,
    "archetype": { "de": "..." },
    "look": { "text": { "de": "..." } },
    "talkSeeds": [
      {
        "id": "seed_<slug>",
        "response": { "de": "..." },
        "triggerCondition": null,
        "revealsKnowledge": null
      }
    ],
    "dares": [
      {
        "id": "dare_<slug>",
        "kind": "minigame",
        "minigame": { "kind": "<spiel-typ aus pool>" },
        "triggerCondition": null,
        "onSuccess": { "narration": { "de": "Du erinnerst dich an [[item_xyz|Item-Name]] und schöpfst neuen Mut." }, "events": [{"type":"knowledgeGained","factId":"<mut_slug>","summary":{"de":"..."}}] },
        "onPartial": { "narration": { "de": "Die Wärme von [[item_xyz|Item-Name]] beruhigt dich nur halb." }, "events": [] },
        "onFail": { "narration": { "de": "Du starrst auf [[item_xyz|Item-Name]] — die Klarheit will nicht kommen." }, "events": [] }
      }
    ],
    "useCombinations": {}
  }
}`
    : `${loreBlock}Design the PLAYER-SELF block for this adventure. The player character is modelled as an internal "hotspot" that responds to LOOK / TALK / DARE / USE.

HOOK FRAMING (from hook output — binding)
- playerArchetype: ${archetypeEn}
- internalArcHint: ${internalArc}
- protagonistName: ${protagonist}

BEATS (overview for triggerCondition.currentBeatId)
${beatsSummary}

NPCS (valid marker IDs for talkSeeds, dares, useCombinations — see MENTION MARKERS below)
${npcsSummary}

INTERACTABLES (valid marker IDs for talkSeeds + memories)
${interactablesSummary}

ITEMS (available for useCombinations keys — from pass 3a)
${itemsSummary || '(no items defined)'}

REQUIRED FACTS (available for "knowledge:<factId>" keys + talkSeeds[].revealsKnowledge.id)
${factsSummary}

${ageGuidance}

${genreGuidance}

PLAYER-SELF RULES (HARD CONSTRAINT)
- name: MUST be the protagonist's real name (see protagonistName above). NO description, NO archetype — the concrete name.
- look.text: 1-2 sentences of what the player notices about themselves
  (e.g. "You take a deep breath, your hands tremble slightly — but your gaze is clear.").
  Alternatively "llmFallback": true if no canned variant fits — but CANNED is preferred.
- talkSeeds: 1-3 entries — inner voice / memory / role-model line.
  Each seed:
    - id: slug for the seed (e.g. "seed_moms_words")
    - response: { "en": "..." } — the inner monologue text
    - triggerCondition (optional): { currentBeatId?: N, requiredKnowledge?: [...] }
    - revealsKnowledge (optional): { id: "<fact_slug>", summary: { "en": "..." } }
      ONLY set when the inner monologue is plot-relevant. Field is "id", NOT "factId".
- dares: 0-2 entries — self-challenges. Each dare is a discriminated union;
  pick EXACTLY ONE variant per dare:

  Variant (A) — kind:"minigame" (the default when a skill-game fits):
    {
      "id": "dare_<slug>",
      "kind": "minigame",
      "minigame": { "kind": "<type from pool>" },
      "triggerCondition": null or { currentBeatId?: N, requiredKnowledge?: [...] },
      "onSuccess": { ... }, "onPartial": { ... }, "onFail": { ... }
    }

  Variant (B) — kind:"dice" (classic W6 roll):
    {
      "id": "dare_<slug>",
      "kind": "dice",
      "triggerCondition": null or { currentBeatId?: N, requiredKnowledge?: [...] },
      "onSuccess": { ... }, "onPartial": { ... }, "onFail": { ... },
      "recoveryOnFail": { "activatesInteractableIds": [] }
    }
    IMPORTANT: \`recoveryOnFail\` is a REQUIRED field (schema constraint, Zod-validated). On playerSelf dares the recovery mechanic (activating interactables in the same beat) is inactive — but the field MUST still be present with an empty \`activatesInteractableIds: []\` array, otherwise Zod rejects the whole response.

  Available mini-game pool (pre-filtered by genre + age):
${poolDescription}

${selfSlotPlanEn}

  Class-A/B skill games only need the \`kind\` field; Class-C games require
  MANDATORY extra fields INSIDE the minigame object (see pool above + inline
  schema below).

${buildClassCExamplesEn(miniGamePool)}

  onSuccess often emits a knowledgeGained with a courage fact.
- useCombinations: 0-3 entries. Keys may be:
    (a) an item-id from the ITEMS list above (e.g. "<healing_herb_slug>" → heal)
    (b) "knowledge:<factId>" with factId from REQUIRED FACTS above
      (e.g. "knowledge:<moms_advice_slug>" → memory as tool)
  Other keys get removed by pipeline code — invention isn't worth it.
  Outcome: { narration: { "en": "..." }, events: [...] } as usual.

REQUIRED: You MUST deliver a playerSelf block. If the hook doesn't suggest a clear inner arc,
still produce canned look + 1 talkSeed (e.g. an inner monologue matching tone/themes).
At least ONE of talkSeeds, dares, or useCombinations MUST be populated — otherwise the block
is useless to the player.

MENTION MARKERS (in look.text, talkSeeds[].response, dares[].narration, useCombinations[].narration) — HARD CONSTRAINT
- When you mention a **listed** entity (NPC / item / interactable from the CONTEXT blocks above) by name: \`[[<id>|<displayed text>]]\`.
- Items may be referenced (ITEMS list above), NPCs also (known to the player).
- NO marker on \`__player_self__\` — YOU are the player-self, self-refs are pointless.
- Location IDs are FORBIDDEN as markers.
- **CAST SCOPE (clarifies "listed"):** The marker obligation applies ONLY to entities from the NPCS / INTERACTABLES / ITEMS blocks above. Characters mentioned in HOOK FRAMING / internalArcHint / Genre guidance but NOT in those lists (e.g. an absent mother, grand-aunt, or other reference person) are **not markerable** — leave them naked ("as Mum always used to say"). Forbidden is a marker with a semantically mismatched id-displayText map: \`[[item_mamas_brief|Mum]]\` maps the "letter" item to the NPC name "Mum" — that is NOT a correct marker, that is a semantic mismatch. The marker id must match the display text.
- EVERY mention of a **listed** entity must be marked — even if it was already marked elsewhere in this playerSelf output, even when it's just a short form ("the letter" / "the book" / "the key"). Repeats and short forms need their own marker.
- Indirect references ("the letter", "the gift", "the little one", "the thing", "the treasure") MUST be marked too whenever the noun refers to an entity listed in ITEMS or NPCs.
- **dare.onFail / onPartial apply too:** loser and half-success branches are read by the player exactly like success branches — same marker obligation. If your item is "Black Crow Feather" and you write "the feather" in dare.onFail, it MUST be marked as \`[[item_crow_feather|feather]]\`. Do NOT leave it naked just because the branch is a loser branch.
- IMPORTANT for useCombinations outcomes: the useCombinations key (item ID or \`knowledge:*\`) does NOT replace a marker. Even when the key is \`item_mamas_brief\`, the text must read "You read [[item_mamas_brief|Mum's letter]]" — not "You read the letter". The key makes the outcome applicable; the marker makes the text clickable. Two different things.
- Examples (item \`item_mamas_brief\` with display name "Mum's old letter"):
  ✓ RIGHT: "You clutch [[item_mamas_brief|Mum's letter]]. [[item_mamas_brief|The letter]] warms you."
  ✗ WRONG: "You clutch [[item_mamas_brief|Mum's letter]]. The letter warms you."  (second mention naked)
  ✗ WRONG: "You read Mum's letter again."  (mention without marker, even if the useCombinations key is \`item_mamas_brief\`)
  ✗ WRONG: "[[item_mamas_brief|Mum]] wrote the letter."  (marker id = item, display text = NPC name → semantic mismatch; "Mum" is absent and not markerable — write naked: "Mum wrote [[item_mamas_brief|the letter]].")
- SELF-CHECK before answering: walk through each of your narrations (look.text + every talkSeeds[].response + every dares branch + every useCombinations outcome) word by word. For EVERY noun that refers to an entity listed in ITEMS / NPCs — including indirect and repeated forms — verify a \`[[id|wording]]\` marker is wrapped around it. This check is the final non-optional step.

OUTCOME EVENT VOCABULARY (talkSeeds[].revealsKnowledge is synthetic knowledgeGained; dares + useCombinations.events allow direct events):
- { "type": "knowledgeGained", "factId": "...", "summary": { "en": "..." } }
- { "type": "inventoryAdd"/"inventoryRemove", "itemId": "..." }
- { "type": "npcStatusChange", "npcId": "...", "status": "..." }
- { "type": "moodChange", "mood": "peaceful|tense|mysterious|dangerous" }
- { "type": "sfx", "key": "dice|success|failure|combat_hit|item_pickup|door_open|footsteps|magic" }

SUMMARY WORDING (HARD CONSTRAINT for every \`knowledgeGained.summary\` AND \`revealsKnowledge.summary\`):
- ALWAYS write in 2nd-person ("you", "your", "yours"). The player IS the protagonist — the summary is shown to the player directly in the hint system.
- The protagonist's name (see protagonistName above) MUST NOT appear in the summary. No 3rd-person pronouns ("she", "he", "her", "him") referring to the player either.
- One short sentence, max ~15 words. A concrete insight, not an abstract label.
- NO hotspot markers inside the summary (markers belong in narration texts only, not in event fields).
- ✓ CORRECT: "Deep breathing helps you control your fear and anger."
- ✗ WRONG: "Deep breathing helps Emily control her fear and anger." (3rd person + name)
- ✗ WRONG: "Self-control." (not a sentence)

RETURN STRICTLY THIS JSON (no markdown). IDs below are PLACEHOLDERS — never copy verbatim. MUST have a "playerSelf" top-level key. All locale-records carry exactly one "en" key:
{
  "playerSelf": {
    "name": { "en": "..." },
    "bookEntityId": null,
    "archetype": { "en": "..." },
    "look": { "text": { "en": "..." } },
    "talkSeeds": [
      {
        "id": "seed_<slug>",
        "response": { "en": "..." },
        "triggerCondition": null,
        "revealsKnowledge": null
      }
    ],
    "dares": [
      {
        "id": "dare_<slug>",
        "kind": "minigame",
        "minigame": { "kind": "<type from pool>" },
        "triggerCondition": null,
        "onSuccess": { "narration": { "en": "You remember [[item_xyz|item-name]] and find new courage." }, "events": [{"type":"knowledgeGained","factId":"<courage_slug>","summary":{"en":"..."}}] },
        "onPartial": { "narration": { "en": "The warmth of [[item_xyz|item-name]] settles you only halfway." }, "events": [] },
        "onFail": { "narration": { "en": "You stare at [[item_xyz|item-name]] — the clarity won't come." }, "events": [] }
      }
    ],
    "useCombinations": {}
  }
}`;
}

// =============================================================================
// Mini-Game pool description — shared between DE/EN prompt sections.
// =============================================================================

function describeMiniGamePool(pool: readonly MiniGameMetadata[], locale: Locale): string {
  if (pool.length === 0) {
    return locale === 'de'
      ? '(kein Mini-Game-Pool — Self-Dares können nur kind:"dice" sein)'
      : '(no mini-game pool available — self-dares must use kind:"dice")';
  }
  return pool
    .map((g) => {
      const c = g.contentClass === 'C' ? ' [Class C — needs extra content]' : '';
      return `- "${g.kind}" (${g.skillType}${c}): ${g.description.slice(0, 120)}…`;
    })
    .join('\n');
}
