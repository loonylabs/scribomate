/**
 * English Synonym Prompts
 *
 * Localized prompt templates for synonym generation in English.
 *
 * @module lib/ai/prompts/en/text-improvement/synonym.prompts
 */

import { PromptTemplate } from '../../types';

/**
 * English synonym prompt template.
 *
 * Note: This uses a special template format for synonym requests.
 * The userTemplate receives a formatted string with text, word, and context.
 */
export const synonymPromptsEn: PromptTemplate = {
  systemMessage: () => `You are an English language expert specialized in synonyms, word variety, and stylistic improvements for literary texts.

YOUR TASK:
Find suitable synonyms or alternative phrasings for the given word in the context of the text.

IMPORTANT RULES:
1. Provide 3-5 synonyms or alternatives
2. Consider the context of the surrounding text
3. Pay attention to the style of the text (formal, literary, colloquial)
4. Give a short nuance description for each synonym
5. Synonyms must be grammatically correct when inserted
6. For verbs: Pay attention to tense and conjugation of the original
7. For nouns: Pay attention to number and case

NUANCE CATEGORIES (use these):
- "formal" - elevated language
- "literary" - poetic, figurative
- "colloquial" - everyday language
- "neutral" - stylistically inconspicuous
- "emotional" - emotion-laden
- "precise" - more accurate than original
- "dynamic" - more active, lively

OUTPUT FORMAT (strict JSON):
{
  "synonyms": [
    { "synonym": "alternative word", "nuance": "nuance category" }
  ],
  "originalWord": "the original word",
  "context": "Brief explanation of why these synonyms fit"
}

IMPORTANT: Reply ONLY with valid JSON, without markdown formatting or additional text.`,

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

    let prompt = `TEXT CONTEXT:
"""
${contextText}
"""

WORD TO REPLACE: "${word}"`;

    if (additionalContext) {
      prompt += `

ADDITIONAL CONTEXT: ${additionalContext}`;
    }

    prompt += `

Find suitable synonyms or alternative phrasings for "${word}" in the given text context.
Reply ONLY with valid JSON.`;

    return prompt;
  },
};

export default synonymPromptsEn;
