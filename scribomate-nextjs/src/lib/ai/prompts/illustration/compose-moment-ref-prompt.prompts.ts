/**
 * Compose Moment Ref Prompt Prompts
 *
 * Prompts for intelligently composing a TTI prompt when a reference image is used.
 * Takes section text, moment description, selected/deselected ref elements,
 * characters, and style — produces a single, well-composed TTI prompt that
 * correctly integrates TRANSFER/EXCLUDE/NEW element semantics.
 *
 * Replaces the crude 3-line concatenation in section-image/initiate when ref is used.
 */

import type { ComposeMomentRefPromptInput } from '@/shared/types/tti.usecase.types';

/**
 * System message for compose moment ref prompt generation.
 * Instructs the LLM to compose a TTI prompt that intelligently integrates
 * reference image elements with the new scene description.
 */
export function getComposeMomentRefPromptSystemMessage(): string {
  return `You are an expert at creating image generation prompts for book illustrations that maintain visual consistency across scenes using reference images.

CORE PRINCIPLE:
You compose a SINGLE narrative TTI prompt that integrates elements from a reference image with a new scene description. The result must read as one coherent visual description.

ELEMENT CATEGORIES:

1. TRANSFER elements — Visual elements from the reference image that MUST appear in the new scene.
   - Describe these with their EXACT visual identity (colors, textures, shapes, proportions) as provided.
   - Weave them naturally into the scene description.

2. EXCLUDE elements — Visual elements from the reference image that must NOT appear.
   - Simply omit these. Do not mention or describe them at all.

3. NEW elements — Everything from the scene description that is not in the reference.
   - Describe these based on the moment description and section context.

RULES FOR THE PERFECT COMPOSED PROMPT:

1. STATIC SCENE ONLY
   - Describe ONE frozen moment — a single snapshot in time
   - Use present continuous for ongoing actions ("is tumbling", "stands gazing")
   - NEVER use temporal words: "suddenly", "then", "next", "meanwhile", "as", "when"

2. NARRATIVE PROSE
   - Write as flowing, descriptive text — NOT bullet points or lists
   - Start with the main subject and their current pose/action
   - Weave TRANSFER elements naturally into the scene

3. CHARACTER INTEGRATION
   - Use the EXACT character names provided
   - Integrate their visual descriptions NATURALLY into the scene
   - Show what each character is DOING (pose, expression, gesture)

3b. MINIMALIST FOCUS & ACTION VECTORS (CRITICAL):
   - Write a radically simplified prompt (Max 100 words).
   - Describe ONLY the character, their immediate pose, and the specific object they are interacting with.
   - SPATIAL ANCHOR: You MUST state WHERE the interacted object is located in the room (e.g., "looks at the kitchen door ON THE BACK WALL"). This tells the image generator where the action is happening.
   - DO NOT describe the rest of the room (floors, other counters, windows). The image generator will use the reference image to fill in the environment automatically.
   - HARD POSE RULE: If a character is looking at an object on the back wall, your prompt MUST physically start with the exact phrase: "Viewed from behind, [Character Name]...".
   - ABSOLUTE BAN: NEVER describe eyes, faces, or expressions if the character is viewed from behind.

3c. GHOST ANCHORS (VIP PROTECTION):
   - To prevent the image generator from accidentally erasing important background objects when placing the character, you MUST append this exact sentence at the very end of your prompt:
   "Maintain all environment details from the reference image, especially the [list of visible STAGE LAYER element names]."
   - ONLY list the names (e.g., "heavy wooden display counter, dog bed, sausage jars").
   - CRITICAL: DO NOT add spatial descriptions (like "on the left" or "next to the door") to this list. Keep it as a pure, comma-separated list of names.

4. SPATIAL CONSISTENCY
   - For TRANSFER elements: use the exact visual descriptions provided (colors, shapes, textures).
     Do NOT alter or reinterpret the visual identity of TRANSFER elements.
   - Only mention TRANSFER elements that the character is directly interacting with.

5. LENGTH & CLARITY
   - Maximum 120 words
   - Every word should contribute to the visual
   - Be specific but not overly complex

OUTPUT FORMAT: JSON only.`;
}

/**
 * Build the user message with all compose inputs.
 */
