/**
 * Extract Adventure Hooks UseCase
 *
 * Final step of the book-generation pipeline: reads the finished book
 * (sections + characters) and judges whether it is playable, then
 * extracts 1-3 hooks (rich enough to drive BUILD without re-reading
 * the book — see AdventureHook schema in adventure.types.ts).
 *
 * Cost: ~$0.002/call (Flash-Lite, no reasoning, 2k max tokens).
 *
 * Failure-isolation: caller wraps in try/catch and writes
 * `book_data.adventures = { isPlayable: false, hooks: [], extractError }`
 * on failure. The book pipeline NEVER fails because of EXTRACT.
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import type { UseCase } from '@/shared/config/usecase.config';
import {
  extractHooksOutputSchema,
  type ExtractHooksOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type { AdventureEligibleAgeGroup } from '@/shared/types/adventure.types';
import { getExtractHooksAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getExtractHooksAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getExtractGenreCatalogDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getExtractGenreCatalogEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';
import type {
  AdventureConcept,
  AdventureSparkSeed,
} from '@/lib/services/adventure/contextBundle';

/**
 * One compressed section reference for the EXTRACT prompt — pre-digested
 * adventure-focused summary (output of the Prep-Pipeline compress phase).
 */
export interface ExtractHooksCompressedSection {
  id: string;
  name?: string | null;
  sectionOrder?: number;
  summary: string;
}

/**
 * Full character snapshot the EXTRACT prompt sees — includes persona
 * (traits + speakingStyle) so hook generation knows whose voice it's
 * working with and can pick a sensible `playerEntityId`.
 */
export interface ExtractHooksCharacter {
  id: string;
  name: string;
  role?: string;
  species?: string;
  age?: string;
  gender?: string;
  isProtagonist?: boolean;
  traits?: string[];
  speakingStyle?: string;
  description?: string;
}

export interface ExtractHooksPromptInput {
  storyTitle: string;
  /** Section IDs the LLM can reference in `sourceSectionIds` per hook. */
  sectionIds: string[];
  targetAgeGroup: AdventureEligibleAgeGroup;
  /** Full characters with persona — drives playerEntityId + NPC casting. */
  characters: ExtractHooksCharacter[];
  /** Compressed section summaries — primary plot context (replaces raw bookText). */
  compressedSections?: ExtractHooksCompressedSection[];
  /**
   * Fallback raw book text — used only when no compressedSections are
   * available (legacy code path). Kept as escape hatch; new pipeline
   * always provides compressedSections.
   */
  bookText?: string;
  /** Concept block from book_data.book.whiteboardStoryConfig.concept. */
  concept?: AdventureConcept;
  /** Spark seed for personalization (childName, derivedPitch). */
  sparkSeed?: AdventureSparkSeed;
}

export interface ExtractHooksRequest extends BaseEntityCreatorRequest {
  prompt: ExtractHooksPromptInput;
  bookLanguage?: Locale;
}

export interface ExtractHooksResult extends BaseAIResult {
  parsed: ExtractHooksOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class ExtractHooksUseCase extends EntityCreatorBaseUseCase<
  ExtractHooksRequest,
  ExtractHooksResult
> {
  readonly useCase: UseCase = 'adventure-extract-hooks';

  protected getEntityName(): string {
    return 'adventure-extract-hooks';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Game-Designer und Lektor. Du prüfst, ob eine fertige Kindergeschichte spielbares Adventure-Potenzial hat, und extrahierst bis zu 3 konkrete Quest-Aufhänger. Antworte strikt im JSON-Schema.'
      : 'You are a game designer and editor. You judge whether a finished children\'s story has playable adventure potential and extract up to 3 concrete quest hooks. Return JSON per schema.';
  }

  protected formatUserMessage(input: ExtractHooksPromptInput): string {
    return buildExtractPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): ExtractHooksResult {
    // Fail-fast so the /initiate route surfaces a real error to the user
    // (and triggers refund) instead of silently writing empty hooks.
    let parsed: ExtractHooksOutput;
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[ExtractHooks] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 400) },
      });
      throw new Error(this._lastParseError);
    }
    const result = extractHooksOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[ExtractHooks] schema validation failed', {
        context: this.constructor.name,
        metadata: { errors: result.error.issues.slice(0, 5), content: content.slice(0, 400) },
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

