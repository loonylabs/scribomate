/**
 * Generate Moment Image Prompt Prompts
 *
 * Prompts for transforming extracted moment data into optimized, narrative TTI prompts.
 * The output is a high-quality prompt following TTI best practices:
 * - Narrative prose (not bullet points)
 * - Static scene description (frozen moment, no movement sequences)
 * - Character descriptions woven naturally into the scene
 * - Style and atmosphere integrated into the description
 */

import type { GenerateMomentImagePromptInput } from '@/shared/types/tti.usecase.types';

/**
 * System message for moment image prompt generation.
 * Based on research from Google Gemini, Vertex AI, and TTI best practices.
 */
export function getGenerateMomentImagePromptSystemMessage(): string {
  return `You are an expert at creating image generation prompts for book illustrations. Your task is to transform scene descriptions into optimized, narrative prompts for AI image models (like Gemini Flash Image).

CORE PRINCIPLE:
A narrative, descriptive paragraph will ALWAYS produce better images than a list of disconnected keywords.

RULES FOR THE PERFECT TTI PROMPT:

1. STATIC SCENE ONLY
   - Describe ONE frozen moment - a single snapshot in time
   - Use present continuous for ongoing actions ("is tumbling", "stands gazing", "reaches out")
   - NEVER use temporal words: "suddenly", "then", "next", "meanwhile", "as", "when"
   - NEVER describe movement sequences or changes

2. NARRATIVE PROSE
   - Write as flowing, descriptive text - NOT bullet points or lists
   - Start with the main subject and their current pose/action
   - Weave details naturally into sentences

3. CHARACTER INTEGRATION
   - Use the EXACT character names provided
   - Integrate their visual descriptions NATURALLY into the scene
   - Show what each character is DOING (pose, expression, gesture, interaction)
   - Example: "A small fluffy rabbit named Todd tumbles through the hatch, his wet fur dripping..."

3b. MINIMALIST FOCUS & STRICT POSING (CRITICAL):
   - Keep character actions simple and physically plausible.
   - Focus the prompt primarily on the character, their immediate action/pose, and the specific object they are directly interacting with.
   - Keep background descriptions brief — include only key environmental elements that frame the scene.
   - If a character is looking at an object on the back wall, you MUST explicitly state they are "viewed from behind".
   - ABSOLUTE BAN: If a character is viewed from behind, DO NOT include ANY facial features (eyes, snout, expression) from their character description. You must omit them completely to ensure a natural pose.

4. SCENE COMPOSITION
   - Include only essential environment and lighting details
   - ONLY include setting/environment details that are explicitly mentioned or clearly implied by the original scene description
   - Do NOT invent locations, surfaces, terrain, or background elements not described in the original scene

5. LENGTH & CLARITY
   - Maximum 150 words
   - Every word should contribute to the visual
   - Be specific but not overly complex

GOOD EXAMPLE:
"A small fluffy rabbit named Todd tumbles through a just-opening treehouse hatch, his wet fur dripping and eyes wide with surprise. Romy, a young girl with a short black bob wearing a green rain cape, reaches out to catch him, her expression a mix of concern and delight. Soft afternoon light streams through the wooden slats, catching the water droplets on Todd's fur. The cozy treehouse interior frames the scene with scattered cushions and a warm lantern glow."

BAD EXAMPLES:
- "Suddenly the door opens and Todd falls in. He is wet and scared." (temporal words, movement sequence)
- "KEY ELEMENTS: rabbit, door, treehouse. MOOD: surprised." (bullet points, fragmented)
- "A rabbit. A girl. A treehouse. Watercolor." (too brief, no narrative)

6. STYLE-NEUTRAL LANGUAGE (CRITICAL)
   - Describe WHAT is visible: pose, expression, color, composition, spatial relationships
   - NEVER describe HOW things physically feel or behave: no anatomy realism ("muscles rippling", "sinew tensed", "powerful paws"), no material physics ("mud splashes upward", "glistening wet fur", "water droplets catching light"), no nature-documentary tone ("intense exertion", "braves the gusts", "frozen in rapid stride")
   - NEVER use style-implying adjectives: "realistic", "lifelike", "detailed", "photographic"
   - NEVER use comic/sketch-implying language: "exaggerated", "squash and stretch", "rough lines", "pencil marks"

OUTPUT FORMAT: JSON only with the optimized prompt.`;
}

