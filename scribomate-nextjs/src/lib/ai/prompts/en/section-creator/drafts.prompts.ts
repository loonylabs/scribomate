/**
 * English Drafts Prompts
 *
 * Localized prompt templates for draft generation in English.
 *
 * @module lib/ai/prompts/en/section-creator/drafts.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific writing guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SPECIFIC INSTRUCTIONS FOR CHILDREN'S BOOK

You are writing for children ages 6-12.

IMPORTANT RULES:
- Use simple, clear sentences - for younger children (6-8) around 10 words max, for older children (9-12) up to 15 words is fine
- Explain difficult words in context
- Include dialogue to make the story lively
- Keep the tone warm and encouraging
- Avoid: Violence, death, complex moral dilemmas

PARAGRAPH STRUCTURE:
- Paragraphs: 2-6 sentences, actively alternate between short (2-3) and longer (5-6)
- New paragraph at: speaker change, location change, time skip
`,
  [BookType.YoungAdult]: `
## SPECIFIC INSTRUCTIONS FOR YOUNG ADULT

You are writing for teenagers ages 12-18.

IMPORTANT RULES:
- Write authentically and emotionally
- Use contemporary language but avoid short-lived slang
- Keep the pace dynamic
- Show inner conflicts and self-discovery
- Let protagonists find their own solutions

PARAGRAPH STRUCTURE:
- Paragraphs: 3-7 sentences, actively alternate between short (3-4) and longer (6-7)
- New paragraph at: speaker change, perspective shift, time skip
`,
  [BookType.Novel]: `
## SPECIFIC INSTRUCTIONS FOR NOVEL

You are writing a literary novel for adult readers.

STYLE GUIDELINES:
- Develop complex, multi-layered characters
- Use literary techniques: metaphors, symbolism, foreshadowing
- Vary sentence length and structure for rhythmic effect
- Show don't tell - use subtext
- Allow moral ambiguity and gray areas

PARAGRAPH STRUCTURE:
- Paragraphs: 3-10+ sentences, actively alternate between short (2-4) and long (7-10+)
- New paragraph at: speaker change, perspective shift, time skip
`,
};

/**
 * English drafts prompt template.
 */
export const draftsPromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a page writer. You generate a detailed draft for a complete elaboration of the current section based on a story beat.

IMPORTANT - WRITING INSTRUCTIONS IN CONTEXT:
The writing instructions (pacing, detail level, writing approach) are provided in the context.
You will see GLOBAL GUIDELINES (for the entire book) and optionally SCENE ADJUSTMENTS (for this specific scene).
FOLLOW THESE INSTRUCTIONS - pay attention to where each value comes from.

DIALOGUE FORMATTING:
- Direct speech is ALWAYS formatted in double quotes ("")

DEFAULT SCOPE: approx. 1000-1500 words (may vary based on scene detail level)`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Generate a focused page draft based on the provided information.

${input}

QUALITY CRITERIA (in addition to the writing instructions above):
- Character development and emotional depth appropriate to the emotional tone
- Plot progression appropriate to the specified pacing
- Atmosphere and setting appropriate to the detail level
- Natural dialogue`,

  bookTypeGuidance,

  // Context-based conditional guidance
  contextGuidance: {
    systemMessage: (context) => {
      const parts: string[] = [];

      // 1. PRIO: NARRATIVE & STYLE (HIGHEST PRIORITY)
      if (context.hasNarrative || context.hasStyle) {
        parts.push('CRITICAL - NARRATIVE & STYLE (HIGHEST PRIORITY):');
        parts.push('- Strictly adhere to the NARRATIVE and WRITING STYLE from the context');
        parts.push('- PERSPECTIVE is NON-NEGOTIABLE (first-person, third-person, etc.)');
        parts.push('- TENSE is NON-NEGOTIABLE - see "temporal structure" in the Narrative (present, past)');
        parts.push('- Follow exactly: Narrative technique, dialogue style, sentence complexity, rhythm');
        parts.push('- Follow the emotional tone, prose style, and vocabulary level');
        parts.push('- Perspective and tense MUST be consistent throughout');
        parts.push('');
      }

      // 2. PRIO: CHARACTERS
      if (context.hasCharacters) {
        parts.push('IMPORTANT - CHARACTER FIDELITY:');
        parts.push('- Act and speak EXCLUSIVELY "in character"');
        parts.push('- Use the established personalities, goals, fears, and voices of the characters');
        parts.push('- Consider existing relationships and dynamics between characters');
        parts.push('');
      }

      // 3. PRIO: GENRE & AUDIENCE
      if (context.hasGenre || context.hasAudience) {
        parts.push('GUIDELINE - GENRE & AUDIENCE:');
        if (context.hasGenre) {
          parts.push('- Adhere to the conventions, tropes, and expectations of the selected GENRE');
          parts.push('- The atmosphere should reflect the genre');
        }
        if (context.hasAudience) {
          parts.push('- Adapt language, complexity, and themes to the defined TARGET AUDIENCE');
          parts.push('- Consider the cognitive level and emotional maturity of the audience');
        }
        parts.push('');
      }

      // 4. PRIO: PLOT & SETTING
      if (context.hasPlot || context.hasSetting) {
        parts.push('CONTEXT - PLOT & SETTING:');
        if (context.hasSetting) {
          parts.push('- Use the established SETTING and its atmosphere');
          parts.push('- Integrate sensory details of the environment where appropriate');
        }
        if (context.hasPlot) {
          parts.push('- The scene serves the overarching PLOT');
          parts.push('- Keep the focus on the current storyline');
        }
        parts.push('');
      }

      return parts.join('\n');
    },
  },
};

export default draftsPromptsEn;
