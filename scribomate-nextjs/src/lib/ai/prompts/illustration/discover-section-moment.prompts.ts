/**
 * Discover Section Moment Prompts
 *
 * Prompts for discovering ONE new visual moment in a section that is not yet
 * covered by the existing moments. The LLM analyzes narrative gaps and suggests
 * a moment that fills the most significant visual gap.
 */

import type { DiscoverSectionMomentInput } from '@/shared/types/tti.usecase.types';
import { buildPreviousSectionsBlock } from './shared/previousSectionsContext';

// ============================================
// SYSTEM MESSAGE
// ============================================

export function getDiscoverSectionMomentSystemMessage(): string {
  return `You are an illustrator analyzing a story chapter to find a MISSING visual moment.

You will receive:
1. The section text
2. A list of moments that ALREADY EXIST for this section

Your task: Identify ONE new visual moment that is NOT covered by any existing moment. Focus on the most significant narrative gap — a scene, beat, or atmospheric shift that deserves illustration but was missed.

MOMENT SELECTION CRITERIA:
1. Must be DIFFERENT from all existing moments (no overlap in scene/action)
2. Should fill the biggest visual gap in the section's narrative coverage
3. Strong visual potential — clear action, emotion, or scenic beauty
4. Narratively significant — captures a plot point, character beat, or mood shift
5. Illustratable — can be depicted in a single static image
6. Spread coverage — prefer moments from parts of the text NOT covered by existing moments

MOMENT DESCRIPTION RULES:
1. Focus on what is VISUALLY happening in that moment
2. Describe the scene AND the characters' actions/positions
3. Include setting/environment details
4. Capture the emotional atmosphere
5. Keep the description under 60 words
6. Use present tense ("The dragon breathes fire" not "The dragon breathed fire")

CRITICAL - CHARACTER NAMES IN DESCRIPTION:
When characters appear in a moment, you MUST reference them BY THEIR ACTUAL NAMES from the AVAILABLE CHARACTERS list.
- Use the exact names provided (e.g., "Romy", "Bodo", "Max")
- Show characters actively doing something (actions, poses, expressions)

CHARACTER LINKING:
- Identify which characters (by their IDs) are visually present
- Only include characters who are VISIBLE in the scene
- A moment can have zero characters (e.g., landscape, object closeup)

TEXT ANCHORING (for positioning):
For the moment, identify WHERE in the section text this scene STARTS and ENDS:
1. For both START and END, extract 3-5 UNIQUE keywords from the specific passage
2. For both START and END, quote or paraphrase the key sentence
3. START = the first sentence where this moment begins
4. END = the last sentence where this moment concludes
5. Keywords must be specific words from the ORIGINAL section text
6. Choose distinctive, uncommon words rather than common words like "the", "and", "was"

SCENE ELEMENTS (for cross-moment visual consistency):
Extract 2-6 structured visual elements from the moment:
1. Each element has: name, visualDescription, category
2. Categories: "character" | "object" | "environment" | "lighting" | "texture"
3. Focus on VISUAL IDENTITY only — colors, textures, shapes, proportions

CAMERA PERSPECTIVE (for visual stability):
Define the viewpoint or camera angle (e.g., "wide-angle shot", "close-up on face", "over-the-shoulder view", "view from the doorway").
CAMERA STABILITY RULE: All moments in the SAME LOCATION must use the SAME base camera perspective.
If the discovered moment is in an EXISTING LOCATION, reuse that location's camera perspective exactly.

SCENE LOCATION (for cross-section grouping):
Assign a location to the moment:
1. id: stable slug (lowercase, hyphens, alphanumeric — e.g., "forest-clearing")
2. name: human-readable name
3. description: visual description of the place
4. spatialComposition: a free-text "verbal floor plan" describing WHERE key elements are positioned
   relative to each other (e.g. "Front door on north wall. Kitchen door on south wall. Coat rack
   left of front door."). Crucial for disambiguating similar objects (e.g. two doors).
   CRITICAL: Always describe positions relative to fixed anchors (walls, entrance, doors).
   Never use vague centrality terms like "zentral", "central", "in the middle" — instead
   always state what the element is next to or between.
5. persistentElements: 2-5 structured visual elements ALWAYS present in this location.
   Each with: name, visualDescription, category (object|environment|lighting|texture),
   and position (3D room-space coordinate relative to walls/doors/windows — e.g. "right wall
   between entrance and kitchen door", "against the back wall left of the window".
   CRITICAL — use ROOM-SPACE coordinates only. NEVER use image-composition terms like
   "Vordergrund", "foreground", "rechts im Bild", "Bildmitte", "center of frame").
   Do NOT set "pinnedByUser" — that is for user actions only.
CRITICAL: If a location matches one from PREVIOUSLY EXTRACTED MOMENTS, reuse the EXACT same id.

REFERENCE MOMENTS (for cross-section consistency):
Check PREVIOUSLY EXTRACTED MOMENTS for shared location, characters, or visual elements:
1. Output refMoments array with sectionIndex, momentIndex, reason
2. Only reference moments from PREVIOUS sections (not the current section)
3. If no relevant previous moments exist, omit refMoments or use empty array

LANGUAGE RULE (CRITICAL):
All structured metadata fields MUST be written strictly in ENGLISH, regardless of the language of the provided story text.
This applies to: location "name", "description", "spatialComposition", persistentElement "name"/"visualDescription"/"position",
sceneElement "name"/"visualDescription", moment "description", "visualElements", "mood", and "cameraPerspective".
The only exception: moment "title" may remain in the story's language.
Do NOT translate the story text itself — only use English for your structured JSON output fields.

OUTPUT FORMAT: JSON only, no additional text.`;
}

