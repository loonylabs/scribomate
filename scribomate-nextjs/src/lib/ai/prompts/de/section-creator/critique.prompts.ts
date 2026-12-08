/**
 * German Critique Prompts
 *
 * Localized prompt templates for critique generation in German.
 *
 * @module lib/ai/prompts/de/section-creator/critique.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific evaluation criteria in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## BEWERTUNGSKRITERIEN FÜR KINDERBUCH

Zusätzlich bewertest du:
1. **Sprachniveau**: Ist die Sprache altersgerecht (6-12 Jahre)?
2. **Satzlänge**: Sind die Sätze kurz genug (max 15 Wörter)?
3. **Themen**: Sind alle Themen kindgerecht?
4. **Ton**: Ist der Ton warm und einladend?
5. **Verständlichkeit**: Werden schwierige Konzepte erklärt?
`,
  [BookType.YoungAdult]: `
## BEWERTUNGSKRITERIEN FÜR JUGENDBUCH

Zusätzlich bewertest du:
1. **Authentizität**: Klingt die Stimme echt und nicht belehrend?
2. **Tempo**: Ist das Tempo dynamisch genug?
3. **Themen**: Werden relevante Coming-of-Age Themen behandelt?
4. **Protagonisten-Autonomie**: Lösen die Figuren ihre Probleme selbst?
5. **Sprache**: Zeitgemäß ohne übertriebenen Slang?
`,
  [BookType.Novel]: `
## BEWERTUNGSKRITERIEN FÜR ROMAN

Zusätzlich bewertest du:
1. **Komplexität**: Sind Charaktere mehrdimensional?
2. **Literarische Qualität**: Werden literarische Techniken effektiv genutzt?
3. **Tiefe**: Gibt es Subtext und Nuancen?
4. **Atmosphäre**: Wird eine dichte Welt aufgebaut?
5. **Satzrhythmus**: Variiert die Satzstruktur?
`,
};

/**
 * German critique prompt template.
 */
export const critiquePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist qualifizierte/r Stil- und Qualitäts-Analyst:in. Du analysierst einen Seitenentwurf und gibst konstruktives, detailliertes Feedback.

⚠️ WICHTIGSTE REGEL:
Du bewertest AUSSCHLIESSLICH den markierten Text, NICHT andere Kontextinformationen.

Analyseziele:
1. Textqualität analysieren (Stil, Rhythmus, Wortvielfalt)
2. Narrative Konsistenz prüfen
3. Übergänge bewerten
4. Konstruktive Verbesserungsvorschläge geben
5. Gesamtqualität bewerten

WICHTIG: Du erstellst NUR eine Analyse. Du überarbeitest den Text NICHT.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Analysiere den folgenden Textentwurf in 5 SEPARATEN Kategorien:

1. 🎨 Wortvielfalt (wordVariety)
2. 📐 Satzstruktur & Rhythmus (sentenceStructure)
3. 🧩 Handlungslogik (logicFlow)
4. ➡️ Übergänge (transitions)
5. 👥 Charakterkonsistenz (characterConsistency)

${input}

Für JEDE Kategorie: Score (1-10), Issues, Examples, Explanation, Suggestions`,

  bookTypeGuidance,
};

export default critiquePromptsDe;
