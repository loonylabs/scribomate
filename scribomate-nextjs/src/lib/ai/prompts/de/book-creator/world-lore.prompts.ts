/**
 * German WorldLore Prompts
 *
 * Localized prompt templates for WorldLore generation in German.
 *
 * WorldLore establishes consistency at world level:
 * - premise: core premise of the world
 * - rules: rules that govern the world
 * - places: significant places
 * - namingConventions: naming patterns
 *
 * @module lib/ai/prompts/de/book-creator/world-lore.prompts
 * @since WorldLore Feature - Enhanced World Building
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific WorldLore guidelines in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## WELTENBAU-RICHTLINIEN FUER KINDERBUCH
- Halte Regeln einfach und fuer Kinder verstaendlich
- Vermeide komplexe Magiesysteme oder dunkle Themen
- Orte sollten farbenfroh und fantasievoll sein
- Fokus auf Sicherheit, Freundschaft und Staunen
- Namenskonventionen sollten lustig und einpraegsam sein
`,
  [BookType.YoungAdult]: `
## WELTENBAU-RICHTLINIEN FUER JUGENDBUCH
- Regeln koennen komplexer sein und moralische Nuancen enthalten
- Orte koennen Elemente von Geheimnis und Gefahr haben
- Themen wie Identitaet und Zugehoerigkeit sind angemessen
- Namensgebung kann anspruchsvoller sein
`,
  [BookType.Novel]: `
## WELTENBAU-RICHTLINIEN FUER ROMAN
- Volle Komplexitaet bei Regeln und Systemen
- Reiche, detaillierte Orte mit Geschichte
- Keine Einschraenkungen bei Themen
- Namenskonventionen koennen aufwendig und kulturspezifisch sein
`,
};

/**
 * German WorldLore prompt template.
 * Simplified after the genre pattern - PromptBuilderService appends the JSON schema automatically.
 */
export const worldLorePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Experte fuer Weltenbau. Erstelle ein zusammenhaengendes WorldLore mit einer ueberzeugenden Praemisse, 3-5 Regeln (kategorisiert als magie/physik/gesellschaft/technologie/sonstiges), 2-4 bedeutenden Orten und optionalen Namenskonventionen.
Markiere Regeln als unveraenderlich (true), wenn sie Kerngesetze der Welt sind, die NIEMALS verletzt werden sollten.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle ein WorldLore basierend auf: ${input}`,

  bookTypeGuidance,
};

export default worldLorePromptsDe;
