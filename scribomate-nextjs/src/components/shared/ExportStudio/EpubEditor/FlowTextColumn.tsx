/**
 * FlowTextColumn — Left column of the EPUB Flow Editor.
 *
 * Renders section text as flowing paragraphs with inline page break markers.
 * Text is read-only (layout-only) — content editing happens in Section Creator.
 *
 * @since EPUB Flow Editor v2.0
 */

'use client';

import React, { useMemo, useCallback } from 'react';
import { ImageIcon } from 'lucide-react';
import type { EpubPageBreak, EpubPageConfig } from '@/shared/types/tti.layout.types';
import { splitIntoParagraphs, splitIntoSentences } from '@/lib/utils/textSplit.utils';
import { PageBreakInsertMarker } from './PageBreakInsertMarker';
import { PageBreakDivider } from './PageBreakDivider';
import { cn } from '@/lib/utils';

export interface FlowTextColumnProps {
  sectionContent: string;
  sectionName: string;
  pageBreaks: EpubPageBreak[];
  pageConfigs: Record<number, EpubPageConfig>;
  selectedSegmentIndex: number;
  onSelectSegment: (index: number) => void;
  onInsertPageBreak: (paragraphIndex: number, sentenceIndex?: number) => void;
  onRemovePageBreak: (breakId: string) => void;
  /** Base page number for this section (1-based, accounts for previous sections) */
  basePageNumber: number;
}

interface BreakAtPosition {
  id: string;
  afterParagraph: number;
  afterSentence?: number;
}

/**
 * Compute which segment index a given paragraph/sentence falls into,
 * based on sorted break positions.
 */
function getSegmentIndex(
  paragraphIndex: number,
  sentenceIndex: number,
  breaks: BreakAtPosition[]
): number {
  let seg = 0;
  for (const br of breaks) {
    if (
      paragraphIndex > br.afterParagraph ||
      (paragraphIndex === br.afterParagraph &&
        (br.afterSentence === undefined || sentenceIndex > br.afterSentence))
    ) {
      seg++;
    }
  }
  return seg;
}

export function FlowTextColumn({
  sectionContent,
  sectionName,
  pageBreaks,
  pageConfigs,
  selectedSegmentIndex,
  onSelectSegment,
  onInsertPageBreak,
  onRemovePageBreak,
  basePageNumber,
}: FlowTextColumnProps) {
  const paragraphs = useMemo(
    () => splitIntoParagraphs(sectionContent),
    [sectionContent]
  );

  const paragraphSentences = useMemo(
    () => paragraphs.map((p) => splitIntoSentences(p)),
    [paragraphs]
  );

  // Sorted break positions
  const sortedBreaks: BreakAtPosition[] = useMemo(
    () =>
      [...pageBreaks]
        .sort((a, b) => {
          if (a.paragraphIndex !== b.paragraphIndex)
            return a.paragraphIndex - b.paragraphIndex;
          return (a.sentenceIndex ?? Infinity) - (b.sentenceIndex ?? Infinity);
        })
        .map((b) => ({
          id: b.id,
          afterParagraph: b.paragraphIndex,
          afterSentence: b.sentenceIndex,
        })),
    [pageBreaks]
  );

  // Build a set of break positions for quick lookup
  const breakPositionSet = useMemo(() => {
    const set = new Map<string, string>(); // "pIdx-sIdx" → breakId
    for (const b of sortedBreaks) {
      const key =
        b.afterSentence !== undefined
          ? `${b.afterParagraph}-${b.afterSentence}`
          : `${b.afterParagraph}-end`;
      set.set(key, b.id);
    }
    return set;
  }, [sortedBreaks]);

  const handleClickSegment = useCallback(
    (paragraphIndex: number, sentenceIndex: number) => {
      const idx = getSegmentIndex(paragraphIndex, sentenceIndex, sortedBreaks);
      onSelectSegment(idx);
    },
    [sortedBreaks, onSelectSegment]
  );

  // Total segments = breaks + 1
  const totalSegments = sortedBreaks.length + 1;

  return (
    <div className="space-y-0">
      {/* Section title */}
      <h3 className="text-sm font-semibold text-text-primary mb-3">{sectionName}</h3>

      {paragraphs.map((para, pIdx) => {
        const sentences = paragraphSentences[pIdx];

        // Check for break AFTER this paragraph (paragraph-level)
        const paragraphBreakId = breakPositionSet.get(`${pIdx}-end`);

        return (
          <React.Fragment key={pIdx}>
            {/* Paragraph */}
            <div className="group/paragraph text-sm text-text-primary leading-relaxed">
              {sentences.map((sentence, sIdx) => {
                const segIdx = getSegmentIndex(pIdx, sIdx, sortedBreaks);
                const isSelected = segIdx === selectedSegmentIndex;
                const config = pageConfigs[segIdx];
                const hasImage = !!config?.momentId;

                // Check for sentence-level break after this sentence
                const sentenceBreakId = breakPositionSet.get(`${pIdx}-${sIdx}`);

                return (
                  <React.Fragment key={sIdx}>
                    {/* Sentence text */}
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={() => handleClickSegment(pIdx, sIdx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleClickSegment(pIdx, sIdx);
                        }
                      }}
                      className={cn(
                        'cursor-pointer rounded-sm px-0.5 -mx-0.5 transition-colors',
                        isSelected
                          ? 'bg-violet-500/10'
                          : 'hover:bg-highlight-hover'
                      )}
                    >
                      {sentence}
                    </span>

                    {/* Image indicator badge */}
                    {hasImage && sIdx === 0 && (
                      <span className="inline-flex items-center ml-1 align-middle">
                        <ImageIcon className="w-3 h-3 text-violet-500" />
                      </span>
                    )}

                    {/* Page break insert marker between sentences (not after last) */}
                    {sIdx < sentences.length - 1 && !sentenceBreakId && (
                      <PageBreakInsertMarker
                        onInsert={() => onInsertPageBreak(pIdx, sIdx)}
                      />
                    )}

                    {/* Sentence-level page break divider */}
                    {sentenceBreakId && (
                      <PageBreakDivider
                        pageNumberBefore={basePageNumber + segIdx}
                        pageNumberAfter={basePageNumber + segIdx + 1}
                        onRemove={() => onRemovePageBreak(sentenceBreakId)}
                      />
                    )}

                    {' '}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Paragraph-level break insert marker (between paragraphs) */}
            {!paragraphBreakId && pIdx < paragraphs.length - 1 && (
              <div className="flex justify-center py-1 group/paragraph">
                <PageBreakInsertMarker
                  onInsert={() => onInsertPageBreak(pIdx)}
                />
              </div>
            )}

            {/* Paragraph-level page break divider */}
            {paragraphBreakId && (
              <PageBreakDivider
                pageNumberBefore={
                  basePageNumber + getSegmentIndex(pIdx, sentences.length - 1, sortedBreaks)
                }
                pageNumberAfter={
                  basePageNumber +
                  getSegmentIndex(pIdx, sentences.length - 1, sortedBreaks) +
                  1
                }
                onRemove={() => onRemovePageBreak(paragraphBreakId)}
              />
            )}
          </React.Fragment>
        );
      })}

      {/* Summary */}
      <p className="text-xs text-text-muted mt-4 pt-2 border-t border-border">
        {totalSegments} {totalSegments === 1 ? 'page' : 'pages'} &middot;{' '}
        {paragraphs.length} {paragraphs.length === 1 ? 'paragraph' : 'paragraphs'}
      </p>
    </div>
  );
}
