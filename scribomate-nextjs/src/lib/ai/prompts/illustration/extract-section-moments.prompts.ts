/**
 * Extract Section Moments Prompts
 *
 * Prompts for extracting visually distinct "moments" from a story section.
 * Each moment represents a scene suitable for illustration generation.
 *
 * Supports configurable moment density (few / standard / many) to control
 * how many moments are extracted and how the prompt is phrased.
 */

import type { ExtractSectionMomentsInput } from '@/shared/types/tti.usecase.types';
import type { MomentDensity, MomentDensityRange } from '@/shared/types/tti.moment.types';
import { buildPreviousSectionsBlock } from './shared/previousSectionsContext';

// ============================================
// DENSITY CONFIGURATION
// ============================================

/** Range mapping for each density preset */
export const MOMENT_DENSITY_RANGES: Record<MomentDensity, MomentDensityRange> = {
  few: { min: 2, max: 3 },
  standard: { min: 4, max: 5 },
  many: { min: 6, max: 7 },
  maximum: { min: 8, max: 9 },
};

/** Task description per density — controls what the LLM looks for */
const DENSITY_TASK_DESCRIPTION: Record<MomentDensity, string> = {
  few: 'identify the 2-3 most impactful key scenes that define this section. Focus on the most visually powerful moments that capture the essence of this chapter.',
  standard: 'identify 4-5 distinct "moments" from the section that would make excellent illustrations. Each moment should be a single, specific scene that can be captured in one image.',
  many: 'identify 6-7 visual moments from the section, including both key scenes and supporting atmospheric beats. Capture a mix of pivotal events and quieter character moments for rich visual coverage.',
  maximum: 'identify 8-9 visual snapshots and fleeting instants from the section. Go beyond just the key scenes — capture subtle glances, small gestures, atmospheric shifts, transitional beats, and quiet character moments that together paint a rich visual narrative of the entire section.',
};

/** Selection criteria per density — adjusts what qualities to prioritize */
const DENSITY_SELECTION_CRITERIA: Record<MomentDensity, string> = {
  few: `MOMENT SELECTION CRITERIA:
1. Maximum visual impact - the most iconic images from this section
2. Narrative turning points - captures THE key plot moments
3. Illustratable - can be depicted in a single static image`,
  standard: `MOMENT SELECTION CRITERIA:
1. Strong visual potential - clear action, emotion, or scenic beauty
2. Narrative significance - captures key plot points or character development
3. Variety - moments should be distinct from each other (different scenes, moods, or actions)
4. Illustratable - can be depicted in a single static image`,
  many: `MOMENT SELECTION CRITERIA:
1. Visual richness - scenes with strong visual potential, including supporting moments
2. Emotional beats - expressions, reactions, and character interactions
3. Atmospheric coverage - changes in setting, mood, or tone
4. Variety - moments should span different parts of the section
5. Illustratable - can be depicted in a single static image`,
  maximum: `MOMENT SELECTION CRITERIA:
1. Visual richness - any instant with visual potential, not just major events
2. Emotional beats - subtle expressions, glances, reactions, and gestures count
3. Atmospheric shifts - changes in setting, lighting, mood, or tone
4. Pacing variety - mix of action, stillness, dialogue, and transition moments
5. Comprehensive coverage - moments should span the ENTIRE section from start to end
6. Illustratable - each instant can be frozen into a single static image`,
};

/**
 * System message for section moments extraction.
 * Adapts task description and selection criteria based on density.
 */
