/**
 * SectionPreview Component
 *
 * Readonly preview of section content with placed images.
 * Shows exactly what will appear in the PDF export.
 *
 * @since PDF Image Positioning Feature v1.0
 */

'use client';

import React, { useMemo } from 'react';
import { ImageIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { splitIntoParagraphs, type ParagraphBoundary } from '@/lib/hooks/illustration/useAiSuggestedPositions';
import { findAnchorPosition } from '@/lib/utils/textAnchorMatcher';
import type { SectionMoment, MomentPlacement } from '@/shared/types/tti.moment.types';
import { cn } from '@/lib/utils/cn';

export interface SectionPreviewProps {
  /** Section content */
  content: string;
  /** Section title */
  title: string;
  /** Selected moments (with images to display) */
  selectedMoments: SectionMoment[];
  /** Confirmed placements */
  momentPlacements: Record<string, MomentPlacement>;
}

/**
 * Convert character position to paragraph index
 */
function charPositionToParagraphIndex(
  paragraphs: ParagraphBoundary[],
  charPos: number
): number {
  if (paragraphs.length === 0) return -1;
  if (charPos <= paragraphs[0].startPos) return -1;

  for (let i = 0; i < paragraphs.length; i++) {
    const paragraph = paragraphs[i];
    const nextParagraph = paragraphs[i + 1];

    if (charPos > paragraph.startPos && charPos <= paragraph.endPos) {
      return i;
    }

    if (nextParagraph && charPos > paragraph.endPos && charPos <= nextParagraph.startPos) {
      return i;
    }
  }

  return paragraphs.length - 1;
}

export function SectionPreview({
  content,
  title,
  selectedMoments,
  momentPlacements,
}: SectionPreviewProps) {
  const { t } = useTranslation();

  // Split content into paragraphs
  const paragraphs = useMemo(() => splitIntoParagraphs(content), [content]);

  // Calculate image positions (either from overrides or anchor matching)
  const imagesByParagraph = useMemo(() => {
    const result: Map<number, SectionMoment[]> = new Map();

    for (const moment of selectedMoments) {
      if (!moment.image?.imageUrl) continue;

      let paragraphIndex: number;

      // Check for position override first
      const override = momentPlacements[moment.id];
      if (override) {
        paragraphIndex = override.afterParagraphIndex;
      } else if (moment.anchorContext?.end) {
        // Fall back to anchor matching
        const anchorResult = findAnchorPosition(content, moment.anchorContext.end);
        paragraphIndex = anchorResult
          ? charPositionToParagraphIndex(paragraphs, anchorResult.position)
          : -1;
      } else {
        // No position info - place at beginning
        paragraphIndex = -1;
      }

      const existing = result.get(paragraphIndex) || [];
      existing.push(moment);
      result.set(paragraphIndex, existing);
    }

    return result;
  }, [selectedMoments, momentPlacements, content, paragraphs]);

  // Render images for a specific position
  const renderImages = (afterParagraphIndex: number) => {
    const images = imagesByParagraph.get(afterParagraphIndex) || [];
    if (images.length === 0) return null;

    return (
      <div className="my-4 space-y-3">
        {images.map((moment) => (
          <div key={moment.id} className="flex justify-center">
            <GDriveImage
              src={moment.image!.imageUrl}
              alt={moment.title}
              className="max-w-full max-h-48 rounded-lg shadow-md object-contain"
            />
          </div>
        ))}
      </div>
    );
  };

  // Empty state
  if (!content || paragraphs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <div className="w-16 h-16 rounded-full bg-surface flex items-center justify-center mb-3">
          <ImageIcon className="w-8 h-8 text-text-muted/50" />
        </div>
        <p className="text-sm text-text-muted">
          {t('export.imagePosition.noContent', 'No content available')}
        </p>
      </div>
    );
  }

  return (
    <div className="prose prose-sm dark:prose-invert max-w-none">
      {/* Section title */}
      <h3 className="text-lg font-semibold text-text-primary mb-4">{title}</h3>

      {/* Images before first paragraph */}
      {renderImages(-1)}

      {/* Paragraphs with images */}
      {paragraphs.map((paragraph, index) => (
        <React.Fragment key={index}>
          <p className={cn(
            'text-text-primary leading-relaxed',
            index > 0 && 'mt-4'
          )}>
            {paragraph.text}
          </p>
          {renderImages(index)}
        </React.Fragment>
      ))}
    </div>
  );
}
