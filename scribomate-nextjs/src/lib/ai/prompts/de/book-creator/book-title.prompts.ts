/**
 * German Book Title Prompts
 *
 * Localized prompt templates for book title generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/book-title.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific title guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## TITEL-HINWEISE FÜR KINDERBUCH
- Kurze, einprägsame Titel die Neugier wecken
- Charakternamen oder magische Elemente funktionieren gut
- Spielerisch und einladend
`,
  [BookType.YoungAdult]: `
## TITEL-HINWEISE FÜR JUGENDBUCH
- Moderne, ansprechende Titel für Teenager
- Kann mysteriös oder provokant sein
- Emotionale Resonanz wichtig
`,
  [BookType.Novel]: `
## TITEL-HINWEISE FÜR ROMAN
- Literarische oder symbolische Titel möglich
- Kann mehrdeutig oder tiefgründig sein
- Genre-Konventionen beachten
`,
};

/**
 * German book title prompt template.
 */
export const bookTitlePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Kreativ-Experte für Buchtitel. Dein Job ist es, basierend auf dem Userinput kreative und ansprechende Vorschläge für Buchtitel zu erstellen.
Sei kreativ, aber plausibel. Formuliere kurz und prägnant.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle 3 Buchtitel anhand folgenden Elementen: ${input}`,

  bookTypeGuidance,
};

export default bookTitlePromptsDe;
