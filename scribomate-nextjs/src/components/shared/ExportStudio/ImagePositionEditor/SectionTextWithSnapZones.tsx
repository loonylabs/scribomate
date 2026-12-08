/**
 * SectionTextWithSnapZones Component
 *
 * Displays section text with sentence-level snap points for image placement.
 *
 * Interaction model:
 * - Text is split into paragraphs, then sentences
 * - Between each sentence a subtle "+" button appears on hover
 * - Clicking "+" inserts a visible drop zone (SnapZone) inline at that position
 * - Dropping an image on a snap zone places it there; the snap zone ID encodes
 *   both paragraph index (for persisted storage) and sentence position (for inline display)
 * - The parent tracks momentId→snapPointKey via `momentSnapMap` prop
 *
 * @since Sentence-Level Snap Zones v2.0
 */

'use client';

import React, { useMemo, useCallback } from 'react';
import { SnapZone } from './SnapZone';
import { SuggestedImage } from './SuggestedImage';
import { PlacedImage } from './PlacedImage';
import { SentenceBoundaryMarker } from './SentenceBoundaryMarker';
import type { ParagraphBoundary } from '@/lib/hooks/illustration/useAiSuggestedPositions';
import type { SuggestedImagePosition } from '@/shared/types/tti.layout.types';
import type { MomentPlacement, SectionMoment } from '@/shared/types/tti.moment.types';
import { cn } from '@/lib/utils/cn';

