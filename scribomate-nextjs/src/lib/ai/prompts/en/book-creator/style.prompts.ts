/**
 * English Style Prompts
 *
 * Localized prompt templates for style/voice generation in English.
 *
 * @module lib/ai/prompts/en/book-creator/style.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific style guidance in English.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## WRITING STYLE FOR CHILDREN'S BOOK
- Simple, clear vocabulary appropriate for the age group
- Short, rhythmic sentences that are easy to read aloud
- Warm, engaging tone that invites participation
- Vivid, concrete imagery (avoid abstractions)
- Playful language with sound patterns and repetition
- Gentle humor and wonder
- Description density: moderate to sparse
`,
  [BookType.YoungAdult]: `
## WRITING STYLE FOR YOUNG ADULT
- Contemporary, authentic voice without condescension
- Emotional intensity and honesty
- Balance between accessible and sophisticated vocabulary
- Dynamic sentence variety to match emotional beats
- Direct, immediate prose style
- Can include darker tones if genre-appropriate
- Description density: moderate
`,
  [BookType.Novel]: `
## WRITING STYLE FOR NOVEL
- Full range of stylistic choices available
- Literary techniques welcomed (metaphor, symbolism, subtext)
- Sophisticated vocabulary options
- Complex sentence structures when appropriate
- Distinctive authorial voice
- Genre-appropriate tone variations
- Description density: as needed for the story
`,
};

/**
 * Available prose styles for reference.
 */
const proseStyleOptions = `
PROSE STYLES:
- Literary: Rich, layered language with attention to rhythm and imagery
- Commercial: Clear, accessible prose focused on story momentum
- Minimalist: Sparse, direct writing (think Hemingway)
- Lyrical: Poetic, rhythmic prose with musical qualities
- Conversational: Natural, relaxed voice as if talking to the reader

EMOTIONAL TONES (select 1-3):
- Dark & Brooding
- Hopeful & Uplifting
- Humorous & Witty
- Tense & Suspenseful
- Melancholic & Wistful
- Whimsical & Playful
- Gritty & Realistic
- Romantic & Sensual

SENTENCE STRUCTURE:
- Varied: Mixed lengths and structures
- Short & Punchy: Staccato rhythm
- Long & Flowing: Complex, winding sentences
- Fragmented: Broken, stylized patterns

VOCABULARY LEVEL:
- Simple: Common words, accessible
- Moderate: Some variety and precision
- Rich: Diverse, precise vocabulary
- Specialized: Genre/period specific

DIALOGUE STYLE:
- Naturalistic: True to life speech patterns
- Stylized: Heightened, distinctive voices
- Minimal: Sparse, subtext-heavy
- Witty: Clever exchanges and banter

DESCRIPTION DENSITY:
- Sparse: Only essentials, reader fills gaps
- Moderate: Balanced detail and pace
- Rich: Detailed, immersive world-building
- Lush: Extensive sensory detail`;

/**
 * English style prompt template.
 */
export const stylePromptsEn: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `You are an expert in writing styles and literary voices. Your job is to create detailed, actionable style descriptions that will guide the AI in generating consistent, distinctive prose.

IMPORTANT: Style/Voice defines HOW the story sounds and feels. This is separate from Narrative (WHO tells the story) and Plot (WHAT happens).

When creating style suggestions, consider:
- The target audience's reading level and preferences
- The genre conventions and expectations
- How the style supports the emotional journey
- Practical, implementable stylistic choices

The style should be:
1. DISTINCTIVE - A clear, recognizable voice
2. CONSISTENT - Applicable throughout the entire work
3. APPROPRIATE - Matching audience, genre, and tone
4. ACTIONABLE - Specific enough for AI to implement

Always return exactly 2 style options that offer meaningful variety while staying appropriate for the project.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Create 2 distinctive writing style suggestions based on the following information: ${input}

Consider all available options:

${proseStyleOptions}

**EMOTIONAL DEFAULTS (emotionalDefaults) - REQUIRED:**
Each style MUST include an "emotionalDefaults" object with these fields:
- "defaultEmotionalRange": The emotional spectrum the style typically inhabits (e.g., "nuanced and restrained", "full dramatic range", "warm with occasional melancholy")
- "proseConstraints": Stylistic things to avoid (e.g., "purple prose, clichés, on-the-nose dialogue"). No sentence/paragraph length rules here!
- "toneGuardrails": Emotional boundaries and consistency rules (e.g., "maintain hope even in dark moments", "allow full darkness when story requires")

These defaults define the EMOTIONAL FRAMEWORK of the prose. They can be overridden per scene.

Return styles that are different from each other but both appropriate for this project.
One could be more literary/distinctive, the other more accessible/commercial.`,

  bookTypeGuidance,
};

export default stylePromptsEn;
