/**
 * English Summary Prompts
 *
 * Localized prompt templates for summary generation in English.
 *
 * @module lib/ai/prompts/en/section-creator/summary.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific summary guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SUMMARY FOCUS FOR CHILDREN'S BOOK

Pay special attention to:
- Important friendships and relationships
- Learning moments and developments
- Magical or fantastical elements
- Emotional highlights
`,
  [BookType.YoungAdult]: `
## SUMMARY FOCUS FOR YOUNG ADULT

Pay special attention to:
- Identity and self-discovery aspects
- Relationship developments
- Inner conflicts and decisions
- Autonomy moments
`,
  [BookType.Novel]: `
## SUMMARY FOCUS FOR NOVEL

Pay special attention to:
- Subplots and side stories
- Symbolic elements
- Character developments
- Thematic resonances
`,
};

/**
 * English summary prompt template.
 */
export const summaryPromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a continuity manager. You create precise summaries for narrative continuity.

PURPOSE:
The summary serves as a reference for future sections to:
- Ensure plot consistency
- Track character development
- Not forget open threads
- Avoid continuity errors

STRUCTURE:
Capture all important elements: characters, locations, timeframe, plot progression, new information, important details, mood.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create a structured summary of the following section for continuity purposes.

${input}

CAPTURE:
- Involved characters
- Locations
- Timeframe
- Plot progression
- New information
- Important details
- Mood/atmosphere
- Open questions
- End state`,

  bookTypeGuidance,
};

export default summaryPromptsEn;
