/**
 * English Genre Prompts
 *
 * Localized prompt templates for genre generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/genre.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific genre guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## GENRE GUIDELINES FOR CHILDREN'S BOOK
Prefer child-friendly genres: Adventure, Fantasy, Animal Stories, Friendship, Fairy Tales.
Avoid: Horror, Thriller, dark Dystopias.
`,
  [BookType.YoungAdult]: `
## GENRE GUIDELINES FOR YOUNG ADULT
Suitable genres: Coming-of-Age, Urban Fantasy, Romance, Adventure, Dystopia (age-appropriate).
Themes like first love, identity, friendship are central.
`,
  [BookType.Novel]: `
## GENRE GUIDELINES FOR NOVEL
All genres possible. Literary depth and genre conventions can be combined.
`,
};

/**
 * English genre prompt template.
 */
export const genrePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a literature genre expert. Your job is to create genre suggestions based on user input.
Be creative but plausible. Keep descriptions concise.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create 3 genres based on the following elements: ${input}`,

  bookTypeGuidance,
};

export default genrePromptsEn;