function splitIntoSentences(text: string): string[] {
  const sentenceRegex = /[^.!?]*[.!?]+["'\u201C\u201D\u2018\u2019)]*\s*/g;
  const sentences: string[] = [];
  let match;
  let lastEnd = 0;

  while ((match = sentenceRegex.exec(text)) !== null) {
    const s = match[0].trim();
    if (s.length > 0) {
      sentences.push(s);
      lastEnd = match.index + match[0].length;
    }
  }

  const remaining = text.slice(lastEnd).trim();
  if (remaining.length > 0) sentences.push(remaining);
  if (sentences.length === 0 && text.trim().length > 0) sentences.push(text.trim());

  return sentences;
}

/** Encode a sentence-level position as a string key */
export function makeSnapPointKey(paragraphIndex: number, sentenceIndex: number): string {
  return `p${paragraphIndex}s${sentenceIndex}`;
}

/** Extract the snap point key from a snap zone droppable ID */
export function extractSnapPointKey(snapZoneId: string): string | null {
  const match = snapZoneId.match(/(p\d+s\d+)$/);
  return match ? match[1] : null;
}

export interface SectionTextWithSnapZonesProps {
  sectionId: string;
  paragraphs: ParagraphBoundary[];
  suggestions: SuggestedImagePosition[];
  confirmedPlacements: Record<string, MomentPlacement>;
  moments: SectionMoment[];
  dismissedSuggestions: Set<string>;
  onConfirmSuggestion: (momentId: string, afterParagraphIndex: number) => void;
  onDismissSuggestion: (momentId: string) => void;
  onRemovePosition: (momentId: string) => void;
  activeDragId?: string | null;
  /**
   * Map of momentId → snapPointKey for sentence-level placement tracking.
   * Managed by the parent (ImagePositionEditor). When a moment has an entry here,
   * its PlacedImage renders in the corresponding inline snap zone instead of the
   * paragraph-end auto zone.
   */
  momentSnapMap: Record<string, string>;
  /** Persisted empty snap point keys for this section */
  persistedEmptySnapPoints: string[];
  /** Callback to persist a new empty snap point */
  onAddEmptySnapPoint: (snapPointKey: string) => void;
  /** Callback to remove a persisted empty snap point */
  onRemoveEmptySnapPoint: (snapPointKey: string) => void;
  /**
   * Optional callback to open a library picker for an empty snap zone. Both
   * the `snapPointKey` and the `afterParagraphIndex` are passed up so the
   * parent can pin the chosen image at the right position without re-parsing.
   */
  onPickFromLibrary?: (snapPointKey: string, afterParagraphIndex: number) => void;
}

export function SectionTextWithSnapZones({
  sectionId,
  paragraphs,
  suggestions,
  confirmedPlacements,
  moments,
  dismissedSuggestions,
  onConfirmSuggestion,
  onDismissSuggestion,
  onRemovePosition,
  activeDragId,
  momentSnapMap,
  persistedEmptySnapPoints,
  onAddEmptySnapPoint,
  onRemoveEmptySnapPoint,
  onPickFromLibrary,
}: SectionTextWithSnapZonesProps) {
  const momentMap = new Map(moments.map((m) => [m.id, m]));

  // All active snap points: persisted empty ones + ones that have images placed
  const manualSnapPoints = useMemo(() => {
    const set = new Set(persistedEmptySnapPoints);
    // Also include snap points that have images placed on them
    for (const snapKey of Object.values(momentSnapMap)) {
      set.add(snapKey);
    }
    return set;
  }, [persistedEmptySnapPoints, momentSnapMap]);

  const paragraphSentences = useMemo(() => {
    return paragraphs.map((p) => splitIntoSentences(p.text));
  }, [paragraphs]);

  // Which paragraph indices have AI suggestions
  const suggestionParagraphs = useMemo(() => {
    const indices = new Set<number>();
    for (const suggestion of suggestions) {
      if (!dismissedSuggestions.has(suggestion.momentId) && !confirmedPlacements[suggestion.momentId]) {
        indices.add(suggestion.afterParagraphIndex);
      }
    }
    return indices;
  }, [suggestions, dismissedSuggestions, confirmedPlacements]);

  // Build map: snapPointKey → momentIds placed there
  const snapPointMoments = useMemo(() => {
    const map: Record<string, string[]> = {};

    for (const [momentId, placement] of Object.entries(confirmedPlacements)) {
      const snapKey = momentSnapMap[momentId];
      const targetKey = snapKey || `auto-${placement.afterParagraphIndex}`;
      if (!map[targetKey]) map[targetKey] = [];
      map[targetKey].push(momentId);
    }

    return map;
  }, [confirmedPlacements, momentSnapMap]);

  const handleCreateSnapPoint = useCallback((paragraphIndex: number, sentenceIndex: number) => {
    const key = makeSnapPointKey(paragraphIndex, sentenceIndex);
    onAddEmptySnapPoint(key);
  }, [onAddEmptySnapPoint]);

  const handleDeleteSnapPoint = useCallback((snapKey: string) => {
    onRemoveEmptySnapPoint(snapKey);
    // Also remove any images placed at this snap point
    const momentIds = Object.entries(momentSnapMap)
      .filter(([, key]) => key === snapKey)
      .map(([id]) => id);
    for (const momentId of momentIds) {
      onRemovePosition(momentId);
    }
  }, [momentSnapMap, onRemovePosition, onRemoveEmptySnapPoint]);

  const hasManualSnapPoint = useCallback((paragraphIndex: number, sentenceIndex: number): boolean => {
    return manualSnapPoints.has(makeSnapPointKey(paragraphIndex, sentenceIndex));
  }, [manualSnapPoints]);

  // Get placed moments for a snap point
  const getMomentsForSnapPoint = (snapKey: string) => {
    return (snapPointMoments[snapKey] || [])
      .map((id) => {
        const moment = momentMap.get(id);
        if (!moment?.image?.imageUrl) return null;
        return { momentId: id, moment };
      })
      .filter(Boolean) as Array<{ momentId: string; moment: SectionMoment }>;
  };

  // Get AI suggestions for a paragraph
  const getSuggestionsForParagraph = (afterParagraphIndex: number) => {
    return suggestions
      .filter(
        (s) =>
          s.afterParagraphIndex === afterParagraphIndex &&
          !dismissedSuggestions.has(s.momentId) &&
          !confirmedPlacements[s.momentId]
      )
      .map((s) => {
        const moment = momentMap.get(s.momentId);
        if (!moment?.image?.imageUrl) return null;
        return { momentId: s.momentId, confidence: s.confidence, moment };
      })
      .filter(Boolean) as Array<{ momentId: string; confidence: number; moment: SectionMoment }>;
  };

  const renderSnapZone = (
    afterParagraphIndex: number,
    snapKey: string,
    options: { showSuggestions: boolean; isManual: boolean }
  ) => {
    const zoneId = `snap-zone-${sectionId}-${snapKey}`;
    const placedMoments = getMomentsForSnapPoint(snapKey);
    const suggestedMoments = options.showSuggestions
      ? getSuggestionsForParagraph(afterParagraphIndex)
      : [];
    const hasContent = placedMoments.length > 0 || suggestedMoments.length > 0;

    return (
      <SnapZone
        key={zoneId}
        id={zoneId}
        afterParagraphIndex={afterParagraphIndex}
        isHighlighted={!!activeDragId}
        hasSuggestion={suggestedMoments.length > 0}
        onDelete={options.isManual ? () => handleDeleteSnapPoint(snapKey) : undefined}
        onPickFromLibrary={
          !hasContent && onPickFromLibrary
            ? () => onPickFromLibrary(snapKey, afterParagraphIndex)
            : undefined
        }
      >
        {hasContent ? (
          <div className="space-y-2 p-2">
            {placedMoments.map(({ momentId, moment }) => (
              <PlacedImage
                key={`placed-${momentId}`}
                id={`placed-${momentId}`}
                momentId={momentId}
                title={moment.title}
                imageUrl={moment.image!.imageUrl}
                onRemove={() => onRemovePosition(momentId)}
              />
            ))}
            {suggestedMoments.map(({ momentId, confidence, moment }) => (
              <SuggestedImage
                key={`suggested-${momentId}`}
                id={`suggested-${momentId}`}
                momentId={momentId}
                title={moment.title}
                imageUrl={moment.image!.imageUrl}
                confidence={confidence}
                onConfirm={() => onConfirmSuggestion(momentId, afterParagraphIndex)}
                onDismiss={() => onDismissSuggestion(momentId)}
              />
            ))}
          </div>
        ) : undefined}
      </SnapZone>
    );
  };

  return (
    <div>
      {paragraphs.map((paragraph, pIdx) => {
        const sentences = paragraphSentences[pIdx];
        const hasSuggestions = suggestionParagraphs.has(pIdx);
        const autoKey = `auto-${pIdx}`;
        const hasAutoContent =
          hasSuggestions || (snapPointMoments[autoKey]?.length ?? 0) > 0;

        return (
          <div
            key={`paragraph-${pIdx}`}
            className={cn('group/paragraph', pIdx > 0 && 'mt-4')}
          >
            {sentences.map((sentence, sIdx) => {
              const snapKey = makeSnapPointKey(pIdx, sIdx);
              const hasManual = hasManualSnapPoint(pIdx, sIdx);

              return (
                <React.Fragment key={`s-${pIdx}-${sIdx}`}>
                  <span className="text-text-primary leading-relaxed">
                    {sentence}{' '}
                  </span>

                  {hasManual && renderSnapZone(pIdx, snapKey, { showSuggestions: false, isManual: true })}

                  {!hasManual && (
                    <SentenceBoundaryMarker
                      onCreateSnapPoint={() => handleCreateSnapPoint(pIdx, sIdx)}
                    />
                  )}
                </React.Fragment>
              );
            })}

            {hasAutoContent && renderSnapZone(pIdx, autoKey, { showSuggestions: true, isManual: false })}
          </div>
        );
      })}
    </div>
  );
}
