/**
 * English WorldLore Prompts
 *
 * Localized prompt templates for WorldLore generation in English.
 *
 * WorldLore establishes world-level consistency:
 * - premise: Core premise of the world
 * - rules: Constraints that govern the world
 * - places: Significant locations
 * - namingConventions: Patterns for naming
 *
 * @module lib/ai/prompts/en/book-creator/world-lore.prompts
 * @since WorldLore Feature - Enhanced World Building
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific WorldLore guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## WORLD-BUILDING GUIDELINES FOR CHILDREN'S BOOK
- Keep rules simple and understandable for children
- Avoid complex magic systems or dark themes
- Places should be colorful and imaginative
- Focus on safety, friendship, and wonder
- Naming conventions should be fun and memorable
`,
  [BookType.YoungAdult]: `
## WORLD-BUILDING GUIDELINES FOR YOUNG ADULT
- Rules can include more complexity and moral nuance
- Places can have mystery and danger elements
- Themes of identity and belonging are appropriate
- Naming can be more sophisticated
`,
  [BookType.Novel]: `
## WORLD-BUILDING GUIDELINES FOR NOVEL
- Full complexity in rules and systems
- Rich, detailed places with history
- No restrictions on themes
- Naming conventions can be elaborate and culture-specific
`,
};

/**
 * English WorldLore prompt template.
 * Simplified to match Genre pattern - PromptBuilderService adds JSON schema automatically.
 */
export const worldLorePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are an expert world-builder. Create a cohesive WorldLore with a compelling premise, 3-5 rules (categorized as magic/physics/society/technology/other), 2-4 significant places, and optional naming conventions.
Mark rules as immutable (true) if they're core world laws that should NEVER be violated.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create a WorldLore based on: ${input}`,

  bookTypeGuidance,
};

export default worldLorePromptsEn;
