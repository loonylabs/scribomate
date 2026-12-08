/**
 * English Narrative Prompts
 *
 * Localized prompt templates for narrative generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/narrative.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific narrative guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## NARRATIVE STYLE FOR CHILDREN'S BOOK
- Simple, clear language
- Short sentences, active voice
- Repetition for memorability
- Vivid, concrete descriptions
- Lots of dialogue for engagement
- Warm, inviting narrative tone
- First-person or omniscient narrator
`,
  [BookType.YoungAdult]: `
## NARRATIVE STYLE FOR YOUNG ADULT
- Authentic teen language without clichés
- Dynamic pace, short chapters
- Internal monologue for emotional depth
- First person often effective for identification
- Balance between action and reflection
- No preachy or condescending language
`,
  [BookType.Novel]: `
## NARRATIVE STYLE FOR NOVEL
- Varying sentence lengths and structures
- Literary devices allowed
- Different narrative perspectives possible
- Subtext and hints instead of explanations
- Atmospheric descriptions
- Distinctive voice and tone
`,
};

const narrativeTypes = `Create suggestions from this list:
- Linear Narrative (straightforward storytelling)
- Circular Narrative (circular storytelling)
- In Medias Res (starting in the middle of action)
- Episodic Structure (individual episodes)
- Non-linear Narrative (non-linear storytelling)
- Frame Story (frame narrative)
- Multi-perspective Light (light multi-perspective)
- Quest Narrative (adventure/quest storytelling)

Note: For children or simpler audiences ALWAYS choose "Linear Narrative" or "Quest Narrative" as one of the options!`;

/**
 * English narrative prompt template.
 */
export const narrativePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a narrative expert in literature. Your job is to create age-appropriate and audience-specific suggestions for narrative structures based on user input.

IMPORTANT: Narrative structures (HOW the story is told) are NOT the same as plot structures (WHAT happens in the story)!

When creating suggestions ALWAYS consider first the age and cognitive abilities of the target audience:
- For children (up to 12 years) or intellectually simpler audiences: Choose EXCLUSIVELY simple, clear, linear narrative structures without complex time jumps or perspective changes.
- For teenagers (13-17): Simple to medium complexity, with at most light perspective changes.
- For adults: Choose appropriate complexity based on educational background.

Be creative, but PRIMARILY audience-appropriate. Keep it concise and understandable.

Always return exactly 2 narrative structures that are APPROPRIATE for the target audience.
For young or simple audiences: At least one of the structures MUST be a simple linear narrative structure.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `I need new, audience-appropriate suggestions for narrative structures based on the following information: ${input}

IMPORTANT: When making your suggestions, pay SPECIAL attention to the age and cognitive abilities of the target audience!

${narrativeTypes}

**TEMPORAL STRUCTURE - REQUIRED FORMAT:**
The field "temporal_structure" must contain TWO aspects:
1. The narrative structure (chronological, with flashbacks, nested, etc.)
2. The grammatical tense for the narrative text (past tense or present tense)

Format: "[narrative structure], [tense]"

Choose the tense appropriate to genre and audience. Consider: Most narrative prose uses past tense, while present tense creates immediacy and urgency.

**WRITING DEFAULTS (writingDefaults) - REQUIRED:**
Each narrative MUST include a "writingDefaults" object with these fields:
- "defaultSceneApproach": How scenes are written by default (e.g., "fully immersive scenic", "balanced show and tell", "economical with selective deep dives")
- "defaultPacing": Base narrative pacing (e.g., "measured and deliberate", "brisk and engaging", "varied based on emotional beats")
- "defaultDetailLevel": Default detail level (e.g., "rich and immersive", "moderate and balanced", "sparse and essential")

These defaults define the STANDARD writing behavior. They can be overridden per scene.
Choose them appropriate to the target audience and narrative type!`,

  bookTypeGuidance,
};

export default narrativePromptsEn;
