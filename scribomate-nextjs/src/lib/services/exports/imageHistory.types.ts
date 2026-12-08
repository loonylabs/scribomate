/**
 * Shared types for image history responses.
 * Extracted from /api/images/history route so that consumers (components,
 * hooks, utils, and sibling routes) can import without depending on a route file.
 */

export interface HistoryImage {
  id: string;
  signedUrl: string;
  storagePath: string;
  prompt?: string;
  model?: string;
  createdAt: string;
  isCurrent: boolean;
  /** Storage path of the source image this variant was created from (only for variants) */
  variantOf?: string;
  /** User-provided edit prompt for the variant (only for variants) */
  variantPrompt?: string;
  /** Section ID this image belongs to (from export job row) */
  sectionId?: string;
  /** Outfit ID this image was generated for */
  outfitId?: string;
}
