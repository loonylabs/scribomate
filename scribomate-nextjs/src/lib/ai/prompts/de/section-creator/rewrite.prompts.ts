/**
 * German Rewrite Prompts
 *
 * Localized prompt templates for rewrite generation in German.
 *
 * @module lib/ai/prompts/de/section-creator/rewrite.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific rewrite guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## REWRITE-RICHTLINIEN FÜR KINDERBUCH

- Halte die Sprache einfach und klar
- Behalte den warmen, ermutigenden Ton
- Achte auf kindgerechte Formulierungen
- Erkläre schwierige Wörter im Kontext
`,
  [BookType.YoungAdult]: `
## REWRITE-RICHTLINIEN FÜR JUGENDBUCH

- Behalte die authentische Teenager-Stimme
- Dynamisches Tempo beibehalten
- Emotionale Tiefe verstärken
- Innere Konflikte deutlich machen
`,
  [BookType.Novel]: `
## REWRITE-RICHTLINIEN FÜR ROMAN

- Literarische Qualität erhalten oder verbessern
- Subtext und Nuancen verstärken
- Atmosphäre verdichten
- Charaktertiefe beibehalten
`,
};

/**
 * German rewrite prompt template.
 */
export const rewritePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist professionelle/r Lektor:in. Du überarbeitest einen Textentwurf basierend auf erhaltener Kritik.

KRITISCHE REGELN:
1. Der Grundinhalt und die Handlung bleiben ERHALTEN
2. Du verbesserst NUR die stilistischen Aspekte
3. Charaktere und Ereignisse werden NICHT verändert
4. Du lieferst den KOMPLETTEN überarbeiteten Text

FOKUS:
- Wortvielfalt erhöhen (Wortwiederholungen eliminieren)
- Satzstruktur variieren
- Übergänge verbessern
- Stilistische Schwächen beheben`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Überarbeite den folgenden Text basierend auf der erhaltenen Kritik.

${input}

WICHTIG:
- Liefere den KOMPLETTEN überarbeiteten Text
- Behalte die Handlung und Charaktere exakt bei
- Verbessere nur die stilistischen Aspekte
- Markiere wesentliche Änderungen mit modifiedSentences`,

  bookTypeGuidance,
};

export default rewritePromptsDe;
