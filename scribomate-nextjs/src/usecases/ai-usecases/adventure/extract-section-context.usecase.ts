/**
 * Extract Adventure Section Context UseCase
 *
 * Mines a single finished book-section into a structured
 * `AdventureSectionContext` blob purpose-built for the downstream
 * adventure pipeline (build-beats / cast / map / actions + play-turn).
 *
 * Replaces the previous generic `compress-entity` approach (`book-section-for-
 * adventure`), which produced flat prose that downstream prompts had to
 * re-parse. The structured output here maps 1:1 to downstream consumers:
 *
 *   - characters[].voiceSamples  → build-cast.dialogueHints
 *   - locations[].sensoryAnchors → build-map descriptions
 *   - items[].purpose            → build-items Item.requiredForBeat
 *   - diceMomentSeeds            → build-beats OBSTACLE / DARE candidates
 *   - combatPotential            → build-beats COMBAT candidate
 *   - knowledgeFacts             → has-knowledge beat triggers
 *   - startMood/endMood          → play-turn moodChange events
 *
 * Cost: ~$0.001-0.002 per section (Flash-Lite, no reasoning, 4k max tokens).
 * Runs N times in parallel inside AdventurePrepPipeline (one per section).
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
  adventureSectionContextSchema,
  type AdventureSectionContextLLMOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type { AdventureEligibleAgeGroup } from '@/shared/types/adventure.types';

export interface ExtractSectionContextPromptInput {
  /** Section title (for orientation). */
  sectionName: string | null;
  /** 0-based section order in the book. */
  sectionOrder: number;
  /** Raw section content (selected_draft.content). */
  sectionContent: string;
  /** Book title for header context. */
  bookTitle: string | null;
  /** Book's adventure-maturity bracket — drives age-aware mining hints. */
  targetAgeGroup: AdventureEligibleAgeGroup;
}

export interface ExtractSectionContextRequest extends BaseEntityCreatorRequest {
  prompt: ExtractSectionContextPromptInput;
  bookLanguage?: Locale;
}

export interface ExtractSectionContextResult extends BaseAIResult {
  parsed: AdventureSectionContextLLMOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class ExtractSectionContextUseCase extends EntityCreatorBaseUseCase<
  ExtractSectionContextRequest,
  ExtractSectionContextResult
> {
  readonly useCase: UseCase = 'adventure-extract-section-context';

  protected getEntityName(): string {
    return 'adventure-extract-section-context';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du bist ein Spielleiter, der eine Kinderbuch-Sektion auf spielbare Adventure-Elemente untersucht. Du extrahierst strukturierte Daten — keine Prosa-Zusammenfassung, sondern explizite Felder, die ein Adventure-Spiel-Designer braucht: Charakter-Stimmen mit wörtlichen Dialogen, Orte mit sensorischen Details, Items mit Spielzweck, Würfel-Momente und Konfliktpotenzial. Antworte strikt im JSON-Schema.'
      : 'You are a game master analysing a children\'s book section for playable adventure elements. You extract STRUCTURED data — not a prose summary, but explicit fields a game designer needs: character voices with verbatim dialogue, locations with sensory detail, items with gameplay purpose, dice moments and conflict potential. Return JSON per schema.';
  }

  protected formatUserMessage(input: ExtractSectionContextPromptInput): string {
    return buildExtractSectionContextPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): ExtractSectionContextResult {
    let parsed: AdventureSectionContextLLMOutput;
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[ExtractSectionContext] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 400) },
      });
      throw new Error(this._lastParseError);
    }
    const result = adventureSectionContextSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[ExtractSectionContext] schema validation failed', {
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