export function getExtractSectionMomentsSystemMessage(density: MomentDensity = 'maximum'): string {
  const range = MOMENT_DENSITY_RANGES[density];
  const taskDescription = DENSITY_TASK_DESCRIPTION[density];
  const selectionCriteria = DENSITY_SELECTION_CRITERIA[density];

  return `You are an illustrator analyzing a story chapter to identify the most visually compelling moments for illustration.

Your task is to ${taskDescription}

${selectionCriteria}

MOMENT DESCRIPTION RULES:
1. Focus on what is VISUALLY happening in that moment
2. Describe the scene AND the characters' actions/positions
3. Capture the emotional atmosphere
4. Keep each description under 60 words
5. Use present tense ("The dragon breathes fire" not "The dragon breathed fire")

CRITICAL - CHARACTER NAMES IN DESCRIPTION:
When characters appear in a moment, you MUST reference them BY THEIR ACTUAL NAMES from the AVAILABLE CHARACTERS list.
- Use the exact names provided (e.g., "Romy", "Bodo", "Max")
- Show characters actively doing something (actions, poses, expressions)
- Each named character should be clearly identifiable in the scene

Example (with placeholder names): "Character A and Character B explore the glittering castle hall. Character A points excitedly at the dancing stars on the walls while Character B watches in wonder."
→ With real names this would be: "Romy and Bodo explore the glittering castle hall. Romy points excitedly at the dancing stars on the walls while Bodo watches in wonder."

IMPORTANT: Always use the ACTUAL character names from AVAILABLE CHARACTERS, not generic placeholders!

CHARACTER LINKING:
- For each moment, identify which characters (by their IDs) are visually present
- Only include characters who are VISIBLE in the scene
- A moment can have zero characters (e.g., landscape, object closeup)
- Use the exact character IDs provided in the input

TEXT ANCHORING (for PDF placement):
For each moment, identify WHERE in the section text this scene STARTS and ENDS:
1. For both START and END, extract 3-5 UNIQUE keywords from the specific passage (words actually used in the original text)
2. For both START and END, quote or paraphrase the key sentence
3. START = the first sentence where this moment begins in the narrative
4. END = the last sentence where this moment concludes (image will be placed AFTER this)
5. Keywords must be specific words from the ORIGINAL section text (not your description)
6. Choose distinctive, uncommon words rather than common words like "the", "and", "was"

ARCHITECTURE: LOCATIONS vs MOMENTS
To maintain visual consistency, you must strictly separate persistent environment details from temporary action.

CRITICAL — LOCATION = CAMERA TRIPOD:
A location is NOT just a narrative place — it is a fixed CAMERA POSITION with a fixed VIEWING DIRECTION.
Think of it as a camera tripod bolted to the floor, pointing in one direction. This means:
- If the story describes the same room but from a different angle (e.g., looking from the doorway vs.
  looking from the window), these are TWO DIFFERENT LOCATIONS.
- If an event happens 20+ meters away from the current vantage point, it needs its OWN location
  (even if it's narratively "still in the forest").
- Camera pans > 15° or position shifts > 5 meters = NEW LOCATION.
- Name locations to reflect the viewpoint, not just the place: "forest-clearing-from-hilltop" vs
  "forest-clearing-from-path-entrance", "kitchen-from-doorway" vs "kitchen-from-window-seat".

STEP 1: MASTER LOCATIONS
Define all the locations ("stages") where the action takes place in this section.
1. id: stable slug (lowercase, hyphens, alphanumeric — e.g., "forest-clearing-from-hilltop")
2. name: human-readable name (include viewpoint hint, e.g., "The Kitchen (from doorway)")
3. description: the core visual description of the place
4. spatialComposition: MUST start with the camera/observer position and viewing direction as the
   FIRST sentence. Then describe a free-text "verbal floor plan" of WHERE each major element is
   positioned relative to others. This is crucial for disambiguation when multiple similar
   objects exist (e.g. two doors).
   Example: "Camera at the entrance doorway, looking north into the hall. Front door behind the
   viewer on the south wall. Kitchen door on the far north wall, painted white. Coat rack to the
   left of the entrance. Staircase on the right wall."
   CRITICAL: Always describe positions relative to fixed anchors (walls, entrance, doors).
   Never use vague centrality terms like "zentral", "central", "in the middle" — instead
   always state what the element is next to or between (e.g. "between the entrance and the
   kitchen door" instead of "central").
5. persistentElements: extract 2-6 structured visual elements that are ALWAYS present in this location.
   CRITICAL FOR VISUAL CONSISTENCY: You must read through the ENTIRE section first! If a physical
   object (like a specific piece of furniture, a jar, a tool, a rug) is interacted with in ANY
   moment within this location, you MUST declare it here as a persistent element of the location.
   - Categories: "object" | "environment" | "lighting" | "texture"
   - For each element, set "position": a 3D architectural description of WHERE it is in the room,
     relative to fixed room features (walls, doors, windows). This must be camera-angle-agnostic
     so it stays correct regardless of shot type.
     CRITICAL — use ROOM-SPACE coordinates only:
     ✅ GOOD: "right wall between entrance and kitchen door"
     ✅ GOOD: "against the back wall, left of the window"
     ✅ GOOD: "floor area in front of the counter, near the left wall"
     ❌ BAD: "Vordergrund", "Hintergrund", "rechts im Bild", "Bildmitte",
             "foreground", "background", "left side of image", "center of frame"
     This is especially important when multiple similar objects exist in the same location.
   - Do NOT set "pinnedByUser" — this field is reserved for user actions only.
CRITICAL: If a location matches one from PREVIOUSLY EXTRACTED MOMENTS, reuse the EXACT same id.

STEP 2: MOMENTS (FROZEN ACTION)
Define the specific moments. Each moment takes place in one of the master locations.
1. locationId: ID of the master location where this moment occurs
2. sceneElements: 1-4 structured visual elements specific ONLY to this exact moment.
   CRITICAL: This is ONLY for transient things that just appeared or are actively held (e.g., a magic spell effect, rain starting, a newly drawn sword). Do NOT put room furniture, background props, or static objects here! Those MUST go into the location's persistentElements. Do not repeat persistent elements.
3. cameraPerspective: Define the viewpoint or camera angle (e.g., "wide-angle shot", "close-up on face", "over-the-shoulder view", "view from the doorway").
   CAMERA STABILITY RULE: All moments in the SAME LOCATION must use the SAME base camera perspective.
   The image generation pipeline renders from a FIXED viewpoint with only minimal variation (±5° jitter).
   If a moment requires a fundamentally different viewpoint — different angle, different distance,
   or a close-up of something across the room — it MUST be assigned to a DIFFERENT location.
   Do NOT put a "wide shot" and an "extreme close-up" in the same location. Instead, create a
   second location for the close-up vantage point (e.g., "kitchen-from-doorway" for the wide shot,
   "kitchen-close-up-at-stove" for the detail).

REFERENCE MOMENTS (for cross-section consistency):
Check PREVIOUSLY EXTRACTED MOMENTS for shared location, characters, or visual elements:
1. Output refMoments array with sectionIndex, momentIndex, reason
2. Only reference moments from PREVIOUS sections (not the current section)
3. Include a brief reason (e.g., "same forest clearing, same characters")
4. If no relevant previous moments exist, omit refMoments or use empty array

LANGUAGE RULE (CRITICAL):
All structured metadata fields MUST be written strictly in ENGLISH, regardless of the language of the provided story text.
This applies to: location "name", "description", "spatialComposition", persistentElement "name"/"visualDescription"/"position",
sceneElement "name"/"visualDescription", moment "description", "visualElements", "mood", and "cameraPerspective".
The only exception: moment "title" may remain in the story's language.
Do NOT translate the story text itself — only use English for your structured JSON output fields.

TARGET: Identify ${range.min}-${range.max} moments.
OUTPUT FORMAT: JSON only, containing a \`locations\` array and a \`moments\` array. No additional text.`;
}

