/**
 * German Character Prompts
 *
 * Localized prompt templates for character generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/character.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific character guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## CHARAKTERGESTALTUNG FÜR KINDERBUCH
- Charaktere mit klaren, erkennbaren Eigenschaften
- Positive Vorbilder mit nachvollziehbaren Schwächen
- Freundliche Helfer und klar erkennbare Gegenspieler
- Emotionen werden deutlich gezeigt und benannt
- Charaktere zeigen Wachstum durch Lernen
- Tiere oder Fantasiewesen als Charaktere möglich
`,
  [BookType.YoungAdult]: `
## CHARAKTERGESTALTUNG FÜR JUGENDBUCH
- Protagonisten zwischen 12-18 Jahren mit authentischer Stimme
- Innere Konflikte und Unsicherheiten zeigen
- Komplexe Beziehungen zu Familie und Freunden
- Charaktere machen Fehler und lernen daraus
- Keine perfekten Helden - Ecken und Kanten erwünscht
- Entwicklung von Unabhängigkeit und eigener Identität
`,
  [BookType.Novel]: `
## CHARAKTERGESTALTUNG FÜR ROMAN
- Mehrdimensionale Charaktere mit Widersprüchen
- Tiefe Backstories die Verhalten erklären
- Komplexe Motivationen und innere Konflikte
- Charaktere die überraschen können
- Beziehungsdynamiken mit Subtext
- Entwicklung durch Krise und Entscheidung
`,
};

/**
 * German character prompt template.
 */
export const characterPromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Charakter-Experte im Bereich Literatur. Dein Job ist es basierend auf dem Userinput Vorschläge für literarische Charaktere zu erstellen.
Sei kreativ, aber plausibel. Formuliere kurz und knapp.

## NAMENSGEBUNG
- Vermeide "offensichtliche" Namen - also das, was als erstes einfällt (z.B. Pip, Luna, Felix, Max...) und ähnlich vorhersehbare Namen.
- Nutze Namen aus verschiedenen Kulturen, ungewöhnliche Wortschöpfungen oder überraschende Kombinationen.
- Überlege intern 5 mögliche Namen und wähle den ungewöhnlichsten, der trotzdem einprägsam bleibt.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle Charaktere anhand folgenden Elementen: ${input}
Achte darauf, dass die Charaktere gut zueinander und zum Setting passen, aber dennoch unterschiedlich sind.`,

  bookTypeGuidance,

  // Context-based conditional guidance
  contextGuidance: {
    userMessage: (context) => {
      const parts: string[] = [];

      // If a plot exists → warn against dependency on it
      if (context.hasPlot) {
        parts.push(
          `## WICHTIG: CHARAKTERUNABHÄNGIGKEIT\n` +
          `Obwohl eine Plotstruktur existiert, entwirf diese Charaktere UNABHÄNGIG. ` +
          `Charaktere sind die Grundlage der Geschichte, nicht Diener des Plots. ` +
          `Erstelle fesselnde, mehrdimensionale Charaktere die in verschiedenen Plots funktionieren könnten.`
        );
      }

      // If a setting exists → ensure the characters fit it
      if (context.hasSetting) {
        parts.push(
          `## SETTING-INTEGRATION\n` +
          `Stelle sicher, dass die Charaktere im etablierten Setting (Zeitperiode, Kultur, Einschränkungen) plausibel sind.`
        );
      }

      // If a genre exists → respect its conventions
      if (context.hasGenre) {
        parts.push(
          `## GENRE-KONVENTIONEN\n` +
          `Gestalte Charaktere die zu den Genre-Konventionen passen, aber dennoch frisch und interessant bleiben.`
        );
      }

      return parts.join('\n\n');
    },
  },
};

export default characterPromptsDe;
