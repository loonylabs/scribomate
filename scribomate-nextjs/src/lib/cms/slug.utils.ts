/**
 * Slug Generation Utilities
 *
 * Functions for creating and validating URL-safe slugs.
 * Handles German umlauts and special characters.
 */

/**
 * German umlaut replacements for URL-safe slugs.
 * Applied before general normalization.
 */
const UMLAUT_MAP: Record<string, string> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  Ä: 'ae',
  Ö: 'oe',
  Ü: 'ue',
  ß: 'ss',
};

/** Maximum slug length */
const MAX_SLUG_LENGTH = 100;

/**
 * Generate a URL-safe slug from a title.
 *
 * - Converts to lowercase
 * - Replaces German umlauts (ä→ae, ö→oe, ü→ue, ß→ss)
 * - Replaces non-alphanumeric characters with hyphens
 * - Collapses multiple hyphens
 * - Trims leading/trailing hyphens
 * - Limits to 100 characters
 *
 * @param title - The book title to slugify
 * @returns URL-safe slug string
 *
 * @example
 * generateSlug('Die kleine Hexe') // 'die-kleine-hexe'
 * generateSlug('Märchen für Kinder') // 'maerchen-fuer-kinder'
 */
export function generateSlug(title: string): string {
  let slug = title.toLowerCase();

  // Replace German umlauts
  for (const [umlaut, replacement] of Object.entries(UMLAUT_MAP)) {
    slug = slug.replace(new RegExp(umlaut, 'g'), replacement);
  }

  // Replace non-alphanumeric chars with hyphens, clean up
  slug = slug
    .replace(/[^a-z0-9]+/g, '-') // Non-alphanumeric to hyphens
    .replace(/^-+|-+$/g, '') // Trim leading/trailing hyphens
    .replace(/-{2,}/g, '-'); // Collapse multiple hyphens

  // Limit length
  return slug.substring(0, MAX_SLUG_LENGTH);
}

/**
 * Check if a slug has valid format.
 *
 * Valid slugs:
 * - Lowercase alphanumeric with hyphens
 * - No leading/trailing hyphens
 * - No consecutive hyphens
 * - Max 255 characters
 *
 * @param slug - The slug to validate
 * @returns true if the slug format is valid
 */
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 255;
}
