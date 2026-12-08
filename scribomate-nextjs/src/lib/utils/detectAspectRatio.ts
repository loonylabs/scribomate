/**
 * Detect aspect ratio from image dimensions.
 *
 * Maps dimensions to standard aspect ratios:
 * - 1:1 (square)
 * - 16:9 (landscape)
 * - 9:16 (portrait)
 * - 4:3 (landscape)
 * - 3:4 (portrait)
 */

/**
 * Detect aspect ratio from a loaded HTMLImageElement. Pure / synchronous —
 * URL resolution is the caller's job (e.g. via `useImageElement`), so this
 * stays GDrive-agnostic.
 */
export function detectAspectRatioFromImage(image: HTMLImageElement): string {
  return detectAspectRatioFromDimensions(image.naturalWidth, image.naturalHeight);
}

/**
 * Detect aspect ratio from width/height dimensions
 */
export function detectAspectRatioFromDimensions(width: number, height: number): string {
  const ratio = width / height;

  // Define tolerance for matching standard ratios
  const tolerance = 0.1;

  // Check standard ratios
  if (Math.abs(ratio - 1.0) < tolerance) {
    return '1:1'; // Square
  }

  if (Math.abs(ratio - 16/9) < tolerance) {
    return '16:9'; // Landscape (1.778)
  }

  if (Math.abs(ratio - 9/16) < tolerance) {
    return '9:16'; // Portrait (0.5625)
  }

  if (Math.abs(ratio - 4/3) < tolerance) {
    return '4:3'; // Landscape (1.333)
  }

  if (Math.abs(ratio - 3/4) < tolerance) {
    return '3:4'; // Portrait (0.75)
  }

  // Default to closest standard ratio
  if (ratio > 1.5) {
    return '16:9'; // Wide landscape
  } else if (ratio > 1.1) {
    return '4:3'; // Landscape
  } else if (ratio > 0.9) {
    return '1:1'; // Square-ish
  } else if (ratio > 0.6) {
    return '3:4'; // Portrait
  } else {
    return '9:16'; // Tall portrait
  }
}
