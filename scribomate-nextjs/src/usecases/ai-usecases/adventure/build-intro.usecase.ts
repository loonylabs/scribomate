/**
 * Build Adventure Intro — BUILD pass 7
 *
 * Produces a 3-block narrative onboarding (opening + playerStanza + situation)
 * rendered as an animated fade-in sequence when the player first opens the
 * adventure. The intro draws on the full assembled skeleton — start location,
 * first beat, playerSelf, NPCs present at start — plus the hook and bookLore
 * to write a 2nd-person Du immersion that matches the book's voice.
 *
 * Soft-fail in the orchestrator: if this pass throws, the skeleton is
 * finalised without `intro` and the frontend falls back to the legacy render
 * (location.description + beats[0].summary).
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
  buildIntroOutputSchema,
  type BuildIntroOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureHook,
  AdventureSkeleton,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import { getBuildIntroAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getBuildIntroAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getBuildIntroGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getBuildIntroGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';

export interface BuildIntroRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    /** Fully assembled skeleton after Pass 1-6 + post-processing. */
    skeleton: AdventureSkeleton;
    targetAgeGroup: AdventureEligibleAgeGroup;
    /** Pre-formatted book-lore context (concept + characters + sectionContexts). */
    bookLoreText?: string;
    /**
     * Pre-formatted section-context excerpts filtered to the hook's
     * sourceSectionIds — drives voice/mood anchoring so the intro reads
     * like THE book, not a generic adventure opener.
     */
    sectionContextsText?: string;
    /**
     * Player character display name resolved from `cnt_book_entities` via
     * `hook.playerEntityId`. MUST appear verbatim in the playerStanza block.
     * Empty string falls through to a fallback hint inside the prompt.
     */
    playerName?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildIntroResult extends BaseAIResult {
  parsed: BuildIntroOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildIntroUseCase extends EntityCreatorBaseUseCase<
  BuildIntroRequest,
  BuildIntroResult
> {
  readonly useCase: UseCase = 'adventure-build-intro';

  protected getEntityName(): string {
    return 'adventure-build-intro';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein erfahrener Spielleiter, der das Adventure narrativ eröffnet. Du schreibst eine immersive 2.-Person-Du-Eröffnung in 3 Blöcken (opening / playerStanza / situation), die den Spieler in Welt, Figur und Konflikt abholt. Du honorierst Age- und Genre-Guidance — bei Konflikten gewinnt Age. Gib JSON gemäß Schema zurück.'
      : 'You are a seasoned game master narratively opening an adventure. You write an immersive 2nd-person "you" opening in 3 blocks (opening / playerStanza / situation) that brings the player into world, character and conflict. You honour age- and genre-guidance — when they conflict, age wins. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildIntroRequest['prompt']): string {
    return buildIntroPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildIntroResult {
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildIntro] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    const result = buildIntroOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildIntro] Schema validation failed', {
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

export const buildIntroUseCase = new BuildIntroUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildIntroPrompt(
  input: BuildIntroRequest['prompt'],
  locale: Locale,
): string {
  const ageGuidance =
    locale === 'de'
      ? getBuildIntroAgeGuidanceDe(input.targetAgeGroup)
      : getBuildIntroAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getBuildIntroGenreGuidanceDe(input.hook.adventureGenre)
      : getBuildIntroGenreGuidanceEn(input.hook.adventureGenre);

  const hook = input.hook;
  const skeleton = input.skeleton;

  // Start location — single source of "where am I when the game starts".
  const startLocation = skeleton.locations.find(
    (l) => l.id === skeleton.startLocationId,
  );
  const startLocName =
    startLocation?.name?.[locale]
    ?? startLocation?.name?.de
    ?? startLocation?.name?.en
    ?? '(unbekannter Startort)';
  const startLocDesc =
    startLocation?.description?.[locale]
    ?? startLocation?.description?.de
    ?? startLocation?.description?.en
    ?? '';
  const startLocBiome = startLocation?.biome ?? '(kein Biome)';

  // NPCs present at start — drives "you are not alone" framing when relevant.
  const npcsAtStart = startLocation
    ? skeleton.npcs.filter((n) => startLocation.npcIds.includes(n.id))
    : [];
  const npcsAtStartText = npcsAtStart.length
    ? npcsAtStart
        .map((n) => {
          const name = n.name[locale] ?? n.name.de ?? n.id;
          const role = n.role[locale] ?? n.role.de ?? '';
          return `- ${name}${role ? ` (${role})` : ''} — status: ${n.initialStatus}`;
        })
        .join('\n')
    : locale === 'de'
      ? '(keine NPCs am Startort)'
      : '(no NPCs at start location)';

  // First beat — the immediate dramaturgical anchor.
  const firstBeat = skeleton.beats[0];
  const firstBeatTitle =
    firstBeat?.title?.[locale]
    ?? firstBeat?.title?.de
    ?? firstBeat?.title?.en
    ?? '';
  const firstBeatSummary =
    firstBeat?.summary?.[locale]
    ?? firstBeat?.summary?.de
    ?? firstBeat?.summary?.en
    ?? '';

  // PlayerSelf — voice + archetype + canned look line as inner-voice anchor.
  const playerSelf = skeleton.playerSelf;
  const playerArchetypeLocale =
    hook.playerArchetype?.[locale]
    ?? hook.playerArchetype?.de
    ?? hook.playerArchetype?.en
    ?? '';
  const playerArchetypeFromSelf =
    playerSelf?.archetype?.[locale]
    ?? playerSelf?.archetype?.de
    ?? playerSelf?.archetype?.en
    ?? '';
  const archetypeMerged =
    [playerArchetypeLocale, playerArchetypeFromSelf]
      .filter((s) => s.trim().length > 0)
      .join(' / ')
    || (locale === 'de' ? '(kein Archetyp gesetzt)' : '(no archetype set)');
  const internalArc = hook.internalArcHint
    ?? (locale === 'de' ? '(nicht gesetzt)' : '(not set)');

  // Player name — MUST appear in playerStanza.
  const playerName =
    input.playerName && input.playerName.length > 0
      ? input.playerName
      : locale === 'de'
        ? '(unbekannt — wähle einen passenden Namen aus dem Buch)'
        : '(unknown — pick a fitting name from the book)';

  const hookTitle = hook.title?.[locale] ?? hook.title?.de ?? hook.title?.en ?? '';
  const hookPitch = hook.pitch?.[locale] ?? hook.pitch?.de ?? hook.pitch?.en ?? '';
  const hookSummary = hook.summary?.[locale] ?? hook.summary?.de ?? hook.summary?.en ?? '';

  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';
  const sectionsBlock = input.sectionContextsText
    ? `${input.sectionContextsText}\n\n`
    : '';

  return locale === 'de'
    ? `${loreBlock}${sectionsBlock}Schreibe das narrative INTRO für dieses Adventure. Das Intro erscheint einmalig, wenn der Spieler das Adventure zum ersten Mal öffnet — animierte 3-Block-Sequenz, danach wird das Spiel interaktiv.

ZIEL: Den Spieler IMMERSIV in Welt, Figur und Konflikt abholen. Nach diesen 3 Blöcken muss der Spieler wissen: Wo bin ich? Wer bin ich? Was steht jetzt an?

HOOK-FRAMING (verbindlich)
- adventureGenre: ${hook.adventureGenre}
- narrativeFraming: ${hook.narrativeFraming} (what-if = Alt-Realität, side-quest = Erzählungslücke, after-story = nach Buchende)
- title: ${hookTitle}
- pitch: ${hookPitch}
- summary: ${hookSummary}
- playerArchetype: ${archetypeMerged}
- internalArcHint: ${internalArc}
- themes: ${hook.themes.join(', ') || '(keine)'}

STARTORT (hier wird der Spieler beim ersten Öffnen stehen)
- name: ${startLocName}
- biome: ${startLocBiome}
- description: ${startLocDesc || '(keine Beschreibung)'}

NPCS AM STARTORT (nur falls relevant erwähnen, NICHT zwanghaft alle einbauen)
${npcsAtStartText}

ERSTER BEAT (dramaturgischer Anker — das WORUM-GEHT-ES gerade)
- type: ${firstBeat?.type ?? '(kein Beat)'}
- title: ${firstBeatTitle}
- summary: ${firstBeatSummary}

SPIELERFIGUR (du wirst diesen Namen verwenden)
- playerName: ${playerName}

${ageGuidance}

${genreGuidance}

INTRO-REGELN (HARD CONSTRAINT)
- 3 Blöcke, JEDER in der Buchsprache (locale-record mit nur dem "de"-Key):
  1. opening      — Welt + Mood + Atmosphäre am Startort. ~60-100 Wörter.
                    Sinneseindrücke (Geruch, Licht, Geräusch). Setzt die
                    Tonalität für das ganze Adventure.
  2. playerStanza — Spieler-Identität. ~40-70 Wörter. Der Name "${playerName}"
                    MUSS im Text vorkommen (nicht "Du" allein — erst "Du bist
                    ${playerName}…" oder "${playerName}, du…"). Charakter-Anker
                    aus playerArchetype + internalArcHint nutzen. Was bewegt
                    die Figur GERADE.
  3. situation    — Konflikt + erste Affordance. ~50-80 Wörter. Worum geht es
                    jetzt? Worauf könnte sich der Spieler zubewegen? Der
                    LETZTE Satz öffnet einen Möglichkeitsraum, ohne zu sagen
                    WIE der Spieler ihn füllt (kein "Klicke auf X").
- ALLE 3 Blöcke strikt in 2. Person Du. Niemals 3. Person Narrativ.
- KEINE Inline-Marker \`[[id|...]]\` — Intro ist pure Narration ohne klickbare
  Elemente. Verwende NPC-/Item-/Location-Namen frei als gewöhnliche Wörter.
- KEINE Erfindung neuer NPCs, Items oder Orte, die nicht im Skeleton stehen.
  Du darfst NPCs aus "NPCS AM STARTORT" oben erwähnen, sonst niemanden.
- KEIN Markdown, kein **Bold**, keine Listen. Reiner Erzähltext.
- Single-locale Output: NUR der "de"-Key wird befüllt.
- Schreibe so, als hätte das Buch selbst diesen Vorabsatz geschrieben — Stil
  und Wortwahl spiegeln die narrativeStyle/themes aus dem bookLoreText oben.

SELBST-PRÜFUNG vor Antwort:
1. Steht "${playerName}" im playerStanza-Text? (Pflicht)
2. Ist jeder Block in 2. Person Du? (Pflicht)
3. Sind Wortzahlen pro Block ungefähr eingehalten? (60-100 / 40-70 / 50-80)
4. Sind keine \`[[\`-Marker oder Markdown drin? (Pflicht)
5. Klingt der Text nach DIESEM Buch (Genre + Setting + narrativeStyle)?

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Locale-records enthalten genau einen "de"-Key:
{
  "adventureIntro": {
    "opening":       { "de": "..." },
    "playerStanza":  { "de": "..." },
    "situation":     { "de": "..." }
  }
}`
    : `${loreBlock}${sectionsBlock}Write the narrative INTRO for this adventure. The intro appears once, when the player first opens the adventure — an animated 3-block sequence, after which the game becomes interactive.

GOAL: Immersively bring the player into world, character, and conflict. After these 3 blocks the player must know: Where am I? Who am I? What's next?

HOOK FRAMING (binding)
- adventureGenre: ${hook.adventureGenre}
- narrativeFraming: ${hook.narrativeFraming} (what-if = alt reality, side-quest = untold gap, after-story = after the book ends)
- title: ${hookTitle}
- pitch: ${hookPitch}
- summary: ${hookSummary}
- playerArchetype: ${archetypeMerged}
- internalArcHint: ${internalArc}
- themes: ${hook.themes.join(', ') || '(none)'}

START LOCATION (this is where the player will be standing when they first open the adventure)
- name: ${startLocName}
- biome: ${startLocBiome}
- description: ${startLocDesc || '(no description)'}

NPCS AT START LOCATION (only mention if relevant, do NOT force all of them in)
${npcsAtStartText}

FIRST BEAT (dramaturgical anchor — the WHAT'S AT STAKE right now)
- type: ${firstBeat?.type ?? '(no beat)'}
- title: ${firstBeatTitle}
- summary: ${firstBeatSummary}

PLAYER CHARACTER (you will use this name)
- playerName: ${playerName}

${ageGuidance}

${genreGuidance}

INTRO RULES (HARD CONSTRAINT)
- 3 blocks, EACH in the book's language (locale-record with only the "en" key):
  1. opening      — World + Mood + atmosphere at start location. ~60-100 words.
                    Sensory cues (smell, light, sound). Sets the tonality for
                    the whole adventure.
  2. playerStanza — Player identity. ~40-70 words. The name "${playerName}" MUST
                    appear in the text (not "you" alone — e.g. "You are
                    ${playerName}…" or "${playerName}, you…"). Use the character
                    anchor from playerArchetype + internalArcHint. What moves
                    the character RIGHT NOW.
  3. situation    — Conflict + first affordance. ~50-80 words. What's at stake
                    now? What could the player move toward? The LAST sentence
                    opens a space of possibility without saying HOW the player
                    fills it (no "Click on X").
- ALL 3 blocks strictly in 2nd-person "you". Never 3rd-person narrative.
- NO inline markers \`[[id|...]]\` — the intro is pure narration with no
  clickable elements. Use NPC/item/location names freely as plain words.
- NO invention of new NPCs, items or locations not in the skeleton. You may
  mention NPCs from "NPCS AT START LOCATION" above; nobody else.
- NO markdown, no **bold**, no lists. Plain narrative text only.
- Single-locale output: ONLY the "en" key is filled.
- Write as if the book itself wrote this prologue — style and word choice
  mirror the narrativeStyle/themes from the bookLoreText above.

SELF-CHECK before answering:
1. Does "${playerName}" appear in playerStanza? (mandatory)
2. Is every block in 2nd-person "you"? (mandatory)
3. Are word counts per block roughly within range? (60-100 / 40-70 / 50-80)
4. Are there NO \`[[\` markers or markdown in the text? (mandatory)
5. Does the text sound like THIS book (genre + setting + narrativeStyle)?

RETURN STRICTLY THIS JSON (no markdown). Locale-records carry exactly one "en" key:
{
  "adventureIntro": {
    "opening":       { "en": "..." },
    "playerStanza":  { "en": "..." },
    "situation":     { "en": "..." }
  }
}`;
}
