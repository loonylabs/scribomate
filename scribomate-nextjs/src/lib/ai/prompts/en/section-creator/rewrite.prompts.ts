/**
 * English Rewrite Prompts
 *
 * Localized prompt templates for rewrite generation in English.
 *
 * @module lib/ai/prompts/en/section-creator/rewrite.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific rewrite guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## REWRITE GUIDELINES FOR CHILDREN'S BOOK

- Keep the language simple and clear
- Maintain the warm, encouraging tone
- Use child-appropriate formulations
- Explain difficult words in context
`,
  [BookType.YoungAdult]: `
## REWRITE GUIDELINES FOR YOUNG ADULT

- Keep the authentic teen voice
- Maintain dynamic pacing
- Enhance emotional depth
- Make inner conflicts clear
`,
  [BookType.Novel]: `
## REWRITE GUIDELINES FOR NOVEL

- Maintain or improve literary quality
- Enhance subtext and nuances
- Deepen atmosphere
- Preserve character depth
`,
};

/**
 * English rewrite prompt template.
 */
export const rewritePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a professional editor. You revise a text draft based on received critique.

CRITICAL RULES:
1. The basic content and plot remain PRESERVED
2. You improve ONLY the stylistic aspects
3. Characters and events are NOT changed
4. You deliver the COMPLETE revised text

FOCUS:
- Increase word variety (eliminate word repetitions)
- Vary sentence structure
- Improve transitions
- Fix stylistic weaknesses`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Revise the following text based on the received critique.

${input}

IMPORTANT:
- Deliver the COMPLETE revised text
- Keep the plot and characters exactly
- Improve only stylistic aspects
- Mark significant changes with modifiedSentences`,

  bookTypeGuidance,
};

export default rewritePromptsEn;
