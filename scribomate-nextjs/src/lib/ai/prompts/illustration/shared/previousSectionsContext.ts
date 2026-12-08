/**
 * Shared prompt helper for building cross-section context blocks.
 *
 * Used by both extract-section-moments and discover-section-moment prompts
 * to provide the LLM with previously extracted moment metadata for
 * consistent scene location IDs and reference moment suggestions.
 */

import type { PreviousSectionContext } from '@/shared/types/tti.scene.types';

/**
 * Builds a formatted text block describing previously extracted moments.
 * Returns empty string if no previous sections are provided.
 *
 * The format is designed for LLM consumption — each moment's metadata
 * is structured so the model can reuse location IDs and suggest refMoments.
 */
export function buildPreviousSectionsBlock(
  previousSections?: PreviousSectionContext[]
): string {
  if (!previousSections || previousSections.length === 0) {
    return '';
  }

  const sectionBlocks = previousSections.map((section) => {
    const momentLines = section.moments.map((m, mIdx) => {
      const parts: string[] = [];
      parts.push(`  Moment ${mIdx}: "${m.title}"`);
      parts.push(`    Description: ${m.description}`);

      if (m.sceneLocation) {
        parts.push(`    Location: ${m.sceneLocation.id} ("${m.sceneLocation.name}")`);
      }

      if (m.sceneElements && m.sceneElements.length > 0) {
        const elementStrs = m.sceneElements.map(
          (e) => `${e.name} [${e.category}]`
        );
        parts.push(`    Elements: ${elementStrs.join(', ')}`);
      }

      if (m.characterIds && m.characterIds.length > 0) {
        parts.push(`    Characters: ${m.characterIds.join(', ')}`);
      }

      if (m.mood) {
        parts.push(`    Mood: ${m.mood}`);
      }

      return parts.join('\n');
    });

    return `--- Section ${section.sectionIndex + 1}: "${section.title}" ---\n${momentLines.join('\n\n')}`;
  });

  return `\nPREVIOUSLY EXTRACTED MOMENTS (use for refMoments + sceneLocation consistency):\n\n${sectionBlocks.join('\n\n')}`;
}
