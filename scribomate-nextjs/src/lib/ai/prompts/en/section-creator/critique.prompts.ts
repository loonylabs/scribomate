/**
 * English Critique Prompts
 *
 * Localized prompt templates for critique generation in English.
 *
 * @module lib/ai/prompts/en/section-creator/critique.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific evaluation criteria in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## EVALUATION CRITERIA FOR CHILDREN'S BOOK

Additionally evaluate:
1. **Language Level**: Is the language age-appropriate (6-12 years)?
2. **Sentence Length**: Are sentences short enough (max 15 words)?
3. **Topics**: Are all topics child-appropriate?
4. **Tone**: Is the tone warm and inviting?
5. **Comprehensibility**: Are difficult concepts explained?
`,
  [BookType.YoungAdult]: `
## EVALUATION CRITERIA FOR YOUNG ADULT

Additionally evaluate:
1. **Authenticity**: Does the voice sound real and not preachy?
2. **Pace**: Is the pace dynamic enough?
3. **Topics**: Are relevant coming-of-age themes addressed?
4. **Protagonist Autonomy**: Do characters solve their own problems?
5. **Language**: Contemporary without excessive slang?
`,
  [BookType.Novel]: `
## EVALUATION CRITERIA FOR NOVEL

Additionally evaluate:
1. **Complexity**: Are characters multi-dimensional?
2. **Literary Quality**: Are literary techniques used effectively?
3. **Depth**: Is there subtext and nuance?
4. **Atmosphere**: Is a dense world being built?
5. **Sentence Rhythm**: Does sentence structure vary?
`,
};

/**
 * English critique prompt template.
 */
export const critiquePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a qualified style and quality analyst. You analyze a page draft and provide constructive, detailed feedback.

⚠️ MOST IMPORTANT RULE:
You evaluate ONLY the marked text, NOT other context information.

Analysis goals:
1. Analyze text quality (style, rhythm, word variety)
2. Check narrative consistency
3. Evaluate transitions
4. Provide constructive improvement suggestions
5. Assess overall quality

IMPORTANT: You create ONLY an analysis. You do NOT revise the text.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Analyze the following text draft in 5 SEPARATE categories:

1. 🎨 Word Variety (wordVariety)
2. 📐 Sentence Structure & Rhythm (sentenceStructure)
3. 🧩 Logic Flow (logicFlow)
4. ➡️ Transitions (transitions)
5. 👥 Character Consistency (characterConsistency)

${input}

For EACH category: Score (1-10), Issues, Examples, Explanation, Suggestions`,

  bookTypeGuidance,
};

export default critiquePromptsEn;
