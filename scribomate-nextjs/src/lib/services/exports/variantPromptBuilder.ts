/**
 * Shared wrapper-prompt builders for image variant generation.
 * Extracted from character-image-variant and section-image-variant initiate routes
 * so that the preview endpoint shows the identical final prompt.
 */

/**
 * Wrapper prompt for a fresh character image generated WITH an identity reference.
 * The reference is an anchor for character identity; the description is authoritative
 * and overrides the reference on any conflicting visual attribute.
 * Only applied when an identity ref is present — without ref the raw optimizedPrompt
 * is used unchanged.
 */
export function buildCharacterIdentityPrompt(description: string): string {
  return [
    "CHARACTER IDENTITY REFERENCE: The reference image shows this character as they have appeared before. Use it ONLY to anchor who this character is — their core identity and recognizable essence.",
    '',
    'APPEARANCE DESCRIPTION (authoritative):',
    description,
    '',
    'The description above defines exactly how the character must look in THIS image and overrides the reference wherever they differ — including age, body type, size, proportions, clothing, accessories, and all other visual details.',
    '',
    'Do not copy pose, background, composition, or framing from the reference unless the description explicitly asks for it.',
  ].join('\n');
}

/**
 * Wrapper prompt for character image variants.
 * The source image is always passed as reference.
 */
export function buildCharacterVariationPrompt(variationPrompt: string): string {
  return [
    'SOURCE IMAGE: This is the original character image to modify.',
    '',
    `INSTRUCTION: Create a variation of this character image with the following change: ${variationPrompt}`,
    '',
    'Keep the character identity, style, and all other aspects as close to the original as possible.',
    'Only change what is explicitly requested in the instruction above.',
  ].join('\n');
}

/**
 * Wrapper prompt for moment / section image variants.
 * Two modes:
 *  - Without context ref: simple edit on the source image.
 *  - With context ref: DO / DO NOT pattern using a second reference image.
 */
export function buildMomentVariationPrompt(
  variationPrompt: string,
  hasContextRef?: boolean
): string {
  if (!hasContextRef) {
    return [
      'SOURCE IMAGE: This is the original image to modify.',
      '',
      `INSTRUCTION: Create a variation of this image with the following change: ${variationPrompt}`,
      '',
      'Keep all other aspects of the image (composition, style, colors, background) as close to the original as possible.',
      'Only change what is explicitly requested in the instruction above.',
    ].join('\n');
  }

  return [
    'Modify the FIRST reference image (SOURCE) using the SECOND reference image (CONTEXT REFERENCE) as visual context.',
    '',
    `TASK: ${variationPrompt}`,
    '',
    'The SECOND reference image is visual context only:',
    '- DO extract: ONLY what the TASK above explicitly asks for',
    '- DO NOT copy: characters, objects, scene layout, composition, background elements, or any other visual details — UNLESS the TASK explicitly requests them',
    '',
    'The FIRST reference image (SOURCE) is the base:',
    '- DO preserve: all subjects, objects, shapes, structures, scenery, composition, layout, and perspective',
    '- DO NOT alter anything that the TASK does not explicitly mention',
  ].join('\n');
}
