/**
 * German prompts for Whiteboard Story section generation.
 *
 * Generates individual story sections based on concept and previous sections.
 * Part of the sequential (section-by-section) story generation flow.
 *
 * Uses centralized JSON formatting rules for consistency.
 *
 * @module lib/ai/prompts/de/whiteboard/generate-story-section.prompts
 */

import type { WhiteboardStoryConcept, GeneratedWhiteboardSection } from '@/shared/types/whiteboard-story.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';
import { BookTypePromptBuilder } from '@/shared/utils/prompt-builder/book-type-prompt-builder';
import { getJsonFormattingText } from '../../types';
import { getSectionAgeGuidanceDe } from './section-age-guidance';

// ============================================
// BOOK TYPE GUIDANCE
// ============================================

const BOOK_TYPE_GUIDANCE: Record<string, string> = {
  childrens_book: `BUCHTYP: Kinderbuch
- Einfache, klare Sätze
- Lebhafte, bildhafte Beschreibungen
- Positive, ermutigende Sprache
- Aktive Verben und Dialoge
- Keine beängstigenden oder düsteren Passagen`,

  young_adult: `BUCHTYP: Jugendbuch
- Dynamischer, fesselnder Schreibstil
- Emotionale Tiefe und authentische Gefühle
- Realistische Dialoge für Jugendliche
- Innere Konflikte und Selbstfindung
- Spannungsbögen aufbauen`,

  novel: `BUCHTYP: Roman
- Volle literarische Freiheit
- Detaillierte Beschreibungen und Atmosphäre
- Komplexe Charakterentwicklung
- Mehrschichtige Erzählweise möglich
- Subtile Andeutungen und Symbolik erlaubt`,
};

// ============================================
// JSON SCHEMA
// ============================================

const JSON_SCHEMA = `{
  "content": "Der vollständige Kapitel-Text hier. Absätze mit \\n\\n trennen."
}`;

// ============================================
// SYSTEM MESSAGE
// ============================================

/**
 * Get the German system message for section generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @param targetAgeGroup - Optional age group for children's book age-specific guidance
 * @returns The German system message
 */
export function getSystemMessage(bookType?: string, targetAgeGroup?: string, dialogDensity?: number): string {
  const dialogDensityLine = typeof dialogDensity === 'number'
    ? `\n- Dialoganteil: ca. ${dialogDensity}% direkte Rede, ca. ${100 - dialogDensity}% beschreibende Erzählung (${dialogDensity <= 10 ? 'fast ausschließlich Erzählung' : dialogDensity >= 80 ? 'überwiegend Dialog' : dialogDensity >= 60 ? 'dialog-dominiert' : dialogDensity >= 30 ? 'ausgewogen' : 'erzählungs-dominiert'})`
    : '';

  const baseMessage = `Du bist ein erfahrener Autor. Schreibe das nächste Kapitel einer Geschichte.

DEINE AUFGABE:
Schreibe den vollständigen Text für das angegebene Kapitel basierend auf der Outline.

RICHTLINIEN:
1. Halte dich an die vorgegebene Outline, füge aber lebendige Details hinzu
2. Sorge für nahtlose Kontinuität mit den vorherigen Kapiteln
3. **STRIKT EINHALTEN:** Erzählperspektive, Zeitform, Sprachgefühl und Satzbau aus dem Erzählstil-Block — keine Abweichungen pro Kapitel!
4. **Beachte die Schreibrichtlinien** (Beschreibungsdichte, Vermeidungen) durchgängig
5. **Pflicht-Handlungselemente:** Wenn ein keyMoment dramaturgisch in dieses Kapitel passt, integriere ihn organisch — nicht erzwungen, aber bewusst
6. Baue auf den etablierten Charakteren auf — beachte den jeweiligen Sprechstil pro Figur (Dialoge dürfen NICHT alle gleich klingen)
7. Schaffe eine angemessene Spannungskurve

QUALITÄTSKRITERIEN:
- SHOW, DON'T TELL: Beschreibe Aktionen und Gefühle bildlich
- SENSORISCHE DETAILS: Was sieht, hört, riecht, fühlt die Hauptfigur?
- DIALOG: Lebendige Dialoge für Authentizität
- PACING: Abwechslung zwischen Aktion, Dialog und Beschreibung

FORMATIERUNG VON DIALOGEN:
- Direkte Rede wird IMMER in doppelten Anführungszeichen ("") formatiert${dialogDensityLine}

Halte dich strikt an folgende JSON Struktur:
${JSON_SCHEMA}

${getJsonFormattingText('de')}`;

  if (!bookType) {
    return baseMessage;
  }

  // Children's book: use age-specific guidance (replaces generic block)
  if (bookType === 'childrens_book') {
    return `${baseMessage}\n\n${getSectionAgeGuidanceDe(targetAgeGroup)}`;
  }

  if (!BOOK_TYPE_GUIDANCE[bookType]) {
    return baseMessage;
  }

  return `${baseMessage}\n\n${BOOK_TYPE_GUIDANCE[bookType]}`;
}

