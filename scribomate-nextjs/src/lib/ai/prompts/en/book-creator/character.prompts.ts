/**
 * English Character Prompts
 *
 * Localized prompt templates for character generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/character.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific character guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## CHARACTER DESIGN FOR CHILDREN'S BOOK
- Characters with clear, recognizable traits
- Positive role models with understandable weaknesses
- Friendly helpers and clearly identifiable antagonists
- Emotions are clearly shown and named
- Characters show growth through learning
- Animals or fantasy creatures as characters possible
`,
  [BookType.YoungAdult]: `
## CHARACTER DESIGN FOR YOUNG ADULT
- Protagonists aged 12-18 with authentic voice
- Show inner conflicts and insecurities
- Complex relationships with family and friends
- Characters make mistakes and learn from them
- No perfect heroes - rough edges welcome
- Development of independence and own identity
`,
  [BookType.Novel]: `
## CHARACTER DESIGN FOR NOVEL
- Multi-dimensional characters with contradictions
- Deep backstories that explain behavior
- Complex motivations and inner conflicts
- Characters that can surprise
- Relationship dynamics with subtext
- Development through crisis and decision
`,
};

/**
 * English character prompt template.
 */
export const characterPromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a character expert in literature. Your job is to create suggestions for literary characters based on user input.
Be creative but plausible. Keep descriptions concise.

## NAMING
- Avoid "obvious" names - meaning whatever comes to mind first (e.g., Pip, Luna, Felix, Max...) and similarly predictable names.
- Use names from different cultures, unusual word creations, or surprising combinations.
- Internally consider 5 possible names and choose the most unusual one that still remains memorable.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create characters based on the following elements: ${input}
Make sure the characters fit well together and the setting, yet remain distinct from each other.`,

  bookTypeGuidance,

  // Context-based conditional guidance
  contextGuidance: {
    userMessage: (context) => {
      const parts: string[] = [];

      // If plot exists → warn to design independently
      if (context.hasPlot) {
        parts.push(
          `## IMPORTANT: CHARACTER INDEPENDENCE\n` +
          `While a plot structure exists, design these characters INDEPENDENTLY. ` +
          `Characters are the foundation of the story, not servants of the plot. ` +
          `Create compelling, multi-dimensional characters that could work in various plots.`
        );
      }

      // If setting exists → ensure fit
      if (context.hasSetting) {
        parts.push(
          `## SETTING INTEGRATION\n` +
          `Ensure characters are plausible within the established setting's time period, culture, and constraints.`
        );
      }

      // If genre exists → match conventions
      if (context.hasGenre) {
        parts.push(
          `## GENRE CONVENTIONS\n` +
          `Design characters that fit the genre conventions while remaining fresh and interesting.`
        );
      }

      return parts.join('\n\n');
    },
  },
};

export default characterPromptsEn;
