/**
 * useAiSuggestedPositions Hook
 *
 * Calculates AI-suggested image positions based on anchor context.
 * Suggestions are calculated on mount (NOT persisted) and recalculated
 * when section content or moments change.
 *
 * @since PDF Image Positioning Feature v1.0
 */

'use client';

import { useMemo } from 'react';
import { findAnchorPosition } from '@/lib/utils/textAnchorMatcher';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { SuggestedImagePosition } from '@/shared/types/tti.layout.types';
import { logger } from '@/lib/logging';

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Split content into paragraphs and return their boundaries.
 */
interface ParagraphBoundary {
  index: number;
  startPos: number;
  endPos: number;
  text: string;
}

function splitIntoParagraphs(content: string): ParagraphBoundary[] {
  if (!content || content.trim().length === 0) {
    return [];
  }

  const paragraphs: ParagraphBoundary[] = [];
  const rawParagraphs = content.split(/\n\n+/);
  let currentPos = 0;

  for (let i = 0; i < rawParagraphs.length; i++) {
    const p = rawParagraphs[i];
    const trimmed = p.trim();
    if (trimmed.length > 0) {
      const startPos = content.indexOf(p, currentPos);
      const endPos = startPos + p.length;
      paragraphs.push({
        index: paragraphs.length,
        startPos,
        endPos,
        text: trimmed,
      });
      currentPos = endPos;
    }
  }

  return paragraphs;
}

/**
 * Convert a character position to a paragraph index.
 * Returns the index of the paragraph that the position falls after.
 * -1 means before the first paragraph.
 */
function charPositionToParagraphIndex(
  paragraphs: ParagraphBoundary[],
  charPos: number
): number {
  if (paragraphs.length === 0) {
    return -1;
  }

  // If position is before or at the start of the first paragraph
  if (charPos <= paragraphs[0].startPos) {
    return -1;
  }

  // Find which paragraph the position falls into or after
  for (let i = 0; i < paragraphs.length; i++) {
    const paragraph = paragraphs[i];
    const nextParagraph = paragraphs[i + 1];

    // Position is within this paragraph
    if (charPos > paragraph.startPos && charPos <= paragraph.endPos) {
      return i;
    }

    // Position is between this paragraph and the next
    if (nextParagraph && charPos > paragraph.endPos && charPos <= nextParagraph.startPos) {
      return i;
    }
  }

  // Position is after all paragraphs
  return paragraphs.length - 1;
}

// ============================================
// HOOK
// ============================================

export interface UseAiSuggestedPositionsProps {
  /** Section ID for logging */
  sectionId: string;
  /** Section content for paragraph splitting */
  sectionContent: string;
  /** Moments with anchor context */
  moments: SectionMoment[];
}

export interface UseAiSuggestedPositionsReturn {
  /** AI-suggested positions for moments with anchor context */
  suggestions: SuggestedImagePosition[];
  /** Paragraphs extracted from content */
  paragraphs: ParagraphBoundary[];
}

/**
 * useAiSuggestedPositions Hook
 *
 * Calculates AI-suggested positions based on moment anchor context.
 * Returns suggestions with paragraph indices for snap zone positioning.
 */
export function useAiSuggestedPositions({
  sectionId,
  sectionContent,
  moments,
}: UseAiSuggestedPositionsProps): UseAiSuggestedPositionsReturn {
  // Memoize paragraphs
  const paragraphs = useMemo(() => {
    return splitIntoParagraphs(sectionContent);
  }, [sectionContent]);

  // Memoize suggestions calculation
  const suggestions = useMemo(() => {
    if (!sectionContent || moments.length === 0 || paragraphs.length === 0) {
      return [];
    }

    const result: SuggestedImagePosition[] = [];

    for (const moment of moments) {
      // Skip moments without anchor context or without images
      if (!moment.anchorContext?.end || !moment.image?.imageUrl) {
        continue;
      }

      // Find the anchor position in the content
      const anchorResult = findAnchorPosition(sectionContent, moment.anchorContext.end);

      if (anchorResult && anchorResult.confidence > 0) {
        // Convert character position to paragraph index
        const paragraphIndex = charPositionToParagraphIndex(paragraphs, anchorResult.position);

        result.push({
          momentId: moment.id,
          afterParagraphIndex: paragraphIndex,
          confidence: anchorResult.confidence,
        });

        logger.debug('[useAiSuggestedPositions] Calculated suggestion', {
          context: 'useAiSuggestedPositions',
          metadata: {
            sectionId,
            momentId: moment.id,
            momentTitle: moment.title,
            charPosition: anchorResult.position,
            paragraphIndex,
            confidence: anchorResult.confidence,
            strategy: anchorResult.strategy,
          },
        });
      }
    }

    return result;
  }, [sectionId, sectionContent, moments, paragraphs]);

  return {
    suggestions,
    paragraphs,
  };
}

// Re-export the helper for use in PDF export service
export { charPositionToParagraphIndex, splitIntoParagraphs };
export type { ParagraphBoundary };
