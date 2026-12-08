/**
 * Whiteboard Story Word Count Configuration
 *
 * Two fully independent axes:
 * - Section Count: exact number of sections (1-10)
 * - Section Density: controls ONLY words per section (150 / 200 / 250 / 350 / 500 / 700 / 800)
 *
 * These are intentionally decoupled — changing section count does NOT affect words per section.
 *
 * @module lib/config/whiteboard-story/word-count.config
 */

import type { SectionDensity } from '@/shared/types/whiteboard-story.types';

// ============================================
// SECTION DENSITY — ABSOLUTE WORD COUNTS
// ============================================

/**
 * Absolute word count per section for each density preset.
 * Independent of section count and book type.
 */
export const SECTION_DENSITY_CONFIG: Record<
  SectionDensity,
  { wordsPerSection: number; labelKey: string; descriptionKey: string; adminOnly: boolean }
> = {
  nano:    { wordsPerSection: 150, labelKey: 'whiteboard.story.density.nano',     descriptionKey: 'whiteboard.story.density.nano.description',     adminOnly: false },
  micro:   { wordsPerSection: 200, labelKey: 'whiteboard.story.density.micro',    descriptionKey: 'whiteboard.story.density.micro.description',    adminOnly: false },
  minimal: { wordsPerSection: 250, labelKey: 'whiteboard.story.density.minimal',  descriptionKey: 'whiteboard.story.density.minimal.description',  adminOnly: false },
  compact: { wordsPerSection: 350, labelKey: 'whiteboard.story.density.compact',  descriptionKey: 'whiteboard.story.density.compact.description',  adminOnly: false },
  standard:{ wordsPerSection: 500, labelKey: 'whiteboard.story.density.standard', descriptionKey: 'whiteboard.story.density.standard.description', adminOnly: false },
  detailed:{ wordsPerSection: 700, labelKey: 'whiteboard.story.density.detailed', descriptionKey: 'whiteboard.story.density.detailed.description', adminOnly: false },
  rich:    { wordsPerSection: 800, labelKey: 'whiteboard.story.density.rich',     descriptionKey: 'whiteboard.story.density.rich.description',     adminOnly: true  },
};

// ============================================
// READING TIME
// ============================================

/** TTS narration speed in words per minute — single source of truth for all audio duration estimates */
export const TTS_NARRATION_WPM = 120;

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Get the target word count for a section based on density only.
 *
 * @param _bookType - Ignored (kept for API compatibility)
 * @param density - The section density preset. Defaults to 'standard'.
 * @returns Target word count per section
 */
export function getWordCountTarget(
  _bookType: string,
  density: SectionDensity = 'standard'
): number {
  return SECTION_DENSITY_CONFIG[density].wordsPerSection;
}

/**
 * Get word count range (min/max) for more flexible LLM guidance.
 * Range is +/-15% of target.
 *
 * @param bookType - Ignored (kept for API compatibility)
 * @param density - The section density preset. Defaults to 'standard'.
 * @returns Object with min, target, and max word counts
 */
export function getWordCountRange(
  bookType: string,
  density: SectionDensity = 'standard'
): { min: number; target: number; max: number } {
  const target = getWordCountTarget(bookType, density);
  const variance = 0.15; // +/-15%

  return {
    min: Math.round(target * (1 - variance)),
    target,
    max: Math.round(target * (1 + variance)),
  };
}

/**
 * Get total estimated word count for entire story.
 *
 * @param _bookType - Ignored (kept for API compatibility)
 * @param sectionCount - Number of sections in the story
 * @param density - The section density preset. Defaults to 'standard'.
 * @returns Estimated total word count
 */
export function getEstimatedTotalWords(
  _bookType: string,
  sectionCount: number,
  density: SectionDensity = 'standard'
): number {
  const target = getWordCountTarget(_bookType, density);
  return target * sectionCount;
}

/**
 * Estimate reading time in minutes for a given word count.
 *
 * @param wordCount - Total word count
 * @returns Reading time in minutes (rounded to nearest 0.5)
 */
export function getReadingTimeMinutes(wordCount: number): number {
  const raw = wordCount / TTS_NARRATION_WPM;
  return Math.round(raw * 2) / 2; // Round to nearest 0.5
}

/**
 * Get a formatted reading time string (e.g. "~5 Min." or "~2.5 Min.").
 *
 * @param wordCount - Total word count
 * @returns Formatted reading time string
 */
export function getReadingTimeLabel(wordCount: number): string {
  const minutes = getReadingTimeMinutes(wordCount);
  return `~${minutes} Min.`;
}

/**
 * Get full estimate for a sectionCount+density combination (used by UI for live preview).
 *
 * @param _bookType - Ignored (kept for API compatibility)
 * @param sectionCount - Exact number of sections
 * @param density - The section density preset (determines words per section)
 * @returns Object with per-section and total estimates
 */
export function getSectionCountEstimate(
  _bookType: string,
  sectionCount: number,
  density: SectionDensity = 'standard'
): {
  wordsPerSection: number;
  sectionCount: number;
  totalWords: number;
  readingTime: string;
} {
  const wordsPerSection = SECTION_DENSITY_CONFIG[density].wordsPerSection;
  const totalWords = wordsPerSection * sectionCount;

  return {
    wordsPerSection,
    sectionCount,
    totalWords,
    readingTime: getReadingTimeLabel(totalWords),
  };
}
