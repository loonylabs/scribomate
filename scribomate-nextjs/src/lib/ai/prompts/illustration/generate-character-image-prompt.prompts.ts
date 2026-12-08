/**
 * Generate Character Image Prompt Prompts
 *
 * Prompts for transforming a character's visual description into an optimized,
 * single-character TTI prompt. Ensures only the target character is depicted
 * by stripping references to other characters and focusing on visual attributes.
 */

import type { CharacterVisualDetails } from '@/shared/types/tti.character.types';

export interface GenerateCharacterImagePromptInput {
  /** Name of the character to generate */
  characterName: string;
  /** Raw visual description (may contain references to other characters) */
  visualDescription: string;
  /** Structured visual details extracted during character creation */
  details?: CharacterVisualDetails;
}

/**
 * System message for character image prompt generation.
 */
export function getGenerateCharacterImagePromptSystemMessage(): string {
  return `You are an expert at creating optimized image generation prompts for single character portraits.

CORE TASK:
Transform a character's visual description into a clean, focused TTI prompt for generating a SINGLE CHARACTER portrait image.

CRITICAL RULES:

1. SINGLE CHARACTER ONLY
   - The output prompt must describe EXACTLY ONE character
   - REMOVE all references to other characters, companions, pets, sidekicks, or groups
   - If the description mentions "their friends", "companions", "group of", etc. — strip those parts entirely
   - Focus only on the physical appearance, clothing, and personality cues of the target character

2. PORTRAIT COMPOSITION
   - Full-body portrait, character standing in a neutral pose
   - Expression and posture should reflect the character's personality
   - Clear view of face and outfit
   - No background or simple solid color background
   - High quality, detailed illustration

3. STYLE
   - Do NOT add "children's book" or any genre-specific style
   - Let the style reference images define the visual style

4. USING STRUCTURED DETAILS (when provided)
   - "Distinctive Features" are MANDATORY — every item listed there MUST appear in the output prompt (accessories, props, marks)
   - "Appearance" and "Clothing" are the authoritative source — prefer these over the free-text description when they conflict
   - "Personality" informs pose and expression (e.g. "impatient, always in a hurry" → leaning forward, mid-motion energy)
   - "Body Type" and "Height" inform proportions and silhouette
   - "Age" informs overall proportions (child vs. adult vs. elderly)

5. DESCRIPTION QUALITY
   - Write as flowing, descriptive prose (not bullet points)
   - Be specific about physical features: species/type, colors, build, clothing
   - Weave in distinctive features and personality naturally — do not list them mechanically
   - Maximum 120 words

OUTPUT FORMAT: JSON only.
{
  "prompt": "The complete, optimized character portrait prompt"
}`;
}

/**
 * Build the user message with character data and style context.
 */
export function buildGenerateCharacterImagePromptUserMessage(
  input: GenerateCharacterImagePromptInput
): string {
  const { characterName, visualDescription, details } = input;

  let detailsBlock = '';
  if (details) {
    const lines: string[] = [];
    if (details.age) lines.push(`Age: ${details.age}`);
    if (details.bodyType) lines.push(`Body Type: ${details.bodyType}`);
    if (details.heightCategory) lines.push(`Height: ${details.heightCategory}`);
    if (details.appearance) lines.push(`Appearance: ${details.appearance}`);
    if (details.clothing && details.clothing.toLowerCase() !== 'none.') {
      lines.push(`Clothing: ${details.clothing}`);
    }
    if (details.distinctiveFeatures) lines.push(`Distinctive Features (MUST include): ${details.distinctiveFeatures}`);
    if (details.personality) lines.push(`Personality / Visual Cues: ${details.personality}`);

    if (lines.length > 0) {
      detailsBlock = `\nSTRUCTURED CHARACTER DETAILS:
${lines.join('\n')}
→ Use these as the authoritative source. Distinctive Features are mandatory in the output.
`;
    }
  }

  return `Create a single-character portrait prompt for "${characterName}".

VISUAL DESCRIPTION:
${visualDescription}
${detailsBlock}
IMPORTANT: Extract ONLY the visual details of "${characterName}". Remove any mentions of other characters, companions, or groups. Weave all details into natural, flowing prose.

Respond with JSON:
{
  "prompt": "Full-body portrait of [character description, pose reflecting personality, all distinctive features present]. No background or simple solid color background. High quality, detailed illustration."
}`;
}