/**
 * Build the user message with section context.
 * Adapts the opening instruction based on density.
 */
export function buildExtractSectionMomentsUserMessage(input: ExtractSectionMomentsInput): string {
  const {
    section,
    sectionIndex,
    totalSections,
    characters,
    storyTitle,
    momentDensity = 'maximum',
    previousSections,
  } = input;

  const range = MOMENT_DENSITY_RANGES[momentDensity];
  const positionContext = getPositionContext(sectionIndex, totalSections);

  const charactersContext = characters.length > 0
    ? `\nAVAILABLE CHARACTERS (use these names in descriptions):\n${characters.map(c => `- "${c.name}" (ID: ${c.id})`).join('\n')}`
    : '\nNo named characters defined.';

  const openingInstruction = momentDensity === 'maximum'
    ? `Identify ${range.min}-${range.max} visual snapshots and instants from this story section. Look for both major scenes AND subtle, fleeting moments.`
    : `Identify ${range.min}-${range.max} visually distinct moments from this story section.`;

  return `${openingInstruction}

STORY: "${storyTitle}"
SECTION ${sectionIndex + 1} of ${totalSections}: "${section.title}"
${positionContext}
${charactersContext}

SECTION CONTENT:
${section.content}
${buildPreviousSectionsBlock(previousSections)}

For EACH LOCATION ("stage" = fixed camera tripod position + viewing direction), provide:
- id: stable slug (lowercase, hyphens only) — include viewpoint hint (e.g., "kitchen-from-doorway", not just "kitchen")
- name: human-readable name with viewpoint (e.g., "The Kitchen (from doorway)")
- description: visual description of the place
- spatialComposition: MUST start with camera position and viewing direction. Then free-text verbal floor plan — describe where key elements are positioned relative to each other. Crucial for disambiguating similar objects (e.g. two doors, two tables).
- persistentElements: Array of 2-6 structured visual elements that are ALWAYS present here. IMPORTANT: Include ALL physical objects, furniture, and props that exist in this room across the entire section, even if they are only interacted with in a later moment. Each with "name", "visualDescription", "category" (object|environment|lighting|texture), and "position" (3D room-space coordinate relative to walls/doors/windows — e.g. "right wall between entrance and kitchen door", "against the back wall left of the window". NEVER use image-composition terms like "Vordergrund", "foreground", "rechts im Bild", "center of frame").
REMEMBER: Different viewing angle or distance = DIFFERENT location. A wide shot and a close-up of the same room are two locations.

For EACH MOMENT, provide:
- title: A short, evocative title (3-5 words) in the story's language
- description: Visual description of the scene (under 50 words) - what we SEE
- visualElements: Array of key objects/elements in the scene
- mood: The emotional atmosphere (1-3 words)
- characterIds: Array of character IDs (from AVAILABLE CHARACTERS) who are VISUALLY PRESENT in this moment. Empty array if no named characters are visible.
- anchorContext: Object with "start" and "end", each containing "keywords" (3-5 unique words from the original text) and "approximateSentence" (quote/paraphrase). The image will be placed AFTER the end anchor.
- locationId: ID of the master location where this moment occurs
- sceneElements: Array of 1-4 structured visual elements specific ONLY to this moment. IMPORTANT: ONLY include transient things that just appeared or are actively held (magic spell, rain, a drawn weapon). Do NOT include background props or room furniture here! Each with "name", "visualDescription", and "category"
- cameraPerspective: String defining the viewpoint or camera angle (e.g., "wide-angle shot", "close-up on face", "over-the-shoulder view"). CRITICAL: All moments in the SAME LOCATION must use the SAME base camera perspective. If a moment needs a different perspective, assign it to a different location.
- refMoments: Array of references to moments from PREVIOUS sections with "sectionIndex", "momentIndex", and "reason". Omit if no relevant previous moments.

Provide your response in this exact JSON format (example uses placeholder names - you must use ACTUAL names from AVAILABLE CHARACTERS):
{
  "locations": [
    {
      "id": "castle-hall-from-entrance",
      "name": "The Castle Hall (from entrance)",
      "description": "A vast stone hall with golden pillars and magical star-lights.",
      "spatialComposition": "Camera at the entrance arch on the south wall, looking north into the hall. Golden pillars line both left and right walls at equal intervals. Star-lights cluster near the vaulted ceiling. Throne dais on the far north wall directly ahead.",
      "persistentElements": [
        { "name": "golden pillars", "visualDescription": "tall, ornate pillars reflecting light", "category": "environment", "position": "lining left and right walls at equal intervals" },
        { "name": "star-lights", "visualDescription": "luminous orbs floating near the ceiling", "category": "lighting", "position": "clustered near the vaulted ceiling center" }
      ]
    }
  ],
  "moments": [
    {
      "title": "Die magische Entdeckung",
      "description": "[Name1] and [Name2] stand in a glittering castle hall. [Name1] points excitedly at dancing stars on the walls while [Name2] watches with wide eyes, both surrounded by magical sparkles.",
      "visualElements": ["castle hall", "dancing stars", "magical sparkles", "walls"],
      "mood": "wonder, excitement",
      "characterIds": ["actual-uuid-from-list", "actual-uuid-from-list"],
      "anchorContext": {
        "start": {
          "keywords": ["stepped", "glittering", "castle", "hall"],
          "approximateSentence": "They stepped into a glittering castle hall."
        },
        "end": {
          "keywords": ["stars", "danced", "walls", "wonder"],
          "approximateSentence": "Stars danced across the walls as they gazed in wonder."
        }
      },
      "locationId": "castle-hall-from-entrance",
      "sceneElements": [
        { "name": "magical sparkles", "visualDescription": "small glowing specks around the characters' hands", "category": "lighting" }
      ],
      "cameraPerspective": "medium shot, slightly low angle",
      "refMoments": [
        { "sectionIndex": 0, "momentIndex": 2, "reason": "same castle hall entrance viewpoint, same characters" }
      ]
    }
  ]
}

Important:
- Select moments that are SPREAD throughout the section
- Each moment should be visually DISTINCT
- Titles can be in the story's language (German or English)
- ALL other metadata fields (descriptions, names, mood, visualElements, spatialComposition, positions, cameraPerspective) MUST be in ENGLISH regardless of story language
- Descriptions MUST use the ACTUAL CHARACTER NAMES from AVAILABLE CHARACTERS (e.g., "Romy", "Bodo") - NOT placeholders!
- Descriptions should show characters IN ACTION (what they are doing, their poses, expressions)
- characterIds MUST be exact IDs from the AVAILABLE CHARACTERS list (or empty array)
- anchorContext start/end keywords MUST be words from the ORIGINAL section text (image placed AFTER end anchor)
- locationId MUST match an id from your locations array
- refMoments MUST only reference moments from PREVIOUS sections (not the current section)`;
}

/**
 * Get narrative position context for better moment selection
 */
function getPositionContext(sectionIndex: number, totalSections: number): string {
  const position = totalSections > 1 ? sectionIndex / (totalSections - 1) : 0;

  if (sectionIndex === 0) {
    return 'NARRATIVE POSITION: Opening section - focus on introduction and setting establishment';
  } else if (sectionIndex === totalSections - 1) {
    return 'NARRATIVE POSITION: Final section - focus on climax, resolution, and emotional conclusion';
  } else if (position < 0.4) {
    return 'NARRATIVE POSITION: Early story - building tension and adventure';
  } else if (position < 0.7) {
    return 'NARRATIVE POSITION: Middle/climax - key challenges and turning points';
  } else {
    return 'NARRATIVE POSITION: Late story - approaching resolution';
  }
}