export const extractHooksUseCase = new ExtractHooksUseCase();

// =============================================================================
// Prompt
// =============================================================================

/**
 * Age-adaptive hook cap. Younger players are easily overwhelmed by too many
 * options; older ones enjoy a broader variety.
 *
 *   - 7-8   → max 2 hooks (compact choice, quick decision)
 *   - 9-11  → max 3 hooks
 *   - 12-13 → max 4 hooks (full range for replay value)
 */
export function maxHooksForAge(ageGroup: AdventureEligibleAgeGroup): number {
  switch (ageGroup) {
    case '7-8':
      return 2;
    case '9-11':
      return 3;
    case '12-13':
      return 4;
    case '14+':
      return 4;
  }
}

export function buildExtractPrompt(input: ExtractHooksPromptInput, locale: Locale): string {
  // Primary source: compressed section summaries (Adventure-Prep output).
  // Fallback for legacy callers: raw bookText (≤ 12k chars).
  const trimmedBook = input.compressedSections && input.compressedSections.length > 0
    ? input.compressedSections
        .map((s, i) => `## Abschnitt ${s.sectionOrder ?? i + 1}${s.name ? ` — ${s.name}` : ''} (id: ${s.id})\n\n${s.summary}`)
        .join('\n\n---\n\n')
        .slice(0, 24000)
    : (input.bookText ?? '').slice(0, 12000);

  const charactersBlock = input.characters
    .map((c) => {
      const head = `- ${c.id}: "${c.name}"${c.role ? ` (${c.role})` : ''}${c.isProtagonist ? ' [PROTAGONIST]' : ''}`;
      const profile = [c.species, c.age, c.gender].filter(Boolean).join(', ');
      const detail: string[] = [];
      if (profile) detail.push(`    ${locale === 'de' ? 'Profil' : 'Profile'}: ${profile}`);
      if (c.traits && c.traits.length > 0) {
        detail.push(`    ${locale === 'de' ? 'Wesenszüge' : 'Traits'}: ${c.traits.join(', ')}`);
      }
      if (c.speakingStyle) {
        detail.push(`    ${locale === 'de' ? 'Sprechstil' : 'Speaking style'}: ${c.speakingStyle}`);
      }
      if (c.description) {
        detail.push(`    ${locale === 'de' ? 'Beschreibung' : 'Description'}: ${c.description}`);
      }
      return detail.length > 0 ? `${head}\n${detail.join('\n')}` : head;
    })
    .join('\n');

  // Concept block — emits Genre / Setting / Plot-Outline / Narrative-Style /
  // Writing-Guidance when present in the bundle. Optional fields handled
  // defensively (each line is only emitted when the source field is non-null).
  const conceptBlocks: string[] = [];
  const c = input.concept;
  if (c?.genre?.name || c?.genre?.description) {
    conceptBlocks.push(
      locale === 'de'
        ? `GENRE: ${[c.genre.name, c.genre.description].filter(Boolean).join(' — ')}`
        : `GENRE: ${[c.genre.name, c.genre.description].filter(Boolean).join(' — ')}`,
    );
  }
  if (c?.setting) {
    const s = c.setting;
    const parts = [s.name, s.atmosphere, s.description, s.visualAesthetic].filter(Boolean).join(' / ');
    if (parts) {
      conceptBlocks.push(locale === 'de' ? `SETTING: ${parts}` : `SETTING: ${parts}`);
    }
  }
  if (c?.plot) {
    if (c.plot.premise) {
      conceptBlocks.push(locale === 'de' ? `PRÄMISSE: ${c.plot.premise}` : `PREMISE: ${c.plot.premise}`);
    }
    if (c.plot.keyMoments && c.plot.keyMoments.length > 0) {
      conceptBlocks.push(
        `${locale === 'de' ? 'PLOT-BEATS' : 'PLOT BEATS'}:\n${c.plot.keyMoments.map((m, i) => `  ${i + 1}. ${m}`).join('\n')}`,
      );
    }
  }
  if (c?.narrativeStyle) {
    const ns = c.narrativeStyle;
    const partsArr = [
      ns.tone && (locale === 'de' ? `Ton: ${ns.tone}` : `Tone: ${ns.tone}`),
      ns.perspective && (locale === 'de' ? `Perspektive: ${ns.perspective}` : `Perspective: ${ns.perspective}`),
      ns.linguisticStyle && (locale === 'de' ? `Sprachstil: ${ns.linguisticStyle}` : `Linguistic style: ${ns.linguisticStyle}`),
      ns.sentenceComplexity && (locale === 'de' ? `Satzkomplexität: ${ns.sentenceComplexity}` : `Sentence complexity: ${ns.sentenceComplexity}`),
    ].filter(Boolean);
    if (partsArr.length > 0) {
      conceptBlocks.push(`${locale === 'de' ? 'ERZÄHLSTIL' : 'NARRATIVE STYLE'}:\n  ${partsArr.join('\n  ')}`);
    }
  }
  if (c?.writingGuidance?.avoidances) {
    conceptBlocks.push(
      locale === 'de'
        ? `VERMEIDEN: ${c.writingGuidance.avoidances}`
        : `AVOID: ${c.writingGuidance.avoidances}`,
    );
  }
  const seed = input.sparkSeed;
  if (seed?.childName || seed?.derivedPitch) {
    conceptBlocks.push(
      locale === 'de'
        ? `PERSONALISIERUNG: ${[seed.childName && `Kind: ${seed.childName}`, seed.derivedPitch && `Pitch: ${seed.derivedPitch}`].filter(Boolean).join(' | ')}`
        : `PERSONALIZATION: ${[seed.childName && `Child: ${seed.childName}`, seed.derivedPitch && `Pitch: ${seed.derivedPitch}`].filter(Boolean).join(' | ')}`,
    );
  }
  const conceptHeader = conceptBlocks.length > 0
    ? `\n${locale === 'de' ? '═══ BUCH-KONZEPT ═══' : '═══ BOOK CONCEPT ═══'}\n${conceptBlocks.join('\n\n')}\n${locale === 'de' ? '═══════════════════' : '══════════════════'}\n`
    : '';

  const ageGuidance =
    locale === 'de'
      ? getExtractHooksAgeGuidanceDe(input.targetAgeGroup)
      : getExtractHooksAgeGuidanceEn(input.targetAgeGroup);

  const genreCatalog =
    locale === 'de'
      ? getExtractGenreCatalogDe(input.targetAgeGroup)
      : getExtractGenreCatalogEn(input.targetAgeGroup);

  const maxHooks = maxHooksForAge(input.targetAgeGroup);

  return locale === 'de'
    ? `Beurteile dieses Kinderbuch (Zielalter ${input.targetAgeGroup}) auf Spielbarkeit als Adventure und extrahiere 1-${maxHooks} Quest-Hooks.

PRÜF-KRITERIEN für isPlayable=true (alle drei müssen erfüllt sein):
1. Agency-Potenzial: gibt es einen Protagonisten, der Entscheidungen treffen könnte?
2. Konflikt/Reibung: gibt es ein Hindernis, einen Gegner, ein Rätsel oder Ziel?
3. Welt-Substanz: mindestens 1 benannter Ort + 1 weiterer Charakter.

Wenn auch nur EINS fehlt → isPlayable=false + kurze "reason".
Wenn isPlayable=true → "reason" weglassen (Feld nicht setzen).
${conceptHeader}
${ageGuidance}

${genreCatalog}

WENN SPIELBAR — pro Hook (max ${maxHooks}):
- title: kurze prägnante Quest-Überschrift (auf Deutsch)
- pitch: 2-3 Sätze für Card-Display (auf Deutsch)
- summary: 1-2 Absätze: was passiert in der Quest (auf Deutsch)
- protagonistEntityId: muss aus der CHARACTERS-Liste unten gewählt sein (Held der Quest-Erzählung)
- playerEntityId (PFLICHT): muss aus der CHARACTERS-Liste gewählt sein — welchen Charakter spielt der Spieler? DARF ein anderer Charakter als der protagonistEntityId sein (z.B. ein Begleiter, ein Antagonist, ein NPC) — das multipliziert den Wiederspiel-Wert. WICHTIG: mindestens EIN Hook MUSS den Buch-Protagonisten (Charakter mit [PROTAGONIST]-Tag) als playerEntityId nutzen.
- narrativeFraming (PFLICHT): einer von "what-if" | "side-quest" | "after-story" — wie verhält sich die Quest zum Buch-Plot?
  - "what-if" = alternative Realität, weicht vom Buch ab
  - "side-quest" = passiert in einer ungezeigten Lücke der Buch-Handlung
  - "after-story" = passiert nach dem Buch-Ende, NPCs erinnern sich an Buch-Ereignisse
- mainCharacterEntityIds: weitere relevante NPCs (auch IDs aus der Liste)
- keyLocationHints: freie Strings (Orte werden in BUILD ausgearbeitet)
- winConditionDraft: grobe Zielformulierung in einem Satz
- centralConflict: worum geht es wirklich (1 Satz)
- adventureGenre: wähle GENAU EINEN Wert aus dem ADVENTURE-GENRE-KATALOG oben, passend zum Buch-Stoff. Du darfst KEINE Genre-Werte verwenden die im Katalog nicht aufgelistet sind.
- themes: 1-3 kurze Themen-Strings (z.B. "Freundschaft", "Mut")
- naturalSize (PFLICHT): einer von "compact" | "standard" — wie umfangreich ist DIESER spezifische Hook? Wähle ehrlich anhand der Buch-Substanz:
  • "compact" (~15 Min, 30 Aktionen): lineare Story, ≤3 markante Orte, eine zentrale Herausforderung, wenige NPCs
  • "standard" (~30 Min, 60 Aktionen): solide Substanz, 4-6 Orte, mehrere Konflikt-Stationen, mehrere NPCs mit Eigenleben
- sourceSectionIds: welche SECTION_IDS inspirieren diesen Hook
- playerArchetype (PFLICHT): 1-2 Sätze auf Deutsch, wie der gewählte playerEntity-Charakter zu Beginn der Quest emotional steht. Beispiel: { "de": "Ein scheuer Junge, der heimlich Mut sucht." } — wenn das Buch keinen klaren inneren Zustand zeigt, leite einen aus dem Hauptkonflikt + den Themes ab.
- internalArcHint (string, OPTIONAL): 1-2 Sätze freier Text auf Deutsch, wie der innere Wandel des Spielers im Verlauf aussehen könnte.

ÜBER ALLE HOOKS — HUMOR-VIELFALT:
Wenn das Buchmaterial Humor zulässt (schräge Figuren, ironischer Erzähler-Ton,
absurde Situationen), MUSS mindestens einer der extrahierten Hooks ein
humorvolles Genre tragen — entweder "comedy" (warm-slapstickhaft) oder
"comedy-snark" (sofern im Katalog oben verfügbar). Bei durchgehend ernstem
Stoff (Krieg, schwerer Verlust, Trauer als Haupt-Ton) ist Verzicht erlaubt.

CHARAKTERE IM BUCH (volle Persona — Re-Use Pflicht!)
${charactersBlock || '(keine Charaktere extrahiert)'}

SECTION_IDS DES BUCHS
${input.sectionIds.join(', ') || '(keine)'}

BUCH-INHALT
"${input.storyTitle}"

${trimmedBook}

ANTWORTE STRIKT JSON (kein Markdown). Alle locale-records enthalten genau einen "de"-Key:
{
  "isPlayable": boolean,
  "reason": "...",
  "hooks": [
    {
      "id": "hook_...",
      "title": { "de": "..." },
      "pitch": { "de": "..." },
      "summary": { "de": "..." },
      "protagonistEntityId": "...",
      "playerEntityId": "...",
      "narrativeFraming": "side-quest",
      "mainCharacterEntityIds": [...],
      "keyLocationHints": [...],
      "winConditionDraft": "...",
      "centralConflict": "...",
      "adventureGenre": "...",
      "themes": [...],
      "naturalSize": "standard",
      "sourceSectionIds": [...],
      "playerArchetype": { "de": "..." },
      "internalArcHint": "..."
    }
  ]
}`
    : `Assess this children's book (target age ${input.targetAgeGroup}) for adventure-playability and extract 1-${maxHooks} quest hooks.

PLAYABILITY CRITERIA (all three must hold):
1. Agency: a protagonist who could make decisions
2. Conflict: an obstacle / opponent / puzzle / goal
3. World substance: ≥1 named place + ≥1 other character

If any fails → isPlayable=false + short "reason".
If isPlayable=true → omit "reason" (do not set the field).
${conceptHeader}
${ageGuidance}

${genreCatalog}

IF PLAYABLE — per hook (max ${maxHooks}): see schema below.

Per-hook required fields:
- playerEntityId (REQUIRED): which character does the player INHABIT? May
  differ from protagonistEntityId — multiplies replay value when the LLM
  picks a side character. CONTRACT: at least ONE hook MUST use the book
  protagonist (character tagged [PROTAGONIST]) as playerEntityId.
- adventureGenre (REQUIRED): pick EXACTLY ONE value from the ADVENTURE
  GENRE CATALOG above, fitting the book material. You MUST NOT use any
  genre values not listed in the catalog above.
- narrativeFraming (REQUIRED): one of "what-if" | "side-quest" | "after-story" —
  how does the quest relate to the book plot?
- naturalSize (REQUIRED): one of "compact" | "standard" — honest
  classification of THIS hook's substance:
  • "compact" (~15 min, 30 actions): linear story, ≤3 distinct locations,
    one central challenge, few NPCs
  • "standard" (~30 min, 60 actions): solid substance, 4-6 locations,
    several conflict stations, multiple NPCs with their own arcs
- playerArchetype (REQUIRED): 1-2 sentences in English about the chosen
  playerEntity's emotional starting point. Example:
  { "en": "A shy boy quietly searching for courage." }

OPTIONAL:
- internalArcHint (string): 1-2 sentences in English sketching the player's
  inner arc. Only set when the book clearly suggests an inner shift.

ACROSS ALL HOOKS — HUMOR DIVERSITY:
If the book material allows for humor (quirky characters, ironic narrator,
absurd situations), at least one extracted hook MUST carry a humorous genre
— either "comedy" (warm-slapstick) or "comedy-snark" (if listed in the
catalog above). For consistently serious material (war, heavy loss, grief
as the main tone) the constraint is waived.

CHARACTERS (full persona — re-use required!)
${charactersBlock || '(none extracted)'}

SECTION_IDS
${input.sectionIds.join(', ') || '(none)'}

BOOK CONTENT
"${input.storyTitle}"

${trimmedBook}

RETURN STRICT JSON (no markdown). All locale-records carry exactly one "en" key:
{ "isPlayable": boolean, "reason": "...", "hooks": [ { "id": "hook_...", "title": { "en": "..." }, "pitch": { "en": "..." }, "summary": { "en": "..." }, "protagonistEntityId": "...", "playerEntityId": "...", "narrativeFraming": "side-quest", "mainCharacterEntityIds": [...], "keyLocationHints": [...], "winConditionDraft": "...", "centralConflict": "...", "adventureGenre": "...", "themes": [...], "naturalSize": "standard", "sourceSectionIds": [...], "playerArchetype": { "en": "..." }, "internalArcHint": "..." } ] }`;
}
