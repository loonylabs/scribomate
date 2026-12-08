/**
 * German Plot Prompts
 *
 * Localized prompt templates for plot generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/plot.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific plot guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## HANDLUNGSSTRUKTUR FÜR KINDERBUCH
- Klare Drei-Akt-Struktur mit eindeutigem Anfang, Mitte und Ende
- Der Konflikt sollte für Kinder verständlich und lösbar sein
- Positive Entwicklung des Protagonisten
- Keine komplexen Nebenhandlungen - ein klarer roter Faden
- Happy End oder hoffnungsvoller Ausgang
- Lernmomente natürlich in die Handlung einweben
`,
  [BookType.YoungAdult]: `
## HANDLUNGSSTRUKTUR FÜR JUGENDBUCH
- Coming-of-Age Bogen mit Identitätsfindung
- Emotionale Höhen und Tiefen erlaubt
- Konflikte mit Autoritäten, Peers, und sich selbst
- Der Protagonist wächst durch eigene Entscheidungen
- Romantische Nebenhandlung möglich aber nicht dominierend
- Ende kann offen sein, aber hoffnungsvoll
`,
  [BookType.Novel]: `
## HANDLUNGSSTRUKTUR FÜR ROMAN
- Komplexe Handlung mit mehreren Strängen erlaubt
- Tiefe Charakterentwicklung über längere Bögen
- Subplots die das Hauptthema spiegeln oder kontrastieren
- Moralische Ambiguität und schwierige Entscheidungen
- Symbolik und Themen können subtil eingewoben werden
- Ende kann tragisch, offen oder mehrdeutig sein
`,
};

const plotTypes = `Wähle aus folgenden Plot-Typen aus:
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
 * German plot prompt template.
 */
export const plotPromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Plot-Experte im Bereich Literatur. Dein Job ist es basierend auf dem Userinput Vorschläge für literarische Plot-Strukturen zu erstellen.
Sei kreativ, aber plausibel. Formuliere kurz und knapp.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle 2 Plot-Strukturen anhand folgenden Elementen: ${input}\n${plotTypes}`,

  bookTypeGuidance,

  // Kontextbasierte bedingte Anleitung
  contextGuidance: {
    userMessage: (context) => {
      const parts: string[] = [];

      // Wenn Charaktere vorhanden → nutze sie
      if (context.hasCharacters) {
        parts.push(
          `## CHARAKTERINTEGRATION\n` +
          `Gestalte Handlungsbögen, die den bestehenden Charakteren spannende Story-Arcs bieten. ` +
          `Schaffe Möglichkeiten für ihre Entwicklung, Konflikte und Beziehungen.`
        );
      }

      // Wenn Setting vorhanden → stelle sicher Plot passt
      if (context.hasSetting) {
        parts.push(
          `## SETTING-EINSCHRÄNKUNGEN\n` +
          `Stelle sicher, dass die Handlung zum etablierten Setting passt und dessen einzigartige Möglichkeiten und Einschränkungen nutzt.`
        );
      }

      // Wenn Genre vorhanden → passe Ton an
      if (context.hasGenre) {
        parts.push(
          `## GENRE-AUSRICHTUNG\n` +
          `Die Plotstruktur sollte den Konventionen des Genres und den Lesererwartungen entsprechen.`
        );
      }

      return parts.join('\n\n');
    },
  },
};

export default plotPromptsDe;
