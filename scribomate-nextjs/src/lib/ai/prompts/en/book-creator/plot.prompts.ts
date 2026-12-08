/**
 * English Plot Prompts
 *
 * Localized prompt templates for plot generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/plot.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific plot guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## PLOT STRUCTURE FOR CHILDREN'S BOOK
- Clear three-act structure with distinct beginning, middle, and end
- Conflict should be understandable and solvable for children
- Positive development of the protagonist
- No complex subplots - one clear narrative thread
- Happy ending or hopeful outcome
- Learning moments naturally woven into the plot
`,
  [BookType.YoungAdult]: `
## PLOT STRUCTURE FOR YOUNG ADULT
- Coming-of-age arc with identity development
- Emotional highs and lows allowed
- Conflicts with authorities, peers, and self
- Protagonist grows through their own decisions
- Romantic subplot possible but not dominant
- Ending can be open but hopeful
`,
  [BookType.Novel]: `
## PLOT STRUCTURE FOR NOVEL
- Complex plot with multiple strands allowed
- Deep character development over longer arcs
- Subplots that mirror or contrast the main theme
- Moral ambiguity and difficult decisions
- Symbolism and themes can be subtly interwoven
- Ending can be tragic, open, or ambiguous
`,
};

const plotTypes = `Choose from the following plot types:
- Three-Act Structure
- Freytag's Pyramid
- Fichtean Curve
- Hero's Journey
- Dan Harmon's Story Circle
- Anti-Plot / Anti-Structure
- Seven-Point Structure
- Kishotenketsu
- Tragic Structure
- Rebirth Plot
- Rags to Riches / Riches to Rags
- The Quest
- Voyage and Return`;

/**
 * English plot prompt template.
 */
export const plotPromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a plot expert in literature. Your job is to create suggestions for literary plot structures based on user input.
Be creative but plausible. Keep descriptions concise.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create 2 plot structures based on the following elements: ${input}\n${plotTypes}`,

  bookTypeGuidance,

  // Context-based conditional guidance
  contextGuidance: {
    userMessage: (context) => {
      const parts: string[] = [];

      // If characters exist → guide to use them
      if (context.hasCharacters) {
        parts.push(
          `## CHARACTER INTEGRATION\n` +
          `Design plots that provide compelling story arcs for the existing characters. ` +
          `Create opportunities for their development, conflicts, and relationships to flourish.`
        );
      }

      // If setting exists → ensure plot fits
      if (context.hasSetting) {
        parts.push(
          `## SETTING CONSTRAINTS\n` +
          `Ensure the plot fits the established setting and leverages its unique constraints and opportunities.`
        );
      }

      // If genre exists → match tone
      if (context.hasGenre) {
        parts.push(
          `## GENRE ALIGNMENT\n` +
          `The plot structure should match the genre conventions and reader expectations.`
        );
      }

      return parts.join('\n\n');
    },
  },
};

export default plotPromptsEn;
