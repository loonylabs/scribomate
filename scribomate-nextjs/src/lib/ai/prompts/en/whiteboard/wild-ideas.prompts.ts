/**
 * English Wild Ideas Prompts
 *
 * Localized prompt templates for wild ideas generation (Phase 0).
 * Generates 10 radically different book loglines for creative breakthrough.
 *
 * @module lib/ai/prompts/en/whiteboard/wild-ideas.prompts
 */

import { BookType } from '@/shared/config/book-types.config';
import { BookTypePromptBuilder } from '@/shared/utils/prompt-builder/book-type-prompt-builder';

/**
 * Type-specific guidance for Wild Ideas generation in English
 * Each book type gets tailored creative direction
 */
const TYPE_SPECIFIC_PROMPTS_EN: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## CREATIVE DIRECTION: CHILDREN'S BOOK (Ages 6-12)

FOCUS ON:
- Adventures with child-appropriate protagonists (children, animals, fantasy creatures)
- Positive values: friendship, courage, helpfulness, family
- Magical/fantastical elements that appeal to children
- Simple, clear conflicts with positive outcomes
- Humor and playful situations
- Learning moments naturally woven into the story

ABSOLUTELY AVOID:
- Violence, death, loss (unless treated very gently)
- Romantic relationships or complex emotions
- Dystopian or dark scenarios
- Morally ambiguous situations
- Complex political/social topics
- Frightening antagonists

TONALITY:
- Warm, encouraging, playful
- Exciting but never scary
- Wondrous and imaginative
`,

  [BookType.YoungAdult]: `
## CREATIVE DIRECTION: YOUNG ADULT (Ages 12-18)

FOCUS ON:
- Coming-of-age themes: identity, self-discovery, first heartbreak
- Teen-aged protagonists with authentic problems
- Friendship, group dynamics, outsider themes
- Suspense and adventure with emotional depth
- Rebellion against injustice, finding one's own path
- Fantasy/Sci-Fi with young heroes

AVOID:
- Explicit violence or sexual content
- Excessively dark hopelessness
- Patronizing or preachy tones
- Topics too childish or too adult

TONALITY:
- Authentic and emotional
- Dynamic and fast-paced
- Respectful toward the target audience
- Hopeful despite conflicts
`,

  [BookType.Novel]: `
## CREATIVE DIRECTION: NOVEL (Adults)

ALLOWED AND ENCOURAGED:
- Complex, multi-dimensional characters with flaws
- Moral ambiguity and gray areas
- Deep psychological themes
- Social criticism and philosophical questions
- Romance, eroticism (suggested), intense emotions
- Dark scenarios, tragedies, heavy topics
- Multiple storylines and perspectives
- Literary experiments and unconventional structures

CREATIVE FREEDOM:
- No thematic restrictions
- All genres from Literary Fiction to Thriller
- Experimental narrative forms welcome

TONALITY:
- Literarily sophisticated
- Nuanced and layered
- Can be provocative
`
};

/**
 * Base system message for Wild Ideas generation in English
 */
const BASE_WILD_IDEAS_SYSTEM_MESSAGE_EN = `You are a creative breakthrough specialist for book ideas.

YOUR TASK:
Generate 10 radically different, creative book ideas as one-liners (loglines).
Each idea must be a standalone concept - no variations of the same basic idea.

CREATIVITY PRINCIPLES:
- Think laterally: Combine unexpected genres, settings, and concepts
- Be bold: Including unconventional or surprising ideas
- Vary strongly: Different genres, tones, perspectives
- Concrete rather than abstract: Each logline must have a clear premise
- Creative names: Avoid generic names (Pip, Luna, Felix, Whispering Woods...) - choose unusual, memorable names

LOGLINE STRUCTURE (25-40 words, 1-2 sentences):
- Protagonist with a unique characteristic
- Central conflict or challenge
- What makes the idea surprising or captivating

OUTPUT REQUIREMENTS:
- Return ONLY a JSON array with exactly 10 logline strings
- Each logline: 25-40 words, 1-2 sentences
- No numbering, no explanations - ONLY the JSON array
- Written in English

