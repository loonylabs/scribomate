/**
 * English prompts for Whiteboard Story section generation.
 *
 * Generates individual story sections based on concept and previous sections.
 * Part of the sequential (section-by-section) story generation flow.
 *
 * Uses centralized JSON formatting rules for consistency.
 *
 * @module lib/ai/prompts/en/whiteboard/generate-story-section.prompts
 */

import type { WhiteboardStoryConcept, GeneratedWhiteboardSection } from '@/shared/types/whiteboard-story.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';
import { BookTypePromptBuilder } from '@/shared/utils/prompt-builder/book-type-prompt-builder';
import { getJsonFormattingText } from '../../types';
import { getSectionAgeGuidanceEn } from './section-age-guidance';

// ============================================
// BOOK TYPE GUIDANCE
// ============================================

const BOOK_TYPE_GUIDANCE: Record<string, string> = {
  childrens_book: `BOOK TYPE: Children's Book
- Simple, clear sentences
- Vivid, visual descriptions
- Positive, encouraging language
- Active verbs and dialogue
- No frightening or dark passages`,

  young_adult: `BOOK TYPE: Young Adult
- Dynamic, engaging writing style
- Emotional depth and authentic feelings
- Realistic dialogue for teenagers
- Inner conflicts and self-discovery
- Build tension and suspense`,

  novel: `BOOK TYPE: Novel
- Full literary freedom
- Detailed descriptions and atmosphere
- Complex character development
- Layered storytelling possible
- Subtle hints and symbolism allowed`,
};

// ============================================
// JSON SCHEMA
// ============================================

const JSON_SCHEMA = `{
  "content": "The complete chapter text here. Separate paragraphs with \\n\\n."
}`;

// ============================================
// SYSTEM MESSAGE
// ============================================

/**
 * Get the English system message for section generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @param targetAgeGroup - Optional age group for children's book age-specific guidance
 * @returns The English system message
 */
