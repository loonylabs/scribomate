/**
 * Builds the style reference header for TTI prompts.
 *
 * Instructs the image model to adopt the art style from the provided reference images
 * without copying their content.
 *
 * Supports two calling conventions:
 * - `buildStyleRefHeader(count)` — legacy, for character-image/thumbnail/cover routes (global style refs only)
 * - `buildStyleRefHeader({ globalStyleRefCount, momentStyleRefCount })` — for section-image route
 *
 * Used by character-image, section-image, thumbnail, and cover generation routes.
 *
 * @returns The header string to prepend to the TTI prompt, or empty string if no refs
 */

export interface StyleRefHeaderOptions {
  /** Number of global (predefined) style reference images (0 or 1) */
  globalStyleRefCount: number;
  /** Number of moment style reference images — previously generated scene used as style anchor (0 or 1) */
  momentStyleRefCount: number;
  /** Number of moment mood reference images — color/light mood only, no poses or composition (0 or 1) */
  momentMoodRefCount: number;
}

/** Returns total number of style-related reference images (for computing offset in buildRawModePrompt) */
export function getStyleRefTotalCount(options: StyleRefHeaderOptions): number {
  return options.globalStyleRefCount + options.momentStyleRefCount + options.momentMoodRefCount;
}

export function buildStyleRefHeader(input: StyleRefHeaderOptions | number): string {
  // Legacy overload: plain number = global style refs only
  if (typeof input === 'number') {
    return buildGlobalOnlyHeader(input);
  }

  const { globalStyleRefCount, momentStyleRefCount, momentMoodRefCount } = input;
  const total = globalStyleRefCount + momentStyleRefCount + momentMoodRefCount;
  if (total === 0) return '';

  // Mood ref present — either alone or combined with global style ref
  if (momentMoodRefCount > 0) {
    if (globalStyleRefCount > 0) {
      return buildCombinedMoodHeader();
    }
    return buildMoodRefHeader();
  }

  // Both global + moment style ref
  if (globalStyleRefCount > 0 && momentStyleRefCount > 0) {
    return buildCombinedHeader();
  }

  // Global only (same as legacy)
  if (globalStyleRefCount > 0) {
    return buildGlobalOnlyHeader(globalStyleRefCount);
  }

  // Moment style ref only (promoted to FIRST position)
  return buildMomentOnlyHeader();
}

/** Header for global style refs only (legacy behavior) */
function buildGlobalOnlyHeader(count: number): string {
  if (count === 0) return '';

  return `Draw the following in the EXACT art style shown in the FIRST reference image.
The FIRST reference image defines the target art style only:
- DO copy: line work, coloring technique, shading, texture, overall aesthetic
- DO match the exact medium (e.g., 3D render, watercolor, 2D vector) of the FIRST reference image.
- DO NOT copy: characters, objects, or scene content from the FIRST reference image`;
}

/** Header when both global style ref (FIRST) and moment style ref (SECOND) are present */
function buildCombinedHeader(): string {
  return `Draw the following in the EXACT art style shown in the FIRST and SECOND reference image.
The FIRST reference image defines the target art style palette.
The SECOND reference image is a style consistency reference — extract only its rendering style, lighting mood, and color grading.
- DO copy: line work, coloring technique, shading, texture, overall aesthetic from BOTH style sources
- DO match the exact medium (e.g., 3D render, watercolor, 2D vector)
- DO NOT copy: characters, objects, scene layout, composition, or background elements from style reference images`;
}

/** Header when only a moment style ref is present (no global style ref) — promoted to FIRST */
function buildMomentOnlyHeader(): string {
  return `Draw the following in the EXACT art style shown in the FIRST reference image.
The FIRST reference image is a style consistency reference — extract only its rendering style, lighting mood, and color grading.
- DO copy: line work, coloring technique, shading, texture, overall aesthetic
- DO match the exact medium (e.g., 3D render, watercolor, 2D vector)
- DO NOT copy: characters, objects, scene layout, composition, or background elements from the FIRST reference image`;
}

/** Header when only a mood reference image is present — color/light mood only, no structure */
function buildMoodRefHeader(): string {
  return `Draw the following scene. The FIRST reference image is provided for MOOD REFERENCE ONLY.
From the FIRST reference image, extract ONLY:
- The ambient color temperature (warm/cool/neutral tones)
- The dominant color palette (2-4 main colors)
- The overall lighting direction and quality (e.g., side-lit, diffused, dramatic, soft)
- The general atmosphere and emotional tone
DO NOT copy from the FIRST reference image:
- Any poses, gestures, body positions, or figure placements
- Spatial layout, room composition, or scene framing
- Objects, furniture, props, or environmental details
- Patterns, textures, or surface details
- Any structural, compositional, or spatial elements
The FIRST reference image informs MOOD AND COLOR ONLY. The scene composition must come entirely from the text description below.`;
}

/** Header when global style ref (FIRST) and mood ref (SECOND) are both present */
function buildCombinedMoodHeader(): string {
  return `Draw the following in the EXACT art style shown in the FIRST reference image.
The FIRST reference image defines the target art style palette and rendering technique.
The SECOND reference image is provided for MOOD REFERENCE ONLY — extract only its color temperature, dominant palette, and ambient lighting mood.
- DO copy from FIRST: line work, coloring technique, shading, texture, overall aesthetic and medium
- DO extract from SECOND: color temperature, dominant palette, ambient lighting mood
- DO NOT copy from SECOND: poses, composition, spatial layout, objects, or any structural elements`;
}
