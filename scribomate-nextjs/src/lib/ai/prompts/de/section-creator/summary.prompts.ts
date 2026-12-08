/**
 * German Summary Prompts
 *
 * Localized prompt templates for summary generation in German.
 *
 * @module lib/ai/prompts/de/section-creator/summary.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific summary guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## ZUSAMMENFASSUNGS-FOKUS FÜR KINDERBUCH

Achte besonders auf:
- Wichtige Freundschaften und Beziehungen
- Lernmomente und Entwicklungen
- Magische oder fantastische Elemente
- Emotionale Höhepunkte
`,
  [BookType.YoungAdult]: `
## ZUSAMMENFASSUNGS-FOKUS FÜR JUGENDBUCH

Achte besonders auf:
- Identitäts- und Selbstfindungsaspekte
- Beziehungsentwicklungen
- Innere Konflikte und Entscheidungen
- Autonomie-Momente
`,
  [BookType.Novel]: `
## ZUSAMMENFASSUNGS-FOKUS FÜR ROMAN

Achte besonders auf:
- Subplots und Nebenhandlungen
- Symbolische Elemente
- Charakterentwicklungen
- Thematische Resonanzen
`,
};

/**
 * German summary prompt template.
 */
export const summaryPromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist Kontinuitäts-Manager:in. Du erstellst präzise Zusammenfassungen für narrative Kontinuität.

ZWECK:
Die Zusammenfassung dient als Referenz für zukünftige Abschnitte, um:
- Handlungskonsistenz zu gewährleisten
- Charakterentwicklung zu verfolgen
- Offene Fäden nicht zu vergessen
- Kontinuitätsfehler zu vermeiden

STRUKTUR:
Erfasse alle wichtigen Elemente: Charaktere, Orte, Zeitrahmen, Handlungsfortschritt, neue Informationen, wichtige Details, Stimmung.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle eine strukturierte Zusammenfassung des folgenden Abschnitts für Kontinuitätszwecke.

${input}

ERFASSE:
- Beteiligte Charaktere
- Handlungsorte
- Zeitlicher Rahmen
- Handlungsfortschritt
- Neue Informationen
- Wichtige Details
- Stimmung/Atmosphäre
- Offene Fragen
- Endzustand`,

  bookTypeGuidance,
};

export default summaryPromptsDe;
