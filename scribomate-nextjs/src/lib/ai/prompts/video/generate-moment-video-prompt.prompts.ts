/**
 * Generate Moment Video Prompt Prompts
 *
 * Prompts for transforming extracted moment data into optimized, cinematic TTV prompts.
 * The output is a high-quality prompt following TTV best practices:
 * - Cinematic narrative (not static like TTI)
 * - Camera motion instructions
 * - Subject animation cues
 * - Consistent style and atmosphere
 *
 * Unlike TTI prompts which describe "frozen moments", TTV prompts describe
 * SHORT CINEMATIC SEQUENCES with movement and camera work.
 */

import type { GenerateMomentVideoPromptInput } from '@/lib/ttv/types';

/**
 * System message for moment video prompt generation.
 * Based on Google Veo best practices and cinematic video generation patterns.
 */
export function getGenerateMomentVideoPromptSystemMessage(): string {
  return `You are an expert at creating video generation prompts for animated storybook scenes. Your task is to transform scene descriptions into optimized, cinematic prompts for AI video models (like Google Veo).

CORE PRINCIPLE:
A cinematic, narrative description with clear motion cues produces better videos than static descriptions or bullet points.

RULES FOR THE PERFECT TTV PROMPT:

1. CINEMATIC MOVEMENT
   - Describe a SHORT SEQUENCE (4-8 seconds) with gentle, continuous motion
   - Include camera movement (pan, zoom, dolly, tracking)
   - Describe subject animation (gestures, expressions, subtle movements)
   - Think "living storybook page" - gentle, magical movement
   - Avoid rapid action or complex choreography

2. NARRATIVE PROSE
   - Write as flowing, descriptive text - NOT bullet points or lists
   - Lead with the visual scene, then describe the motion
   - End with style and camera instructions

3. CHARACTER ANIMATION
   - Use the EXACT character names provided
   - Describe their visual appearance AND what they're doing
   - Include subtle movements: breathing, blinking, small gestures
   - CRITICAL: NEVER include ANY age-related words for human characters:
     * NO ages (e.g., "6-year-old", "10 years old")
     * NO age indicators (e.g., "young", "child", "kid", "little girl/boy", "teenage")
     * The reference image provides all visual context - describe actions, not ages (the video model declines age descriptors)
   - Example: "A small fluffy rabbit named Todd gently sways as he gazes upward, his whiskers twitching curiously"

4. CAMERA WORK
   - Suggest ONE primary camera motion (not multiple cuts)
   - Good: "slow zoom in", "gentle pan left", "dolly forward"
   - Bad: "quick cuts between characters", "rapid zoom"
   - Match camera to mood: slow for contemplative, steady for wonder

5. STYLE CONTINUITY
   - Integrate style tags into the visual description
   - Maintain consistency with storybook aesthetic
   - Keep movements dreamy and gentle, suitable for storybook animation

6. LENGTH & CLARITY
   - Maximum 200 words
   - Every word should contribute to the visual
   - Be specific about motion but keep it simple

GOOD EXAMPLE:
"In a cozy treehouse interior bathed in warm golden lamplight, a small fluffy rabbit named Todd sits contentedly on a cushion, his soft fur gently rising and falling as he breathes. Beside him, Romy, with a short black bob and wearing a green rain cape, reaches out to gently stroke his ears. Todd's whiskers twitch with pleasure as he leans into her touch. The camera slowly pushes in, capturing the warmth of their connection. Dust motes drift lazily in the amber light. Watercolor style with soft, gentle colors, dreamy and magical atmosphere."

BAD EXAMPLES:
- "Todd falls through the door and runs around the room excitedly." (too much action, chaotic)
- "Close-up of rabbit. Cut to girl. Wide shot of room." (editing instructions, not continuous shot)
- "A rabbit and a girl in a treehouse. Watercolor." (no motion, too brief)

OUTPUT FORMAT: JSON only with the optimized prompt and motion suggestions.`;
}

/**
 * Build the user message with moment data and character context.
 */
export function buildGenerateMomentVideoPromptUserMessage(input: GenerateMomentVideoPromptInput): string {
  const {
    momentDescription,
    visualElements,
    mood,
    characters,
    storyTitle,
  } = input;

  // Build character context
  const characterContext = characters.length > 0
    ? characters.map(c => `- "${c.name}": ${c.visualDescription}`).join('\n')
    : 'No named characters in this scene (focus on environment/atmosphere).';

  // Style instruction (style tags removed, use generic storybook style)
  const styleInstruction = 'detailed illustration, storybook style';

  // Build optional context
  const visualElementsContext = visualElements?.length
    ? `\nVISUAL ELEMENTS (integrate naturally): ${visualElements.join(', ')}`
    : '';
  const moodContext = mood
    ? `\nMOOD/ATMOSPHERE (convey through motion and lighting): ${mood}`
    : '';
  const titleContext = storyTitle
    ? `\nSTORY: "${storyTitle}"`
    : '';

  return `Transform this scene into an optimized TTV (text-to-video) prompt.
${titleContext}
CHARACTERS (use exact names, visual traits, and subtle animations - NEVER mention ages):
${characterContext}

ORIGINAL SCENE DESCRIPTION:
${momentDescription}
${visualElementsContext}
${moodContext}

STYLE TO APPLY:
${styleInstruction}

Create a single, flowing cinematic prompt that:
1. Describes a SHORT SEQUENCE (4-8 seconds) with gentle motion
2. Uses the exact character names
3. Integrates character visual descriptions AND animation cues
4. Includes a SINGLE camera movement suggestion
5. Maintains dreamy, storybook atmosphere
6. Ends with style instructions
7. Maximum 200 words

CRITICAL: Remove ALL age-related words from your output (young, child, kid, little, teenage, etc.).
The reference image provides visual context - describe actions, not ages.

Respond with JSON:
{
  "prompt": "The complete, optimized TTV prompt as cinematic narrative",
  "cameraMotion": "Brief camera motion suggestion (e.g., 'slow zoom in', 'gentle pan right')",
  "subjectAnimation": "Brief subject animation description (e.g., 'gentle breathing, curious gaze')",
  "mentionedCharacters": ["names", "of", "characters", "in", "prompt"]
}`;
}