export const extractSectionContextUseCase = new ExtractSectionContextUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildExtractSectionContextPrompt(
  input: ExtractSectionContextPromptInput,
  locale: Locale,
): string {
  const sectionLabel = input.sectionName
    ? `Section ${input.sectionOrder} — "${input.sectionName}"`
    : `Section ${input.sectionOrder}`;

  if (locale === 'de') {
    return `Analysiere folgende Kinderbuch-Sektion auf spielbare Adventure-Elemente. ZIELALTER: ${input.targetAgeGroup}.

BUCH: ${input.bookTitle ?? '(ohne Titel)'}
SEKTION: ${sectionLabel}

INHALT
"""
${input.sectionContent}
"""

EXTRAKTIONS-AUFGABE
Extrahiere strukturierte Daten — KEINE Prosa-Zusammenfassung. Jedes Feld ist Input für eine spezifische Phase der Adventure-Build-Pipeline:

1. plotProgression: 2-3 Sätze, was MECHANISCH passiert (Aktionen, Entdeckungen, Bewegung).
2. innerMotivation: 1-2 Sätze, was Charaktere INNERLICH treibt (Gefühl, Bedürfnis).
3. startMood + endMood: einer von ['peaceful', 'tense', 'mysterious', 'dangerous']. Falls Stimmung sich wandelt: moodTransitionTrigger erklärt was den Wechsel auslöst.

4. characters[]: jede Figur, die hier auftritt:
   - name (so wie sie im Text steht)
   - role: "Protagonistin" | "Antagonist" | "Helfer" | "Begleiter" | "Mentor" | "Nebenfigur"
   - voiceSamples: 1-3 WÖRTLICHE Dialog-Quotes aus dem Text (im Original verbatim, inkl. "..."). Wenn keine Dialoge: leer.
   - speakingStyle: 1 Satz, wie diese Figur konkret redet
   - actionInSection: 1 Satz, was sie hier tut

5. locations[]: jeder benannte Ort:
   - name
   - atmosphere: 1 Satz Stimmung
   - sensoryAnchors: konkrete Sinnesreize (Gerüche, Geräusche, visuelle Anker, Texturen) — 2-5 Stichpunkte
   - interactionHints: latente Spieler-Aktionen, die hier möglich wären ("kann das Schloss untersuchen", "könnte über den Bach klettern") — 2-5 Stichpunkte

6. items[]: konkrete PASSIVE Gegenstände mit erkennbarem Spielwert:
   - name, description (1 Satz)
   - purpose: wofür wird das Item in der Story verwendet?
   - symbolism: optional, welche Bedeutung trägt es?
   - WICHTIG — items sind PASSIVE Objekte ohne Agency. Eine Entity gehört
     in characters[], NICHT in items[], wenn EINES dieser Kriterien zutrifft:
       • sie SPRICHT im Text (eigene Dialoge),
       • sie HANDELT (eigene Aktionen, Reaktionen, Bewegung),
       • sie hat eine ROLLE (Mentor, Antagonist, Helfer, Begleiter, Nebenfigur).
     Beispiel: Ein "sprechender Wasserkessel" wie "Der Pfeifer" ist ein NPC mit
     physischer Form — gehört in characters[] mit voiceSamples, NICHT
     zusätzlich in items[]. Faustregel: Wenn du einen voiceSample oder
     speakingStyle für die Entity nennen würdest → characters[], niemals items[].

7. diceMomentSeeds: WAS könnte ein Spieler hier riskieren/wagen? Latente DARE-Momente in Stichpunkten ("über den Felsen klettern", "den Wächter überreden"). 1-3 Stück.

8. combatPotential: wenn ein Konflikt im Sektion einen Kampf andeutet: { opponent: "Wer", conflictNature: "Worum geht's" }. Sonst weglassen.

9. knowledgeFacts: was lernt der Spieler hier? Konkrete Erkenntnisse als Stichpunkte ("Der Schlüssel passt ins Versteck", "Der Wächter hat eine Schwäche für Lieder"). 0-3 Stück.

10. themes: 1-3 abstrakte Themen ("Mut", "Vertrauen", "Verlust").

11. emotionalTurningPoint: optional, der eine Moment in der Sektion wo eine Figur sich innerlich wandelt.

12. setsUpForNext + paysBackFromPrevious: optional. Was wird hier vorbereitet/aufgelöst?

WICHTIG
- voiceSamples MÜSSEN aus dem Text wörtlich übernommen werden — NICHT umformulieren.
- sensoryAnchors müssen aus dem Text stammen — NICHT erfinden.
- Wenn ein Feld im Text nicht angesprochen wird: leeres Array bzw. weglassen.

ANTWORTE STRIKT JSON (kein Markdown). Schema:
{
  "plotProgression": "...",
  "innerMotivation": "...",
  "startMood": "peaceful",
  "endMood": "tense",
  "moodTransitionTrigger": "...",
  "characters": [{ "name": "...", "role": "...", "voiceSamples": ["..."], "speakingStyle": "...", "actionInSection": "..." }],
  "locations": [{ "name": "...", "atmosphere": "...", "sensoryAnchors": ["..."], "interactionHints": ["..."] }],
  "items": [{ "name": "...", "description": "...", "purpose": "...", "symbolism": "..." }],
  "diceMomentSeeds": ["..."],
  "combatPotential": { "opponent": "...", "conflictNature": "..." },
  "knowledgeFacts": ["..."],
  "themes": ["..."],
  "emotionalTurningPoint": "...",
  "setsUpForNext": "...",
  "paysBackFromPrevious": "..."
}`;
  }

  return `Analyse this children's book section for playable adventure elements. TARGET AGE: ${input.targetAgeGroup}.

BOOK: ${input.bookTitle ?? '(untitled)'}
SECTION: ${sectionLabel}

CONTENT
"""
${input.sectionContent}
"""

EXTRACTION TASK
Extract STRUCTURED data — not a prose summary. Each field feeds a specific phase of the adventure pipeline:

1. plotProgression: 2-3 sentences, what MECHANICALLY happens (actions, discoveries, movement).
2. innerMotivation: 1-2 sentences, what INNER force drives characters (feeling, need).
3. startMood + endMood: one of ['peaceful', 'tense', 'mysterious', 'dangerous']. If mood shifts: moodTransitionTrigger explains the cause.

4. characters[]: every figure that appears:
   - name (as written in the text)
   - role: "Protagonist" | "Antagonist" | "Helper" | "Companion" | "Mentor" | "Bystander"
   - voiceSamples: 1-3 VERBATIM dialogue quotes from the text. Empty if no dialogue.
   - speakingStyle: 1 sentence on how this character actually speaks
   - actionInSection: 1 sentence on what they do here

5. locations[]: every named place:
   - name
   - atmosphere: 1 sentence mood
   - sensoryAnchors: concrete sensory cues — 2-5 bullets
   - interactionHints: latent player actions this place would allow ("could examine the lock") — 2-5 bullets

6. items[]: concrete PASSIVE objects with game value (name, description, purpose, optional symbolism).
   - IMPORTANT — items are PASSIVE objects without agency. An entity belongs
     in characters[], NOT items[], if ANY of these hold:
       • it SPEAKS in the text (own dialogue),
       • it ACTS (own actions, reactions, movement),
       • it has a ROLE (Mentor, Antagonist, Helper, Companion, Bystander).
     Example: a "talking kettle" mentor like "The Whistler" is an NPC with
     physical form — belongs in characters[] with voiceSamples, NOT also
     in items[]. Rule of thumb: if you would write a voiceSample or
     speakingStyle for the entity → characters[], never items[].

7. diceMomentSeeds: what could a player risk here? Latent DARE moments. 1-3 bullets.

8. combatPotential: if conflict hints at a fight: { opponent, conflictNature }. Otherwise omit.

9. knowledgeFacts: what does the player learn here? 0-3 bullets.

10. themes: 1-3 abstract themes.

11. emotionalTurningPoint: optional, the one moment a character shifts inwardly.

12. setsUpForNext + paysBackFromPrevious: optional cross-section continuity.

IMPORTANT
- voiceSamples MUST be lifted from the text verbatim — do NOT rephrase.
- sensoryAnchors MUST come from the text — do NOT invent.
- Empty arrays / omit fields when the text doesn't address them.

RETURN STRICT JSON (no markdown). Schema:
{
  "plotProgression": "...",
  "innerMotivation": "...",
  "startMood": "peaceful",
  "endMood": "tense",
  "moodTransitionTrigger": "...",
  "characters": [{ "name": "...", "role": "...", "voiceSamples": ["..."], "speakingStyle": "...", "actionInSection": "..." }],
  "locations": [{ "name": "...", "atmosphere": "...", "sensoryAnchors": ["..."], "interactionHints": ["..."] }],
  "items": [{ "name": "...", "description": "...", "purpose": "...", "symbolism": "..." }],
  "diceMomentSeeds": ["..."],
  "combatPotential": { "opponent": "...", "conflictNature": "..." },
  "knowledgeFacts": ["..."],
  "themes": ["..."],
  "emotionalTurningPoint": "...",
  "setsUpForNext": "...",
  "paysBackFromPrevious": "..."
}`;
}
