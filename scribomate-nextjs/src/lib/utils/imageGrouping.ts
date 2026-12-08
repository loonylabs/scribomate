/**
 * Image Grouping Utilities
 *
 * Shared pure-function utilities for grouping images by base/variant relationship.
 * Used by ImageSwapModal, CreateVariantModal, and ImagePickerModal.
 *
 * Key concept: `variantOf` points to the source image's storagePath.
 * A "base" image has no `variantOf`. Variants can chain (variant of variant),
 * so we traverse the chain to find the true root base.
 *
 * @since Image Variant Grouping Fix
 */

import type { HistoryImage } from '@/lib/hooks/illustration/useImageHistory';

// =============================================================================
// Types
// =============================================================================

/** A base image grouped with all its variants */
export interface ImageGroup {
  base: HistoryImage;
  variants: HistoryImage[];
}

// =============================================================================
// Functions
// =============================================================================

/**
 * Traverse the `variantOf` chain backward to find the true root base image.
 *
 * If `startStoragePath` belongs to a variant, follows the chain until it finds
 * an image with no `variantOf` (the root base).
 *
 * @param images - All available images
 * @param startStoragePath - The storage path to start from
 * @returns The root base HistoryImage, or the image at startStoragePath if no chain exists
 */
export function findBaseImage(
  images: HistoryImage[],
  startStoragePath: string
): HistoryImage | undefined {
  const byPath = new Map(images.map((img) => [img.storagePath, img]));

  let current = byPath.get(startStoragePath);
  if (!current) return undefined;

  const visited = new Set<string>();
  let iterations = 0;
  const MAX_ITERATIONS = 10;

  while (current.variantOf && iterations < MAX_ITERATIONS) {
    // Circular reference protection
    if (visited.has(current.storagePath)) break;
    visited.add(current.storagePath);

    const parent = byPath.get(current.variantOf);
    if (!parent) break; // Parent not in image set — current is effective base
    current = parent;
    iterations++;
  }

  return current;
}

/**
 * Group ALL images by their base/variant relationship.
 *
 * - Finds the true root base for every image (traversing `variantOf` chains)
 * - Groups variants under their root base
 * - Optionally sorts the group containing `activeStoragePath` first
 *
 * @param images - All available images (including the active/current one)
 * @param activeStoragePath - Optional storage path of the currently active image (sorted first)
 * @returns Array of ImageGroups, with the active group first if specified
 */
export function groupImagesByBase(
  images: HistoryImage[],
  activeStoragePath?: string
): ImageGroup[] {
  if (images.length === 0) return [];

  const byPath = new Map(images.map((img) => [img.storagePath, img]));

  // For each image, find its root base
  const rootMap = new Map<string, string>(); // imagePath → rootBasePath
  for (const img of images) {
    const base = findBaseImage(images, img.storagePath);
    rootMap.set(img.storagePath, base?.storagePath ?? img.storagePath);
  }

  // Group by root base path
  const groupMap = new Map<string, HistoryImage[]>();
  for (const img of images) {
    const rootPath = rootMap.get(img.storagePath)!;
    const group = groupMap.get(rootPath) || [];
    group.push(img);
    groupMap.set(rootPath, group);
  }

  // Build ImageGroup array
  const groups: ImageGroup[] = [];
  for (const [rootPath, members] of groupMap) {
    const base = byPath.get(rootPath);
    if (!base) continue;

    const variants = members
      .filter((m) => m.storagePath !== rootPath)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    groups.push({ base, variants });
  }

  // Sort: active group first (if specified)
  if (activeStoragePath) {
    const activeRoot = rootMap.get(activeStoragePath);
    groups.sort((a, b) => {
      const aIsActive = a.base.storagePath === activeRoot ? -1 : 0;
      const bIsActive = b.base.storagePath === activeRoot ? -1 : 0;
      return aIsActive - bIsActive;
    });
  }

  return groups;
}
