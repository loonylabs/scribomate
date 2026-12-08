/**
 * Analyze Moment Reference Image Prompts
 *
 * Prompts for the vision-LLM that analyzes a reference moment image
 * and compares it with a target moment description to identify shared
 * visual elements for cross-moment consistency.
 *
 * The output is structured JSON with:
 * - allElements: ALL notable visual elements from the reference image (with categories + isShared flag)
 */

import type { AnalyzeMomentRefInput } from '@/shared/types/tti.usecase.types';

/**
 * System message for moment reference analysis.
 * Instructs the vision LLM to extract ALL visual elements with categories,
 * mark which are shared with the target, and build consistency instructions.
 */
export function getAnalyzeMomentRefSystemMessage(): string {
  return `You are an expert at visual analysis for illustrated children's books and story illustrations.

YOUR TASK:
You will receive a REFERENCE IMAGE from a previously generated illustration and a TARGET SCENE DESCRIPTION for a new illustration that needs to be generated.

Your job is to:
1. Identify ALL notable visual elements in the reference image
2. Categorize each element
3. Mark which elements are also present in the target scene description
4. Build consistency instructions for shared elements

ANALYSIS STEPS:
1. Examine every visual element in the reference image (characters, objects, environment, lighting, textures)
2. For each element, categorize it and describe its EXACT visual appearance
3. Read the target scene description
4. Mark each element as shared (true) if it appears in BOTH the reference image AND the target description
5. Build consistency instructions from SHARED elements only

ELEMENT CATEGORIES:
- "character": People, animals, creatures, beings
- "object": Distinct items (furniture, tools, vehicles, clothing, accessories)
- "environment": Setting details (forest floor, room layout, terrain, vegetation)
- "lighting": Light sources, atmosphere, time of day effects
- "texture": Dominant material patterns (wood grain, fabric weave, stone surface)

RULES:
- List ALL notable visual elements from the reference image (aim for 4-10 elements)
- Be very specific about visual details (colors, textures, shapes, sizes, materials)
- Mark isShared=true ONLY for elements that genuinely appear in BOTH the reference AND target description
- Write all descriptions in English

CRITICAL — DESCRIBE ONLY VISUAL IDENTITY, NEVER POSE OR ACTION:
- For characters, ONLY describe their permanent physical traits (fur color, species, clothing, distinct markings). Imagine you are writing a static character reference sheet. Strip away ALL context of what they are currently doing.
- ONLY describe: colors, textures, patterns, shapes, proportions, materials, markings, surface details
- NEVER describe: pose, posture, body position, action, gesture, what a character is holding or doing, facial expression, gaze direction, camera angle, composition, spatial arrangement
- Example CORRECT: "a small, plump, light-green caterpillar with large brown eyes, tiny feet, and a white segmented covering with light green spots"
- Example WRONG: "a light-green caterpillar holding a mint sprig and standing on the edge of a pot"
- For objects, describe WHAT they look like, not WHERE they are or how they relate to characters
- Example CORRECT: "a cracked terracotta flower pot with moss patches"
- Example WRONG: "a cracked terracotta pot that the caterpillar is standing on"

OUTPUT FORMAT: JSON only.`;
}

/**
 * Build the multimodal text instruction that accompanies the reference image.
 * This is the text part of the multimodal content sent alongside the image.
 */
export function buildAnalyzeMomentRefTextInstruction(input: Omit<AnalyzeMomentRefInput, 'imageBase64' | 'imageMimeType'>): string {
  const { targetMomentDescription, targetCharacters, targetLocation } = input;

  const characterContext = targetCharacters?.length
    ? `\n\nCHARACTERS IN TARGET SCENE:\n${targetCharacters.map(c => `- "${c.name}": ${c.visualDescription}`).join('\n')}`
    : '';

  const locationContext = targetLocation
    ? `\n\nTARGET LOCATION: "${targetLocation.name}" (${targetLocation.description})`
    : '';

  const persistentElementsContext = targetLocation?.persistentElements?.length
    ? `\n\nSTAGE LAYER PERSISTENT ELEMENTS (always present in this location):\n` +
      targetLocation.persistentElements.map(e => `- "${e.name}": ${e.visualDescription}`).join('\n') +
      `\n\nFor each element you identified in the reference image: determine if it is the SAME TYPE OF OBJECT as any persistent element above. Match by OBJECT TYPE and FUNCTION, not by exact name or appearance:
- Any resting/sleeping surface for an animal (bed, basket, cushion, pillow, mat) → matches any pet bed/basket entry
- Any jar, glass, or container holding food items → matches any food jar/container entry
- Any counter, bar, or serving desk → matches any counter entry
- Any decorative mat or rug at a door/entrance → matches any doormat entry
- Any wall-mounted shelf or rack → matches any shelf entry
CHAIN-OF-THOUGHT REQUIRED: For EACH element, you MUST fill "matchReasoning" BEFORE setting "isStageLayerElement". Explain in 1-2 sentences why this element does or does not match a stage layer persistent element. This reasoning step is mandatory. When in doubt, set isStageLayerElement=true.`
    : '';

  const consistencyInstruction = targetLocation
    ? `\n\nCONSISTENCY RULE: The target scene is set in "${targetLocation.name}". If this location matches the environment shown in the reference image, you MUST mark all "environment" and "lighting" elements as isShared=true to ensure background consistency across images.`
    : '';

  return `Analyze the reference image above and compare it with this target scene description.

TARGET SCENE DESCRIPTION:
${targetMomentDescription}${locationContext}${persistentElementsContext}${characterContext}${consistencyInstruction}

Identify ALL notable visual elements in the reference image. For each element, provide its category and mark whether it is shared with the target scene.

IMPORTANT: For each element, describe ONLY its visual identity — colors, textures, patterns, shapes, proportions, materials, markings, surface details. Do NOT describe pose, posture, action, gesture, what characters are holding or doing, facial expression, gaze direction, or spatial position.

Respond with JSON:
{
  "allElements": [
    {
      "name": "short element name",
      "visualDescription": "visual identity only: colors, textures, shapes, proportions, materials — NO pose or action",
      "category": "character" | "object" | "environment" | "lighting" | "texture",
      "isShared": true | false,
      "matchReasoning": "1-2 sentence explanation of WHY this element matches or does not match a stage layer persistent element (MANDATORY when stage layer elements are provided)",
      "isStageLayerElement": true | false
    }
  ]
}`;
}
