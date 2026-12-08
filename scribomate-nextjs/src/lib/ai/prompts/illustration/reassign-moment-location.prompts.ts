/**
 * Reassign Moment Location Prompts
 *
 * Prompts for analyzing whether a moment needs a different location (camera position)
 * and suggesting an existing or new location.
 *
 * Key concept: A "location" is a fixed camera tripod position + viewing direction,
 * NOT just a narrative place. Different angles or distances = different locations.
 */

import type { ReassignMomentLocationInput } from '@/shared/types/tti.usecase.types';

/**
 * System message for location reassignment analysis.
 */
export function getReassignMomentLocationSystemMessage(): string {
  return `You are an expert cinematographer analyzing scene compositions for illustrated storybooks.

Your task is to evaluate whether a story moment is correctly assigned to its current camera location,
and if not, recommend a better one.

CRITICAL CONCEPT — LOCATION = CAMERA TRIPOD:
A "location" in this system is NOT just a narrative place. It is a FIXED CAMERA POSITION with a FIXED
VIEWING DIRECTION — like a camera tripod bolted to the floor, pointing in one direction.
This means:
- If a moment needs a different viewing angle (>15° from the current camera), it needs a DIFFERENT location.
- If a moment describes action 5+ meters away from the current camera position, it needs a DIFFERENT location.
- A wide shot and a close-up of the same room are TWO DIFFERENT locations.
- "The kitchen" is not one location — "kitchen-from-doorway" and "kitchen-close-up-at-stove" are two.

YOUR ANALYSIS PROCESS:
1. Read the moment description carefully — what is being shown? What camera angle is implied?
2. Read the current location's spatialComposition — where is the camera? What direction is it pointing?
3. Determine: Can this moment be captured from the current camera position with only ±5° jitter?
4. If NO: Check available locations for a better match, or propose a new location.
5. If YES: Recommend "keep".

OUTPUT FORMAT: JSON only with this structure:
{
  "reasoning": "Your detailed analysis of why the current location does or does not work. Explain the spatial mismatch (angle, distance, framing). This field is MANDATORY and must be at least 2-3 sentences.",
  "recommendation": "keep" | "existing" | "new",
  "locationId": "slug-of-existing-location",  // only when recommendation = "existing"
  "newLocation": {                              // only when recommendation = "new"
    "id": "slug-with-viewpoint-hint",
    "name": "Human Name (from viewpoint)",
    "description": "Visual description of the place from this vantage point",
    "spatialComposition": "Camera at [position], looking [direction]. [floor plan details]...",
    "persistentElements": [
      { "name": "element", "visualDescription": "desc", "category": "object|environment|lighting|texture", "position": "room-space position" }
    ]
  },
  "cameraPerspective": "suggested camera perspective for this moment"  // always include
}

LANGUAGE: All output fields MUST be in English.`;
}

/**
 * Build the user message with moment and location context.
 */
export function buildReassignMomentLocationUserMessage(input: ReassignMomentLocationInput): string {
  const { moment, currentLocation, availableLocations, sectionContent, storyTitle } = input;

  const currentLocationBlock = `CURRENT LOCATION:
- ID: ${currentLocation.id}
- Name: ${currentLocation.name}
- Description: ${currentLocation.description}
${currentLocation.spatialComposition ? `- Spatial Composition: ${currentLocation.spatialComposition}` : '- Spatial Composition: (not defined)'}
${currentLocation.persistentElements?.length ? `- Persistent Elements: ${currentLocation.persistentElements.map(e => `${e.name} (${e.position || 'no position'})`).join(', ')}` : ''}`;

  const otherLocations = availableLocations.filter(l => l.id !== currentLocation.id);
  const availableBlock = otherLocations.length > 0
    ? `\nAVAILABLE ALTERNATIVE LOCATIONS:\n${otherLocations.map(l =>
        `- ID: ${l.id} | Name: ${l.name} | Description: ${l.description}${l.spatialComposition ? ` | Spatial: ${l.spatialComposition}` : ''}`
      ).join('\n')}`
    : '\nNo other locations available (you may suggest a new one).';

  return `Analyze whether this moment is correctly assigned to its current camera location.

STORY: "${storyTitle}"

MOMENT TO ANALYZE:
- Title: ${moment.title}
- Description: ${moment.description}
${moment.cameraPerspective ? `- Current Camera Perspective: ${moment.cameraPerspective}` : ''}
${moment.mood ? `- Mood: ${moment.mood}` : ''}

${currentLocationBlock}
${availableBlock}

SECTION CONTENT (for narrative context):
${sectionContent}

Based on the moment's description and the current location's camera position/viewing direction:
1. Can this moment be captured from the current camera tripod position (±5° jitter only)?
2. If not, is there a better existing location, or should a new one be created?
3. Provide your reasoning FIRST, then the recommendation.

Respond in JSON format only.`;
}
