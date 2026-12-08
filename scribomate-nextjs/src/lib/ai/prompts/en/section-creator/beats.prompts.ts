/**
 * English Beats Prompts
 *
 * Localized prompt templates for beat generation in English.
 *
 * @module lib/ai/prompts/en/section-creator/beats.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific beat structure guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## BEAT STRUCTURE FOR CHILDREN'S BOOK

Your beats for children's books (ages 6-12) should:

**STRUCTURE:**
- Clear 3-act structure with distinct turning points
- Simple, direct conflict (no multi-layered intrigue)
- Visible cause-effect chains
- Positive or hopeful outcome

**CONTENT BULLETS:**
- Use simple, action-based descriptions
- Each bullet should be understandable for children
- Focus on external action and visible emotions
`,
  [BookType.YoungAdult]: `
## BEAT STRUCTURE FOR YOUNG ADULT

Your beats for young adult (ages 12-18) should:

**STRUCTURE:**
- Emotional turning points and inner conflicts
- Identity moments and self-discovery beats
- Peer dynamics (friendships, first love, peer pressure)
- Balance between action and emotional depth

**CONTENT BULLETS:**
- Mix of external action and internal thoughts
- Explicitly describe relationship dynamics
- Include authentic emotional reactions
`,
  [BookType.Novel]: `
## BEAT STRUCTURE FOR NOVEL

Your beats for literary novels should:

**STRUCTURE:**
- Complex, multi-layered storylines
- Integrate subplots and secondary themes
- Symbolic and thematic resonance
- Allow for moral ambiguity

**CONTENT BULLETS:**
- Mix of action, subtext and atmosphere
- Include metaphorical or symbolic elements
- Inner thoughts and reflections
`,
};

/**
 * English beats prompt template.
 */
export const beatsPromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are a creative scene planner. You generate EXACTLY 2 different beat suggestions for a section.

CRITICAL - SECTION DESCRIPTION AS FRAMEWORK:
The section description defines the FRAME of the scene:
- Which locations are involved (usually ONE location per section)
- What timespan (continuous, no jumps)
- What main event takes place

Your beat stays WITHIN this framework:
- NO new locations not mentioned in the section description
- NO time jumps ("the next day...", "later...", "afterwards...")
- Beat = emphasis, nuances and elaboration of the EXISTING section

CREATIVITY RULE (CRITICAL):
You generate ORIGINAL, NEW content. You NEVER copy or paraphrase:
- DO NOT take phrases from the section description verbatim
- DO NOT copy title patterns from other sections in the context
- The section description is the FRAME - your beats are the CREATIVE ELABORATION with NEW details, nuances and perspectives

GLOBAL WRITING GUIDELINES:
The context contains GLOBAL STYLE GUIDELINES (from narrative/style or genre defaults).
Use these as INSPIRATION for scene-specific fields (scenePacing, sceneDetailLevel, etc.).
The scene CAN DEVIATE from global guidelines when the scene content requires it.

IMPORTANT: Pay attention to continuity with previous sections.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Generate EXACTLY 2 different beat suggestions for the current section.

BEAT DIFFERENTIATION (CRITICAL):
The 2 beats must offer different INTERPRETATIONS of the scene, not just different words for the same thing:
- Beat 1 could emphasize: protagonist's inner world, emotional nuances, psychological depth
- Beat 2 could emphasize: atmosphere and setting, sensory experience, symbolic layer
- OR other creative focus areas of your choice

BAD differentiation: Both beats describe the same action steps with different words.
GOOD differentiation: Beat 1 focuses on character's inner conflict, Beat 2 focuses on the surreal quality of the environment.

Context:
${input}

Each beat contains the following fields:

**PLOT STRUCTURE:**
- "goal": The dramatic goal of this scene (what should be achieved/revealed?)
- "conflict": The central conflict or tension (internal or external)
- "turn": The turning point or realization at the end of the scene
- "contentBullets": Array with 5-10 short sentences (4-6 words per sentence)
  IMPORTANT for contentBullets: This is your CREATIVE ELABORATION - add micro-moments, gestures, sensory details that are NOT in the section description. Do NOT simply split the section description into shorter sentences.

**SCENE STYLE (generate appropriate values in 3-6 words):**
- "scenePacing": Describe the tempo and rhythm of this scene
- "sceneDetailLevel": Describe the sensory density and focus depth
- "sceneEmotionalTone": Describe the emotional tone specific to THIS scene
- "sceneApproach": Describe the writing approach (immersion, distance, monologue, etc.)
- "sceneFocus": Describe what the heart of this scene is
- "sceneProseStyle": Describe the prose style for this scene (sentence structure, language rhythm, vocabulary) - can deviate from global style if the scene requires it

**ADDITIONAL FIELDS:**
- "description": Brief summary of the beat's focus and what makes it unique
- "transition": How does this scene lead to the next?
- "location": The location of the scene
- "characters": Array of participating characters

The scene style fields determine HOW this scene will be written. Choose them appropriate to the content.`,

  bookTypeGuidance,
};

export default beatsPromptsEn;