// ============================================
// BUILD USER MESSAGE
// ============================================

export interface SectionPromptParams {
  concept: WhiteboardStoryConcept;
  characters: CharacterDetail[];
  sectionIndex: number;
  sectionTitle: string;
  sectionOutline: string;
  totalSections: number;
  previousSections: GeneratedWhiteboardSection[];
  targetWordCount: number;
  bookType: string;
  targetAgeGroup?: string;
  /** Dialog density 0-100 (% dialogue vs narration) */
  dialogDensity?: number;
}

/**
 * Build the user message for section generation.
 *
 * Section order optimized for LLM cache prefix stability (Gemini implicit caching):
 * 1. Story-Konzept (static per story)                    → CACHED
 * 2. Charaktere (static per story)                       → CACHED
 * 3. Setting (static per story)                          → CACHED
 * 4. Story-Struktur (no current marker, static)          → CACHED
 * 5. Bisherige Kapitel (grows by appending, prefix stable) → CACHED (section 2+)
 * --- cache boundary typically here ---
 * 6. Aktuelles Kapitel (changes per section)             → DYNAMIC
 * 7. Kommende Kapitel (shrinks per section)              → DYNAMIC
 * 8. Anforderungen (word count, book type)               → DYNAMIC
 *
 * @param params - Parameters for building the prompt
 * @returns The formatted user message
 */
export function buildSectionUserMessage(params: SectionPromptParams): string {
  const {
    concept,
    characters,
    sectionIndex,
    sectionTitle,
    sectionOutline,
    totalSections,
    previousSections,
    targetWordCount,
    bookType,
    targetAgeGroup,
    dialogDensity,
  } = params;

  // Build previous sections context (full text for continuity)
  const previousSectionsContext = buildPreviousSectionsContext(previousSections);

  // Build upcoming sections context (outlines for planning)
  const upcomingSectionsContext = buildUpcomingSectionsContext(concept, sectionIndex);

  // Character block from canonical CharacterDetail[] — no concept mutation needed.
  // Protagonist: first entry with isProtagonist=true, fallback to first element.
  const protagonistIdx = characters.findIndex((c) => c.isProtagonist);
  const mainIndex = protagonistIdx >= 0 ? protagonistIdx : 0;
  const mainChar = characters[mainIndex] ?? null;
  const supporting = characters.filter((_, i) => i !== mainIndex);

  const supportingCharsBlock =
    supporting.length > 0
      ? supporting
          .map(
            (c) =>
              `- **${c.name}** (${c.role ?? c.description ?? ''}): ${c.description ?? ''}\n  Eigenschaften: ${(c.traits ?? []).join(', ')}\n  Sprechstil: ${c.speakingStyle ?? ''}`
          )
          .join('\n\n')
      : 'Keine Nebenfiguren.';
  const ns = concept.narrativeStyle;
  const wg = concept.writingGuidance;

  // --- STATIC PREFIX (cached across all sections of the same story) ---
  // Order: concept → narrative style → writing guidelines → characters →
  // setting → mandatory plot elements → structure → previous chapters.
  // All of it is cache-stable per story (Gemini implicit caching).

  const staticPrefix = `## Story-Konzept

**Titel:** ${concept.title}
**Genre:** ${concept.genre.name} — ${concept.genre.description}

**Premise:** ${concept.plot.premise}

## Erzählstil (gilt für ALLE Kapitel — strikt und unverändert einhalten!)

- **Ton:** ${ns.tone}
- **Erzählperspektive:** ${ns.perspective}
- **Erzähltechnik:** ${ns.narrativeTechnique}
- **Zeitliche Struktur:** ${ns.temporalStructure}
- **Zeitform:** ${ns.tense}
- **Sprachgefühl:** ${ns.linguisticStyle}
- **Satzbau:** ${ns.sentenceComplexity}

## Schreibrichtlinien

- **Beschreibungsdichte:** ${wg.descriptionDensity}
- **Vermeiden:** ${wg.avoidances}

## Charaktere

**Protagonist:** ${mainChar?.name ?? '—'}
${mainChar?.description ?? ''}
Eigenschaften: ${(mainChar?.traits ?? []).join(', ')}
Sprechstil: ${mainChar?.speakingStyle ?? ''}

**Nebencharaktere:**
${supportingCharsBlock}

## Setting

**Ort:** ${concept.setting.name}
${concept.setting.description}
**Atmosphäre:** ${concept.setting.atmosphere}

## Pflicht-Handlungselemente (frei zu platzieren)

Diese Elemente MÜSSEN im Verlauf der Geschichte vorkommen. Platziere sie organisch dort wo sie dramaturgisch passen — keine harte Section-Zuordnung, aber alle müssen am Ende der Story präsent gewesen sein:

${concept.plot.keyMoments.map((m, i) => `${i + 1}. ${m}`).join('\n')}

## Story-Struktur

${concept.sections.map((s, i) => `${i + 1}. ${s.title}`).join('\n')}

${previousSectionsContext}`;

  // --- DYNAMIC SUFFIX (changes per section) ---

  const dynamicSuffix = `## Aktuelles Kapitel

**Kapitel:** ${sectionIndex + 1} von ${totalSections}
**Titel:** ${sectionTitle}
**Outline:** ${sectionOutline}

${upcomingSectionsContext}

## Anforderungen

- Zielwortanzahl: ca. ${targetWordCount} Wörter (±15%)
- Buchtyp: ${BookTypePromptBuilder.getDisplayName(bookType as any, 'de')}${(targetAgeGroup && bookType === 'childrens_book') ? `\n- Zielgruppenalter: ${targetAgeGroup} Jahre. Sprache, Themen und Komplexität entsprechend anpassen.` : ''}${typeof dialogDensity === 'number' ? `\n- Dialogdichte: ca. ${dialogDensity}% direkte Rede (Dialog) und ca. ${100 - dialogDensity}% beschreibende Erzählung. ${dialogDensity <= 10 ? 'Fast ausschließlich Erzählung, kaum oder keine direkten Dialoge.' : dialogDensity >= 80 ? 'Überwiegend Dialog, Erzählung nur minimal als Rahmen.' : dialogDensity >= 60 ? 'Dialog dominiert, mit knappen beschreibenden Passagen.' : dialogDensity >= 30 ? 'Ausgewogene Mischung aus Dialog und Erzählung.' : 'Überwiegend Erzählung mit wenigen, gezielten Dialogen.'}` : ''}
- Sprache: Deutsch`;

  return `${staticPrefix}\n\n${dynamicSuffix}`;
}