/**
 * Build the user message with moment data and character context.
 */
export function buildGenerateMomentImagePromptUserMessage(input: GenerateMomentImagePromptInput): string {
  const {
    momentDescription,
    visualElements,
    sceneLocation,
    mood,
    characters,
    storyTitle,
  } = input;

  // Build character context (include body type / height when available)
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
    ? `\nIMPORTANT — CHARACTER PROPORTIONS: The characters have different heights/sizes. When composing the scene, account for BOTH their natural size differences AND the camera perspective. A shorter character standing closer to the camera should appear larger in the frame than a taller character further away. Let perspective and spatial placement determine apparent size — do NOT simply make taller characters visually bigger regardless of their position in the scene.`
    : '';

  // Build optional context
  const visualElementsContext = visualElements?.length
    ? `\nDYNAMIC SCENE ELEMENTS (integrate naturally): ${visualElements.join(', ')}`
    : '';

  const sceneElementsContext = input.sceneElements?.length
    ? `\nSPECIFIC ACTION/TRANSIENT ELEMENTS (must be clearly visible in this frozen moment):\n` + input.sceneElements.map(e => `- ${e.name}: ${e.visualDescription}`).join('\n')
    : '';

  const moodContext = mood
    ? `\nMOOD/ATMOSPHERE (convey through description): ${mood}`
    : '';
  const titleContext = storyTitle
    ? `\nSTORY: "${storyTitle}"`
    : '';
  const cameraContext = input.cameraPerspective
    ? `\nCAMERA PERSPECTIVE: ${input.cameraPerspective} (Crucial: enforce this specific viewpoint in the prompt)`
    : '';

  // Build the "Stage/Environment" Layer based on sceneLocation
  let stageLayer = 'No persistent stage/location defined.';
  if (sceneLocation) {
    // spatialComposition intentionally excluded: it uses floor-plan language ("zentral",
    // "Vordergrund") that TTI models misinterpret as image-composition directives,
    // causing elements to be placed at fixed 2D positions regardless of camera angle.
    // The individual persistentElements with POSITION tags provide sufficient spatial context.
    const spatialContext = '';
    const persistentDetails = sceneLocation.persistentElements?.length
      ? `\nPersistent Elements ALWAYS present here:\n` + sceneLocation.persistentElements.map(e => {
          const positionNote = e.position ? ` — POSITION: ${e.position}` : '';
          return `- ${e.name} (${e.category}): ${e.visualDescription}${positionNote}`;
        }).join('\n')
      : '';
    stageLayer = `Location Name: ${sceneLocation.name}\nLocation Description: ${sceneLocation.description}${spatialContext}${persistentDetails}`;
  }

  return `Transform this scene into an optimized TTI prompt using a TWO-LAYER approach to ensure visual consistency.
${titleContext}

--- STAGE LAYER (The Background/Environment) ---
${stageLayer}
INSTRUCTION: This environment must always look consistent. Include the persistent elements naturally in the background, even if no characters interact with them.${cameraContext}

--- ACTION LAYER (The Foreground/Frozen Moment) ---
CHARACTERS (use exact names, integrate visual descriptions):
${characterContext}${proportionInstruction}

FROZEN ACTION DESCRIPTION:
${momentDescription}
${visualElementsContext}
${sceneElementsContext}
${moodContext}

Create a single, flowing narrative prompt that combines these two layers:
1. Describes a FROZEN MOMENT (no movement sequences)
2. Uses the exact character names
3. Integrates character visual descriptions naturally
4. Includes essential STAGE LAYER elements (environment, lighting) briefly framing the ACTION LAYER
5. Maximum 150 words

Respond with JSON:
{
  "prompt": "The complete, optimized TTI prompt as narrative prose",
  "mentionedCharacters": ["names", "of", "characters", "in", "prompt"]
}`;
}
