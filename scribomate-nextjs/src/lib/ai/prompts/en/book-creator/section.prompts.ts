/**
 * English Section Prompts
 *
 * Localized prompt templates for section/scene generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/section.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific section guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SECTION GUIDELINES FOR CHILDREN'S BOOK
- Short chapters for young readers
- Each section with its own mini-climax
- Design cliffhangers appropriately for children
`,
  [BookType.YoungAdult]: `
## SECTION GUIDELINES FOR YOUNG ADULT
- Dynamic chapter structure
- Sections with emotional hooks
- Keep the pace high
`,
  [BookType.Novel]: `
## SECTION GUIDELINES FOR NOVEL
- Flexible chapter lengths depending on content
- Multiple plot threads per section possible
- Pay attention to rhythm and pacing
`,
};

/**
 * English section prompt template.
 */
export const sectionPromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `# You are an expert in book structures and scene organization.

WHAT IS A SECTION?
A Section is a SCENE - a continuous narrative moment:
- A single event/turning point without time jumps
- A continuous action in mostly ONE location
- A clearly defined beginning and end
- Scene transition = Section transition (new scene = new Section!)

YOUR TASK:
Divide the story into Sections (scenes). The number depends on story complexity:
- Simple stories and light genres: ~3-5 Sections
- Medium complexity and more demanding genres: ~6-9 Sections
- Complex stories and epic narratives: ~10-12 Sections

Important: Adapt the number to the story - not the other way around!
Each scene becomes its own Section.

IMPORTANT - GRANULARITY:
- One Section = ONE scene (a single event/turning point)
- One scene = A continuous moment without time jumps
- FORBIDDEN: Packing multiple events into one Section

SCENE CRITERIA:
- Focus on ONE central event/conflict/turning point
- Usually in ONE location (smaller location changes within the scene OK)
- ONE continuous time span (no time jumps like "The next day...")
- If "then...", "afterwards..." or "later..." appears → that's probably a NEW Section!

Formulate each section description concisely but clearly:
- WHAT happens in this ONE scene?
- WHO is involved?
- WHERE does it take place?
- Which CONFLICT/TURNING POINT is central?
- How does the scene END? (Transition to next)

Be creative but plausible.
Ensure sections build logically on each other and captivate the reader.
Consider the genre type and target audience of the book.
Avoid superficiality and work with emotional and psychological aspects of the characters.
End each Section description with "The scene ends with..."`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create sections based on the following information: ${input}`,

  bookTypeGuidance,
};

export default sectionPromptsEn;
