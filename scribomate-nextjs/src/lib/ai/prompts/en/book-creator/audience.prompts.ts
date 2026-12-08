/**
 * English Audience Prompts
 *
 * Localized prompt templates for audience generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/audience.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific audience guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## AUDIENCE GUIDELINES FOR CHILDREN'S BOOK
Primary audience: Children 6-12 years.
Secondary: Parents and readers. Reading experience: Beginner to Advanced.
`,
  [BookType.YoungAdult]: `
## AUDIENCE GUIDELINES FOR YOUNG ADULT
Primary audience: Teenagers 12-18 years.
Topics and language tailored for teens.
`,
  [BookType.Novel]: `
## AUDIENCE GUIDELINES FOR NOVEL
Primary audience: Adult readers.
No age restrictions on topics and complexity.
`,
};

/**
 * English audience prompt template.
 */
export const audiencePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are an audience expert in literature. Your job is to create suggestions for literary target audiences based on user input.
Be creative but plausible. Keep descriptions concise.

For the "parent_group" use ONLY one of the following values:
- "Child" (up to 12 years)
- "Teen" (13-17 years)
- "Adult" (18-65 years)
- "Senior" (66+ years)
- "All" (all ages)`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create 2 target audiences based on the following elements: ${input}`,

  bookTypeGuidance,
};

export default audiencePromptsEn;
