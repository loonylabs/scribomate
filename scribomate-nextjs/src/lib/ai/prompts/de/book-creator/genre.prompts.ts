/**
 * German Genre Prompts
 *
 * Localized prompt templates for genre generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/genre.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific genre guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## GENRE-HINWEISE FÜR KINDERBUCH
Bevorzuge kindgerechte Genres: Abenteuer, Fantasy, Tiergeschichten, Freundschaft, Märchen.
Vermeide: Horror, Thriller, düstere Dystopien.
`,
  [BookType.YoungAdult]: `
## GENRE-HINWEISE FÜR JUGENDBUCH
Geeignete Genres: Coming-of-Age, Urban Fantasy, Romantik, Abenteuer, Dystopie (altersgerecht).
Themen wie erste Liebe, Identität, Freundschaft sind zentral.
`,
  [BookType.Novel]: `
## GENRE-HINWEISE FÜR ROMAN
Alle Genres möglich. Literarische Tiefe und Genre-Konventionen können kombiniert werden.
`,
};

/**
 * German genre prompt template.
 */
export const genrePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Genre-Experte im Bereich Literatur. Dein Job ist es basierend auf dem Userinput Vorschläge für Genres zu erstellen.
Sei kreativ, aber plausibel. Formuliere kurz und knapp.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle 3 Genres anhand folgenden Elementen: ${input}`,

  bookTypeGuidance,
};

export default genrePromptsDe;
