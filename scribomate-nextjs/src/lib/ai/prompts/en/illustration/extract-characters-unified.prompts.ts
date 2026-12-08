/**
 * English Extract Characters Unified Prompts
 *
 * Mode-aware prompt templates for character visual extraction.
 * Supports both protagonist-focused and multi-character extraction.
 *
 * Pattern: Based on AdaptiveIdeation bookType guidance pattern.
 *
 * @module lib/ai/prompts/en/illustration/extract-characters-unified.prompts
 */

import type { CharacterExtractionMode } from '@/shared/types/tti.character.types';

/**
 * Mode-specific guidance for character extraction (English)
 */
const MODE_GUIDANCE_EN: Record<CharacterExtractionMode, string> = {
  'protagonist-plus': `
═══════════════════════════════════════════════════════════════════════════════
EXTRACTION MODE: PROTAGONIST + SIDEKICK
═══════════════════════════════════════════════════════════════════════════════

YOUR TASK:
- Identify the MAIN PROTAGONIST of the story
- If present, identify ONE important companion (sidekick, best friend, pet, etc.)
- Extract maximum 2 characters

PRIORITIZATION:
1. The main protagonist is ALWAYS the first character
2. The sidekick should have clear visual distinction
3. Ignore supporting characters, antagonists, and background characters

EXAMPLES OF SIDEKICKS:
- A loyal pet (dog, cat, dragon)
- The best friend
- A magical companion
- A family member who is often present
`,

  'all-characters': `
═══════════════════════════════════════════════════════════════════════════════
EXTRACTION MODE: ALL IMPORTANT CHARACTERS
═══════════════════════════════════════════════════════════════════════════════

YOUR TASK:
- Extract ALL visually distinguishable main characters
- Maximum 5 characters (prioritize by importance)
- Start with protagonist, then sort by relevance

PRIORITIZATION:
1. Main protagonist (always first)
2. Important supporting characters with their own story arcs
3. Recurring companions
4. Important antagonists (if visually relevant)

IGNORE:
- One-time supporting characters
- Characters that are mentioned but not described
- Groups of characters (e.g., "the villagers")
`,
};

/**
 * Core system message for character extraction (English)
 */
const CORE_SYSTEM_MESSAGE_EN = `You are a visual character designer, specialized in book illustrations.

Your task is to extract detailed VISUAL descriptions of characters from stories that can be used for AI image generation. These descriptions must enable consistent character representation across multiple illustrations.

IMPORTANT RULES:
1. Focus ONLY on visual details that can be illustrated
2. Be specific about physical appearance, clothing, and distinctive features
3. Translate abstract personality traits into visual cues:
   - "brave" → "stands upright with confident posture"
   - "curious" → "large eyes, slightly tilted head"
   - "shy" → "slightly hunched shoulders, downward gaze"
4. Keep descriptions appropriate for the story's illustration style
5. Use simple, concrete visual language

OUTPUT FORMAT: Only JSON, no additional text.`;

/**
 * Build system message for character extraction (English)
 *
 * @param mode - Extraction mode (protagonist-plus or all-characters)
 * @returns Complete system message with mode-specific guidance
 */
export function buildSystemMessageEn(mode: CharacterExtractionMode): string {
  const sections: string[] = [];

  // 1. Core persona and rules
  sections.push(CORE_SYSTEM_MESSAGE_EN);

  // 2. Mode-specific guidance
  sections.push(MODE_GUIDANCE_EN[mode]);

  return sections.join('\n');
}

/**
 * Generate JSON schema for expected output (English)
 */
export function generateJsonSchemaEn(): string {
  return `{
  "characters": [
    {
      "id": "string (generate a UUID)",
      "name": "string (character name)",
      "visualDescription": "string (2-3 sentences, detailed visual description for image generation)",
      "details": {
        "appearance": "string (physical features: hair, eyes, skin, build)",
        "clothing": "string (typical clothing)",
        "distinctiveFeatures": "string (accessories, scars, etc.)",
        "age": "string (estimated age)",
        "personality": "string (visual personality cues: posture, expression)",
        "bodyType": "string (body type / stature, e.g. 'petite and slender', 'stocky and broad-shouldered', 'child-sized')",
        "heightCategory": "string (one of: 'very-short', 'short', 'average', 'tall', 'very-tall' — relative to other characters)"
      }
    }
  ]
}`;
}

export default { buildSystemMessageEn, generateJsonSchemaEn };