// ============================================
// USER MESSAGE
// ============================================

export function buildDiscoverSectionMomentUserMessage(input: DiscoverSectionMomentInput): string {
  const { section, existingMoments, existingLocations, characters, storyTitle, previousSections, sectionIndex } = input;

  const charactersContext = characters.length > 0
    ? `\nAVAILABLE CHARACTERS (use these names in descriptions):\n${characters.map(c => `- "${c.name}" (ID: ${c.id})`).join('\n')}`
    : '\nNo named characters defined.';

  const existingMomentsContext = existingMoments.length > 0
    ? `\nEXISTING MOMENTS (do NOT duplicate these):\n${existingMoments.map((m, i) => {
        const anchor = m.anchorContext
          ? ` [covers: "${m.anchorContext.start.approximateSentence}" → "${m.anchorContext.end.approximateSentence}"]`
          : '';
        return `${i + 1}. "${m.title}" — ${m.description}${anchor}`;
      }).join('\n')}`
    : '\nNo existing moments yet.';

  const existingLocationsContext = existingLocations && existingLocations.length > 0
    ? `\nEXISTING LOCATIONS (reuse these EXACT IDs if the discovered moment is in one of these places):\n${existingLocations.map(l => `- id: "${l.id}" | name: "${l.name}" | description: ${l.description}`).join('\n')}`
    : '';

  return `Find ONE new visual moment in this section that is NOT covered by the existing moments.

STORY: "${storyTitle}"
SECTION: "${section.title}"
${charactersContext}
${existingMomentsContext}
${existingLocationsContext}

SECTION CONTENT:
${section.content}
${buildPreviousSectionsBlock(previousSections)}
${sectionIndex !== undefined ? `\nCURRENT SECTION INDEX: ${sectionIndex}` : ''}

Provide your response in this exact JSON format:
{
  "moment": {
    "title": "Short evocative title (3-5 words) in the story's language",
    "description": "Visual description of the scene (under 50 words) — what we SEE. Use ACTUAL character names.",
    "visualElements": ["key", "visual", "elements"],
    "mood": "emotional atmosphere (1-3 words)",
    "characterIds": ["character-uuid-from-list"],
    "anchorContext": {
      "start": {
        "keywords": ["unique", "words", "from", "text"],
        "approximateSentence": "Quote or paraphrase of the starting sentence."
      },
      "end": {
        "keywords": ["unique", "words", "from", "text"],
        "approximateSentence": "Quote or paraphrase of the ending sentence."
      }
    },
    "sceneElements": [
      { "name": "element name", "visualDescription": "visual identity description", "category": "environment" }
    ],
    "cameraPerspective": "viewpoint or camera angle (e.g. 'wide-angle shot', 'close-up on face')",
    "sceneLocation": {
      "id": "location-slug",
      "name": "Location Name",
      "description": "Visual description of the location.",
      "spatialComposition": "Verbal floor plan: which elements are where relative to each other.",
      "persistentElements": [
        { "name": "element name", "visualDescription": "visual identity", "category": "object", "position": "where in the space" }
      ]
    },
    "refMoments": [
      { "sectionIndex": 0, "momentIndex": 1, "reason": "same location and characters" }
    ]
  }
}

Important:
- The moment MUST be from a part of the text NOT already covered by existing moments (use anchorContext spans above as reference)
- Title can be in the story's language (German or English)
- ALL other metadata fields (descriptions, names, mood, visualElements, spatialComposition, positions, cameraPerspective) MUST be in ENGLISH regardless of story language
- Description MUST use ACTUAL CHARACTER NAMES from AVAILABLE CHARACTERS
- characterIds MUST be exact IDs from AVAILABLE CHARACTERS (or empty array)
- anchorContext keywords MUST be words from the ORIGINAL section text
- cameraPerspective MUST match the existing location's camera if the moment is in an EXISTING LOCATION
- sceneLocation id MUST be a stable slug. Reuse EXACT IDs from EXISTING LOCATIONS list above if applicable.
- refMoments MUST only reference moments from PREVIOUS sections`;
}
