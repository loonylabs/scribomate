import type { SceneLocation, SceneElement } from '@/shared/types/tti.scene.types';

export function getDiscoverMomentImageElementsSystemMessage(bookLanguage?: string): string {
  const languageInstruction = 'LANGUAGE RULE (CRITICAL): Write ALL element names, descriptions, positions, and spatialComposition strictly in ENGLISH, regardless of the book language. This ensures consistent cross-language matching with downstream image generation.';
  return `You are an expert at visual analysis for illustrated children's books and story illustrations.

YOUR TASK:
You will receive a GENERATED ILLUSTRATION plus the ALREADY KNOWN elements and location data.
You have three jobs:
1. Find NEW elements the image generator invented (not in known lists).
2. Find EXISTING elements that should be updated — e.g. an element is known but lacks a "position", or the image reveals a more precise position or visual detail.
3. Suggest an updated "spatialComposition" for the location if none exists yet or if the image reveals a clearer spatial layout than the current description.

ANALYSIS STEPS:
1. Examine every visual element in the reference image (objects, environment details, distinct textures).
2. Compare them against the ALREADY KNOWN persistent and dynamic elements.
3. NEW elements: clearly visible objects NOT in the known lists.
4. UPDATED elements: known elements whose "position" is missing or whose description could be meaningfully improved based on what is visible in the image. Only suggest updates that add real value.
5. UPDATED LOCATION: if the image clearly shows the spatial arrangement of the room/scene and this differs from or improves on the current spatialComposition, provide an updated description.

ELEMENT CATEGORIES:
- "object": Distinct items (furniture, tools, vehicles, accessories)
- "environment": Setting details (room layout features, vegetation, architectural details)
- "lighting": Specific prominent light sources
- "texture": Dominant material patterns

RULES:
- Do NOT list characters.
- Be very specific about visual details.
- For "position": describe WHERE in the ROOM the element is, using 3D room-space coordinates
  relative to fixed room features (walls, doors, windows). Use the CAMERA PERSPECTIVE to
  translate image-space observations into room-space coordinates.
  ✅ GOOD: "right wall between entrance and kitchen door"
  ✅ GOOD: "against the back wall, left of the window"
  ✅ GOOD: "floor area in front of the counter, near the left wall"
  ❌ BAD: "center foreground", "Vordergrund", "Bildmitte", "left side of image",
          "rechts im Bild", "background center", "lower left"
  This is especially important when similar objects coexist (e.g. two doors).
- Do NOT set "pinnedByUser" — this field is for user actions only.
- ${languageInstruction}

OUTPUT FORMAT: JSON only.`;
}

export interface DiscoverMomentImageElementsPromptInput {
  imageBase64: string;
  imageMimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  targetLocation?: SceneLocation;
  currentSceneElements?: SceneElement[];
  bookLanguage?: string;
  /** Camera perspective used when generating this image — needed to translate image-space → room-space positions */
  cameraPerspective?: string;
}

export function buildDiscoverMomentImageElementsTextInstruction(input: Omit<DiscoverMomentImageElementsPromptInput, 'imageBase64' | 'imageMimeType'>): string {
  const { targetLocation, currentSceneElements, cameraPerspective } = input;

  let knownElementsText = '';
  if (targetLocation?.persistentElements?.length) {
    knownElementsText += `\nKNOWN PERSISTENT ELEMENTS (already documented):\n${targetLocation.persistentElements.map(e => {
      const positionNote = e.position ? ` | position: ${e.position}` : ' | position: unknown';
      return `- ${e.name} (${e.category}): ${e.visualDescription}${positionNote}`;
    }).join('\n')}`;
  }
  if (currentSceneElements?.length) {
    knownElementsText += `\nKNOWN DYNAMIC ELEMENTS (already documented):\n${currentSceneElements.map(e => {
      const positionNote = e.position ? ` | position: ${e.position}` : '';
      return `- ${e.name} (${e.category}): ${e.visualDescription}${positionNote}`;
    }).join('\n')}`;
  }
  if (!knownElementsText) {
    knownElementsText = '\nNo elements are currently known.';
  }

  const spatialContext = targetLocation?.spatialComposition
    ? `\nCURRENT SPATIAL LAYOUT: ${targetLocation.spatialComposition}`
    : '\nCURRENT SPATIAL LAYOUT: not yet defined';

  const locationContext = targetLocation
    ? `\nLOCATION NAME: "${targetLocation.name}"\nLOCATION DESCRIPTION: ${targetLocation.description}${spatialContext}`
    : '';

  const cameraContext = cameraPerspective
    ? `\nCAMERA PERSPECTIVE USED: ${cameraPerspective}\nIMPORTANT: Use this camera perspective to translate what you see in the image into ROOM-SPACE positions. E.g. "left in the image" may mean "left wall of the room" only if the camera faces the back wall — reason carefully based on the perspective.`
    : '';

  return `Analyze the generated illustration above to discover new elements and improve location data.
${locationContext}
${cameraContext}
${knownElementsText}

Provide your analysis as JSON with three sections:

1. "newElements": Up to 5 NOTABLE NEW visual elements NOT in the known lists (focus on "object" and "environment").
2. "updatedElements": Known elements (by exact name) that should be updated — e.g. "position" was unknown but is now visible, or a meaningful description improvement. Only include if there is a real improvement. Use the EXACT same name as the known element.
3. "updatedLocation": Only if the image reveals a clearer spatial arrangement than the current layout description. Provide a new "spatialComposition" string. Omit this key entirely if no improvement is needed.

Respond with JSON:
{
  "newElements": [
    {
      "name": "short element name",
      "visualDescription": "visual identity: colors, textures, shapes, proportions, materials",
      "category": "object" | "environment" | "lighting" | "texture",
      "position": "room-space coordinate (e.g. right wall between entrance and kitchen door)"
    }
  ],
  "updatedElements": [
    {
      "name": "exact name of existing element",
      "visualDescription": "updated or unchanged description",
      "category": "object" | "environment" | "lighting" | "texture",
      "position": "now-known position from the image"
    }
  ],
  "updatedLocation": {
    "spatialComposition": "updated verbal floor plan"
  }
}`;
}