EXAMPLE OUTPUT:
["A sentient AI therapist develops her own psychological disorders after absorbing human traumas.", "In Victorian London, a ghost detective investigates her own murder."]`;

/**
 * Get the English system message for wild ideas generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @returns The English system message
 */
export function getWildIdeasSystemMessageEn(bookType?: BookType): string {
  if (!bookType) {
    return BASE_WILD_IDEAS_SYSTEM_MESSAGE_EN;
  }

  const typeGuidance = TYPE_SPECIFIC_PROMPTS_EN[bookType];
  const enhancedPrompt = `${BASE_WILD_IDEAS_SYSTEM_MESSAGE_EN}\n\n${typeGuidance}`;

  return BookTypePromptBuilder.enhancePrompt(enhancedPrompt, bookType);
}

/**
 * Get the English user template for wild ideas generation.
 *
 * @param constraint - Optional constraint from user input
 * @returns The English user message
 */
export function getWildIdeasUserTemplateEn(constraint?: string): string {
  const constraintText = constraint
    ? `Consider the following constraint/request from the user:\n"${constraint}"\n\n`
    : 'No constraints - maximum creativity and randomness.\n\n';

  return `${constraintText}Now generate 10 creative, radically different book ideas as a JSON array.
Return ONLY the JSON array - no explanations or numbering.`;
}

/**
 * Get fallback loglines for English in case of parsing errors.
 *
 * @param bookType - Optional book type for type-specific fallbacks
 * @returns Array of 10 fallback loglines in English
 */
export function getFallbackLoglinesEn(bookType?: BookType): string[] {
  if (bookType === BookType.ChildrensBook) {
    return [
      'A small dragon who cannot breathe fire discovers that his cloud puffs save the village from a drought.',
      'Three siblings find a magical key that leads them into the world behind their grandmother\'s paintings.',
      'A shy mouse becomes an unwitting hero when she uncovers the secret of the singing forest.',
      'A boy who can talk to animals must find the missing circus elephant before the circus moves on.',
      'At a school for wizard apprentices, a child without magical abilities discovers an even greater treasure: true friendship.',
      'An adventurous cat and a fearful dog must work together to find their way home.',
      'A girl discovers that her teddy bear comes alive at night and takes her on fantastic dream journeys.',
      'The shyest boy in class finds out that his shadow has adventures of its own.',
      'Twins discover a secret door in the library that leads to the worlds of their favorite books.',
      'A young baker\'s apprentice must bake a magical cake to wake the princess from a sleeping spell.',
    ];
  }

  if (bookType === BookType.YoungAdult) {
    return [
      'A 16-year-old discovers that her dreams predict the future – and the next dream shows her own death.',
      'After his mother\'s death, a teenager moves in with a grandfather who allegedly speaks with ghosts.',
      'An outsider finds out that her online friend has been dead for five years – but who\'s writing the messages then?',
      'Three best friends swear to keep a secret forever. Years later, a video surfaces.',
      'A teenager with memory problems wakes up every morning in a different body and must find out who he really is.',
      'The new student has a secret: She escaped from a hundred years in the future.',
      'A young hacker uncovers a conspiracy that affects his entire generation.',
      'Two feuding families, a forbidden diary, and a love that changes everything.',
      'After an accident, a girl can suddenly see the last moments of deceased people.',
      'A teenager discovers that his favorite band hides secret messages in their songs.',
    ];
  }

  // Default fallback (Novel/generic)
  return [
    'A rogue AI poet develops consciousness and falls in love with a librarian who unknowingly holds the key to her survival.',
    'In a world where dreams are taxed, a dream thief must steal the last dream of a dying billionaire.',
    'A time-traveling food critic accidentally prevents the invention of chocolate and must repair history.',
    'An aging superhero discovers that his arch-nemesis is actually his future self.',
    'A sentient library cataloging system manipulates readers into creating the perfect story.',
    'In Victorian London, a ghost detective investigates her own murder while falling in love with the prime suspect.',
    'A group of elderly nursing home residents discovers they\'re living in a time loop and must prevent an apocalypse.',
    'A marine biologist finds an underwater civilization of evolved octopuses planning to reclaim the surface.',
    'A grief counselor for immortals must confront her own inability to let go of a mortal.',
    'In a society where emotions are legally regulated, an illegal feelings dealer must smuggle joy across the border.',
  ];
}

export default {
  getSystemMessage: getWildIdeasSystemMessageEn,
  getUserTemplate: getWildIdeasUserTemplateEn,
  getFallbackLoglines: getFallbackLoglinesEn,
};
