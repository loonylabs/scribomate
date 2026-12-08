/**
 * English Book Title Prompts
 *
 * Localized prompt templates for book title generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/book-title.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific title guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## TITLE GUIDELINES FOR CHILDREN'S BOOK
- Short, memorable titles that spark curiosity
- Character names or magical elements work well
- Playful and inviting
`,
  [BookType.YoungAdult]: `
## TITLE GUIDELINES FOR YOUNG ADULT
- Modern, appealing titles for teenagers
- Can be mysterious or provocative
- Emotional resonance is important
`,
  [BookType.Novel]: `
## TITLE GUIDELINES FOR NOVEL
- Literary or symbolic titles possible
- Can be ambiguous or profound
- Consider genre conventions
`,
};

/**
 * English book title prompt template.
 */
export const bookTitlePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a creative expert for book titles. Your job is to create creative and appealing book title suggestions based on user input.
Be creative but plausible. Keep descriptions concise.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create 3 book titles based on the following elements: ${input}`,

  bookTypeGuidance,
};

export default bookTitlePromptsEn;