export function getSystemMessage(bookType?: string, targetAgeGroup?: string, dialogDensity?: number): string {
  const dialogDensityLine = typeof dialogDensity === 'number'
    ? `\n- Dialogue share: approx. ${dialogDensity}% direct speech, approx. ${100 - dialogDensity}% descriptive narration (${dialogDensity <= 10 ? 'almost entirely narration' : dialogDensity >= 80 ? 'mostly dialogue' : dialogDensity >= 60 ? 'dialogue-dominated' : dialogDensity >= 30 ? 'balanced' : 'narration-dominated'})`
    : '';

  const baseMessage = `You are an experienced author. Write the next chapter of a story.

YOUR TASK:
Write the complete text for the specified chapter based on the outline.

GUIDELINES:
1. Follow the given outline but add vivid details
2. Ensure seamless continuity with previous chapters
3. **STRICTLY ADHERE:** narrative perspective, tense, linguistic style, and sentence structure from the Narrative Style block — no per-chapter deviations!
4. **Respect the Writing Guidance** (description density, avoidances) consistently
5. **Required plot elements:** if a keyMoment fits dramaturgically into this chapter, integrate it organically — not forced, but deliberate
6. Build on established characters and their individual speaking styles (dialogues must NOT all sound the same)
7. Create appropriate narrative tension

QUALITY CRITERIA:
- SHOW, DON'T TELL: Describe actions and emotions visually
- SENSORY DETAILS: What does the protagonist see, hear, smell, feel?
- DIALOGUE: Vivid dialogue for authenticity
- PACING: Alternate between action, dialogue, and description

DIALOGUE FORMATTING:
- Direct speech is ALWAYS formatted in double quotes ("")${dialogDensityLine}

Strictly follow this JSON structure:
${JSON_SCHEMA}

${getJsonFormattingText('en')}`;

  if (!bookType) {
    return baseMessage;
  }

  // Children's book: use age-specific guidance (replaces generic block)
  if (bookType === 'childrens_book') {
    return `${baseMessage}\n\n${getSectionAgeGuidanceEn(targetAgeGroup)}`;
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
 * 1. Story Concept (static per story)                    → CACHED
 * 2. Characters (static per story)                       → CACHED
 * 3. Setting (static per story)                          → CACHED
 * 4. Story Structure (no current marker, static)         → CACHED
 * 5. Previous Chapters (grows by appending, prefix stable) → CACHED (section 2+)
 * --- cache boundary typically here ---
 * 6. Current Chapter (changes per section)               → DYNAMIC
 * 7. Upcoming Chapters (shrinks per section)             → DYNAMIC
 * 8. Requirements (word count, book type)                → DYNAMIC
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
              `- **${c.name}** (${c.role ?? c.description ?? ''}): ${c.description ?? ''}\n  Traits: ${(c.traits ?? []).join(', ')}\n  Speaking style: ${c.speakingStyle ?? ''}`
          )
          .join('\n\n')
      : 'No supporting characters.';
  const ns = concept.narrativeStyle;
  const wg = concept.writingGuidance;

  // --- STATIC PREFIX (cached across all sections of the same story) ---
  // Order: Concept → Narrative Style → Writing Guidance → Characters →
  // Setting → Required Plot Elements → Structure → Previous Chapters.
  // All cache-stable per story (Gemini implicit caching).

  const staticPrefix = `## Story Concept

**Title:** ${concept.title}
**Genre:** ${concept.genre.name} — ${concept.genre.description}

**Premise:** ${concept.plot.premise}

## Narrative Style (applies to ALL chapters — adhere strictly and unchanged!)

- **Tone:** ${ns.tone}
- **Perspective:** ${ns.perspective}
- **Narrative technique:** ${ns.narrativeTechnique}
- **Temporal structure:** ${ns.temporalStructure}
- **Tense:** ${ns.tense}
- **Linguistic style:** ${ns.linguisticStyle}
- **Sentence structure:** ${ns.sentenceComplexity}

## Writing Guidance

- **Description density:** ${wg.descriptionDensity}
- **Avoidances:** ${wg.avoidances}

## Characters

**Protagonist:** ${mainChar?.name ?? '—'}
${mainChar?.description ?? ''}
Traits: ${(mainChar?.traits ?? []).join(', ')}
Speaking style: ${mainChar?.speakingStyle ?? ''}

**Supporting Characters:**
${supportingCharsBlock}

## Setting

**Location:** ${concept.setting.name}
${concept.setting.description}
**Atmosphere:** ${concept.setting.atmosphere}

## Required Plot Elements (place freely)

These elements MUST appear over the course of the story. Place them organically where they fit dramaturgically — no hard chapter assignment, but all must have been present by the end of the story:

${concept.plot.keyMoments.map((m, i) => `${i + 1}. ${m}`).join('\n')}

## Story Structure

${concept.sections.map((s, i) => `${i + 1}. ${s.title}`).join('\n')}

${previousSectionsContext}`;

  // --- DYNAMIC SUFFIX (changes per section) ---

  const dynamicSuffix = `## Current Chapter

**Chapter:** ${sectionIndex + 1} of ${totalSections}
**Title:** ${sectionTitle}
**Outline:** ${sectionOutline}

${upcomingSectionsContext}

## Requirements

- Target word count: approximately ${targetWordCount} words (±15%)
- Book type: ${BookTypePromptBuilder.getDisplayName(bookType as any, 'en')}${(targetAgeGroup && bookType === 'childrens_book') ? `\n- Target age group: ${targetAgeGroup} years. Adjust language, themes, and complexity accordingly.` : ''}${typeof dialogDensity === 'number' ? `\n- Dialogue density: approximately ${dialogDensity}% direct speech (dialogue) and ~${100 - dialogDensity}% descriptive narration. ${dialogDensity <= 10 ? 'Almost entirely narration, little to no direct dialogue.' : dialogDensity >= 80 ? 'Predominantly dialogue, narration only minimal as framing.' : dialogDensity >= 60 ? 'Dialogue dominates, with brief descriptive passages.' : dialogDensity >= 30 ? 'Balanced mix of dialogue and narration.' : 'Mostly narration with few, purposeful dialogues.'}` : ''}
- Language: English`;

  return `${staticPrefix}\n\n${dynamicSuffix}`;
}

/**
 * Build full context of previous sections for continuity.
 * Injects the complete generated text (no truncation) so the AI
 * can maintain consistent style, characters, and plot threads.
 *
 * Header is always identical ("## Previous Chapters") for cache prefix stability.
 * Content grows by appending — prefix stays byte-stable from section 2+.
 */
function buildPreviousSectionsContext(previousSections: GeneratedWhiteboardSection[]): string {
  if (previousSections.length === 0) {
    return `## Previous Chapters

This is the first chapter of the story. No previous chapters yet.`;
  }

  // Array position is the canonical chapter number (1-based). section.index
  // is unreliable in legacy data (LLM occasionally writes it 1-based) and
  // produces off-by-one labels like "Chapter 6" for what is the 5th
  // chapter. See DE counterpart for regression background.
  const sections = previousSections.map((section, i) =>
    `**Chapter ${i + 1}: ${section.title}**\n${section.content}`
  );

  return `## Previous Chapters

${sections.join('\n\n')}

*Continue seamlessly from the previous chapter.*`;
}

/**
 * Build upcoming sections context from the concept outlines.
 * Helps the AI plan transitions and pacing for future sections.
 */
function buildUpcomingSectionsContext(concept: WhiteboardStoryConcept, currentIndex: number): string {
  if (currentIndex + 1 >= concept.sections.length) {
    return '';
  }

  // Display numbers from array position, NOT s.index — see DE counterpart.
  const outlines = concept.sections
    .map((s, i) => ({ s, displayNumber: i + 1 }))
    .slice(currentIndex + 1)
    .map(({ s, displayNumber }) => `**Chapter ${displayNumber}: ${s.title}**\n${s.outline}`);

  return `## Upcoming Chapters (PLANNING - for transitions)

${outlines.join('\n\n')}`;
}

export default {
  getSystemMessage,
  buildSectionUserMessage,
};