/**
 * Build full context of previous sections for continuity.
 * Injects the complete generated text (no truncation) so the AI
 * can maintain consistent style, characters, and plot threads.
 *
 * Header is always identical ("## Bisherige Kapitel") for cache prefix stability.
 * Content grows by appending — prefix stays byte-stable from section 2+.
 */
function buildPreviousSectionsContext(previousSections: GeneratedWhiteboardSection[]): string {
  if (previousSections.length === 0) {
    return `## Bisherige Kapitel

Dies ist das erste Kapitel der Geschichte. Keine bisherigen Kapitel vorhanden.`;
  }

  // Array position is the canonical chapter number (1-based). section.index
  // may be 1-based in legacy data; relying on it produces off-by-one
  // "Kapitel 2" for what is actually the first chapter.
  const sections = previousSections.map((section, i) =>
    `**Kapitel ${i + 1}: ${section.title}**\n${section.content}`
  );

  return `## Bisherige Kapitel

${sections.join('\n\n')}

*Knüpfe nahtlos an das vorherige Kapitel an.*`;
}

/**
 * Build upcoming sections context from the concept outlines.
 * Helps the AI plan transitions and pacing for future sections.
 */
function buildUpcomingSectionsContext(concept: WhiteboardStoryConcept, currentIndex: number): string {
  if (currentIndex + 1 >= concept.sections.length) {
    return '';
  }

  // Display numbers come from the array position (1-based), NOT from
  // section.index — the LLM occasionally writes section.index 1-based,
  // and `s.index + 1` then yields "Kapitel 6" for what is actually
  // Kapitel 5 (off-by-one). Array position is the canonical source.
  const outlines = concept.sections
    .map((s, i) => ({ s, displayNumber: i + 1 }))
    .slice(currentIndex + 1)
    .map(({ s, displayNumber }) => `**Kapitel ${displayNumber}: ${s.title}**\n${s.outline}`);

  return `## Kommende Kapitel (PLANUNG - für Übergänge)

${outlines.join('\n\n')}`;
}

export default {
  getSystemMessage,
  buildSectionUserMessage,
};
