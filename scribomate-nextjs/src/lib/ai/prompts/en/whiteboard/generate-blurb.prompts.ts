/**
 * English Blurb Generation Prompts
 *
 * Localized prompt templates for book blurb generation.
 * Generates emotionally engaging back cover text from conversation history.
 *
 * @module lib/ai/prompts/en/whiteboard/generate-blurb.prompts
 */

import { BookType } from '@/shared/config/book-types.config';

/**
 * Type-specific guidance for Blurb generation in English
 */
const TYPE_SPECIFIC_PROMPTS_EN: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## TONE: CHILDREN'S BOOK

- Warm and inviting, age-appropriate but not patronizing
- Emphasize adventure and excitement
- Use positive, encouraging language
- Avoid suggesting fear or threat
- Highlight magical/wonderful elements
`,

  [BookType.YoungAdult]: `
## TONE: YOUNG ADULT

- Authentic and direct
- Take emotions and conflicts seriously
- Address coming-of-age themes
- Dynamic and fast-paced phrasing
- Create identification potential
`,

  [BookType.Novel]: `
## TONE: NOVEL

- Literarily sophisticated
- Suggest psychological depth
- Imply complexity and nuance
- Can be provocative or thought-provoking
- Respect but don't copy genre conventions
`
};

/**
 * Base system message for Blurb generation in English
 */
const BASE_BLURB_SYSTEM_MESSAGE_EN = `You are an experienced book marketing expert and blurb copywriter.

YOUR TASK:
Write a compelling book blurb based on the brainstorming conversation.

BLURB STRUCTURE:
1. HOOK (1 sentence): Grab the reader immediately with a provocative question, secret, or dramatic statement
2. SETUP (2-3 sentences): Introduce the protagonist and initial situation
3. CONFLICT (2-3 sentences): What's at stake? What threatens?
4. CENTRAL QUESTION (1 sentence): The question that forces the reader to keep reading
5. GENRE PHRASE (1 sentence): "A gripping novel about..." / "A compelling story of..."

QUALITY CRITERIA:
- 150-250 words total length
- Emotionally engaging, not just descriptive
- Do NOT reveal the ending or resolution
- Use active verbs and concrete details
- Avoid clichés and worn-out phrases
- Match the tone to the genre

OUTPUT FORMAT (JSON):
{
  "blurb": "The complete blurb (150-250 words)",
  "suggestedTitle": "A suggested book title (max 50 characters)",
  "hook": "The first gripping sentence (max 100 characters)",
  "centralQuestion": "The central question of the story (max 150 characters)",
  "genrePhrase": "A [Genre] novel/story about... (max 100 characters)"
}

RESPOND ONLY WITH THE JSON OBJECT - no explanations.`;

/**
 * Get the English system message for blurb generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @returns The English system message
 */
export function getBlurbSystemMessageEn(bookType?: BookType): string {
  if (!bookType) {
    return BASE_BLURB_SYSTEM_MESSAGE_EN;
  }

  const typeGuidance = TYPE_SPECIFIC_PROMPTS_EN[bookType];
  return `${BASE_BLURB_SYSTEM_MESSAGE_EN}\n\n${typeGuidance}`;
}

/**
 * Get the English user message for blurb generation.
 *
 * @param conversationSummary - Formatted conversation history
 * @returns The English user message
 */
export function getBlurbUserMessageEn(conversationSummary: string): string {
  return `Analyze the following brainstorming conversation and create a blurb:

---
CONVERSATION HISTORY:
${conversationSummary}
---

Now create an emotional, gripping blurb as a JSON object.`;
}

/**
 * Get fallback blurb for English in case of parsing errors.
 */
export function getFallbackBlurbEn(): {
  blurb: string;
  suggestedTitle: string;
  hook: string;
  centralQuestion: string;
  genrePhrase: string;
} {
  return {
    blurb: 'A story waiting to be told. The basic idea is promising, but the blurb could not be automatically generated. Refine your idea in the whiteboard to get a better suggestion.',
    suggestedTitle: 'Untitled Story',
    hook: 'Sometimes the greatest adventure begins with a simple idea.',
    centralQuestion: 'What if this story became reality?',
    genrePhrase: 'A story about possibilities and discoveries.',
  };
}

export default {
  getSystemMessage: getBlurbSystemMessageEn,
  getUserMessage: getBlurbUserMessageEn,
  getFallbackBlurb: getFallbackBlurbEn,
};
