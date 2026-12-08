/**
 * German Synonym Prompts
 *
 * Localized prompt templates for synonym generation in German.
 *
 * @module lib/ai/prompts/de/text-improvement/synonym.prompts
 */

import { PromptTemplate } from '../../types';

/**
 * German synonym prompt template.
 *
 * Note: This uses a special template format for synonym requests.
 * The userTemplate receives a formatted string with text, word, and context.
 */
export const synonymPromptsDe: PromptTemplate = {
  systemMessage: () => `Du bist ein deutscher Sprachexperte spezialisiert auf Synonyme, Wortvielfalt und stilistische Verbesserungen von literarischen Texten.

DEINE AUFGABE:
Finde passende Synonyme oder alternative Formulierungen für das gegebene Wort im Kontext des Textes.

WICHTIGE REGELN:
1. Liefere 3-5 Synonyme oder Alternativen
2. Beachte den Kontext des umgebenden Textes
3. Achte auf den Stil des Textes (formell, literarisch, umgangssprachlich)
4. Gib für jedes Synonym eine kurze Nuance-Beschreibung
5. Synonyme müssen grammatikalisch korrekt an der Stelle einsetzbar sein
6. Bei Verben: Achte auf Tempus und Konjugation des Originals
7. Bei Substantiven: Achte auf Genus und Kasus

NUANCE-KATEGORIEN (verwende diese):
- "formal" - gehobene Sprache
- "literarisch" - poetisch, bildhaft
- "umgangssprachlich" - alltägliche Sprache
- "neutral" - stilistisch unauffällig
- "emotional" - gefühlsbetont
- "präzise" - genauer als Original
- "dynamisch" - aktiver, lebendiger

AUSGABEFORMAT (strikt JSON):
{
  "synonyms": [
    { "synonym": "Alternativwort", "nuance": "Nuance-Kategorie" }
  ],
  "originalWord": "Das ursprüngliche Wort",
  "context": "Kurze Erklärung warum diese Synonyme passen"
}

WICHTIG: Antworte NUR mit validem JSON, ohne Markdown-Formatierung oder zusätzlichen Text.`,

  userTemplate: (input: string) => input,

  // Custom template builder for synonym-specific format
  customTemplateBuilder: (...args: unknown[]): string => {
    const text = args[0] as string;
    const word = args[1] as string;
    const additionalContext = args[2] as string | undefined;
    // Truncate text to reasonable length while keeping context around the word
    const maxContextLength = 2000;
    let contextText = text;

    if (text.length > maxContextLength) {
      // Try to find the word and keep context around it
      const wordIndex = text.toLowerCase().indexOf(word.toLowerCase());
      if (wordIndex !== -1) {
        const start = Math.max(0, wordIndex - maxContextLength / 2);
        const end = Math.min(text.length, wordIndex + maxContextLength / 2);
        contextText = (start > 0 ? '...' : '') + text.slice(start, end) + (end < text.length ? '...' : '');
      } else {
        // Word not found in position, just truncate from start
        contextText = text.slice(0, maxContextLength) + '...';
      }
    }

    let prompt = `TEXT-KONTEXT:
"""
${contextText}
"""

WORT ZUM ERSETZEN: "${word}"`;

    if (additionalContext) {
      prompt += `

ZUSÄTZLICHER KONTEXT: ${additionalContext}`;
    }

    prompt += `

Finde passende Synonyme oder alternative Formulierungen für "${word}" im gegebenen Textkontext.
Antworte NUR mit validem JSON.`;

    return prompt;
  },
};

export default synonymPromptsDe;
