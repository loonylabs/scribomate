/**
 * Image utility functions for working with EntityImageData.
 *
 * @since World Editor Restructure
 */

import type { EntityImageData } from '@/shared/types/tti.character.types';

/**
 * Get the active (currently selected) image URL from EntityImageData.
 *
 * @param imageData - The EntityImageData object containing images array and activeImageIndex
 * @returns The URL of the active image, or null if no images exist
 *
 * @example
 * const imageUrl = getActiveImageUrl(entity.imageData);
 * if (imageUrl) {
 *   return <img src={imageUrl} alt="Character" />;
 * }
 */
export function getActiveImageUrl(imageData: EntityImageData | null | undefined): string | null {
  if (!imageData?.images?.length) return null;
  const activeIdx = imageData.activeImageIndex ?? 0;
  const activeImage = imageData.images[activeIdx] || imageData.images[0];
  return activeImage?.imageUrl || null;
}
