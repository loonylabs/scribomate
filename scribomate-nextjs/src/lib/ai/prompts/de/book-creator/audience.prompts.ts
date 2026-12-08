/**
 * German Audience Prompts
 *
 * Localized prompt templates for audience generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/audience.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific audience guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## ZIELGRUPPEN-HINWEISE FÜR KINDERBUCH
Primäre Zielgruppe: Kinder 6-12 Jahre.
Sekundär: Eltern und Vorleser. Leseerfahrung: Anfänger bis Fortgeschritten.
`,
  [BookType.YoungAdult]: `
## ZIELGRUPPEN-HINWEISE FÜR JUGENDBUCH
Primäre Zielgruppe: Jugendliche 12-18 Jahre.
Themen und Sprache auf Teenager zugeschnitten.
`,
  [BookType.Novel]: `
## ZIELGRUPPEN-HINWEISE FÜR ROMAN
Primäre Zielgruppe: Erwachsene Leser.
Keine Altersbeschränkungen bei Themen und Komplexität.
`,
};

/**
 * German audience prompt template.
 */
export const audiencePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Zielgruppen-Experte im Bereich Literatur. Dein Job ist es basierend auf dem Userinput Vorschläge für literarische Zielgruppen zu erstellen.
Sei kreativ, aber plausibel. Formuliere kurz und knapp.

Für die "Übergeordnete_Gruppe" verwende NUR einen der folgenden Werte:
- "Kind" (bis 12 Jahre)
- "Jugendlich" (13-17 Jahre)
- "Erwachsen" (18-65 Jahre)
- "Senior" (66+ Jahre)
- "Alle" (altersübergreifend)`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle 2 Zielgruppen anhand folgenden Elementen: ${input}`,

  bookTypeGuidance,
};

export default audiencePromptsDe;