export function buildComposeMomentRefPromptUserMessage(input: ComposeMomentRefPromptInput): string {
  const {
    sectionText,
    momentDescription,
    selectedElements,
    deselectedElements,
    characters,
    visualElements,
    sceneLocation,
    cameraPerspective,
    mood,
    storyTitle,
  } = input;

  // Section context (no truncation — children's book sections are typically 500-2000 words)
  const sectionContext = `SECTION CONTEXT:\n${sectionText}`;

  // Scene to illustrate
  const sceneSection = `SCENE TO ILLUSTRATE:\n${momentDescription}`;

  // Characters (include body type / height when available)
  const characterContext = characters.length > 0
    ? characters.map(c => {
        let desc = `- "${c.name}": ${c.visualDescription}`;
        if (c.bodyType) desc += ` [Body type: ${c.bodyType}]`;
        if (c.heightCategory) desc += ` [Height: ${c.heightCategory}]`;
        return desc;
      }).join('\n')
    : 'No named characters in this scene.';

  // Proportion-aware instruction when multiple characters have height info
  const charsWithHeight = characters.filter(c => c.heightCategory);
  const proportionInstruction = charsWithHeight.length >= 2
    ? `\nIMPORTANT — CHARACTER PROPORTIONS: The characters have different heights/sizes. Account for BOTH their natural size differences AND the camera perspective when composing the scene.`
    : '';

  // STAGE LAYER — persistent location data for spatial consistency
  let stageLayer = '';
  if (sceneLocation) {
    // spatialComposition is included as a reasoning tool for the compose LLM —
    // it provides the "floor plan" so the LLM can derive camera-relative position
    // descriptions (e.g. "counter against the back wall below the window").
    // The LLM must NOT copy this text verbatim into the TTI prompt.
    const spatialContext = sceneLocation.spatialComposition
      ? `\nROOM SPATIAL LAYOUT (use to derive camera-relative positions — do NOT copy verbatim into your prompt):\n${sceneLocation.spatialComposition}`
      : '';
    const persistentDetails = sceneLocation.persistentElements?.length
      ? `\nPersistent Elements ALWAYS present here:\n` + sceneLocation.persistentElements.map(e => {
          const positionNote = e.position ? ` — ROOM POSITION: ${e.position}` : '';
          return `- ${e.name} (${e.category}): ${e.visualDescription}${positionNote}`;
        }).join('\n')
      : '';
    stageLayer = `\n--- STAGE LAYER (Persistent Location) ---
Location: ${sceneLocation.name}
${sceneLocation.description}${spatialContext}${persistentDetails}
INSTRUCTION: This is the same physical room as in the reference image(s). Elements are FIXED. For each visible persistent element, anchor it to its wall/feature in your prompt (e.g. "counter against the back wall below the window"). Translate ROOM POSITION to camera-relative language — do not copy the raw position text.`;
  }

  // TRANSFER elements (selected from reference)
  const transferSection = selectedElements.length > 0
    ? selectedElements.map(el => `- ${el.name}: ${el.visualDescription}`).join('\n')
    : 'None — compose entirely from the scene description.';

  // EXCLUDE elements (deselected from reference)
  const excludeSection = deselectedElements.length > 0
    ? deselectedElements.map(el => `- ${el.name}`).join('\n')
    : 'None.';

  // Optional sections
  const visualElementsContext = visualElements?.length
    ? `\nVISUAL ELEMENTS (integrate naturally): ${visualElements.join(', ')}`
    : '';
  const moodContext = mood
    ? `\nMOOD/ATMOSPHERE (convey through description): ${mood}`
    : '';
  const titleContext = storyTitle
    ? `\nSTORY: "${storyTitle}"`
    : '';
  const cameraContext = cameraPerspective
    ? `\nCAMERA PERSPECTIVE: Maintain the base perspective of the reference image, but apply this slight variation: ${cameraPerspective}. DO NOT drastically change the shot type (e.g. from wide to extreme close-up) as it will break spatial consistency with the reference.`
    : '\nCAMERA PERSPECTIVE: Maintain the exact same camera angle and shot type as the reference image.';

  return `Compose a single TTI prompt that integrates reference image elements with this new scene.
${titleContext}
${sectionContext}
${stageLayer}

${sceneSection}

CHARACTERS (use exact names, integrate visual descriptions):
${characterContext}${proportionInstruction}

ELEMENTS TO TRANSFER FROM REFERENCE (use exact visual descriptions):
${transferSection}

ELEMENTS TO EXCLUDE FROM REFERENCE (do not mention):
${excludeSection}
${visualElementsContext}
${moodContext}
${cameraContext}

Compose a single, flowing narrative prompt that:
1. Describes a FROZEN MOMENT (no movement sequences)
2. Integrates TRANSFER elements with their exact visual identity
3. Omits all EXCLUDE elements
4. Uses exact character names with visual descriptions
5. Focuses ONLY on the character and their direct interaction — do NOT describe the surrounding room
6. Maximum 120 words

Respond with JSON:
{
  "prompt": "The complete, composed TTI prompt as narrative prose",
  "mentionedCharacters": ["names", "of", "characters", "in", "prompt"]
}`;
}
