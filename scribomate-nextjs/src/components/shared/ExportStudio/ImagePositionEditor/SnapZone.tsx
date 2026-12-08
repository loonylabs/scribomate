/**
 * SnapZone Component
 *
 * A droppable zone for image placement at a sentence boundary.
 * Empty zones show a "Drop image here" target with a delete button.
 * Zones with content (placed/suggested images) wrap their children.
 *
 * @since PDF Image Positioning Feature v1.0
 * @updated v2.0 - Sentence-level snap points with delete
 */

'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { ImagePlus, Library, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils/cn';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface SnapZoneProps {
  /** Unique ID for the droppable zone */
  id: string;
  /** 0-based paragraph index this zone appears after (-1 for before first paragraph) */
  afterParagraphIndex: number;
  /** Whether an image is being dragged (global drag state) */
  isHighlighted?: boolean;
  /** Whether this zone has a suggested image */
  hasSuggestion?: boolean;
  /** Called when user deletes this snap zone (optional — if not set, no delete button) */
  onDelete?: () => void;
  /**
   * Called when user wants to pick an image from the library for this empty zone.
   * Renders a "Browse Library" button on empty zones when set; ignored when the
   * zone already has placed/suggested images as children.
   */
  onPickFromLibrary?: () => void;
  /** Children (suggested/placed images) */
  children?: React.ReactNode;
}

export function SnapZone({
  id,
  afterParagraphIndex,
  isHighlighted = false,
  hasSuggestion = false,
  onDelete,
  onPickFromLibrary,
  children,
}: SnapZoneProps) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      type: 'snap-zone',
      afterParagraphIndex,
      snapZoneId: id,
    },
  });

  const isActive = isOver || isHighlighted;

  // Zone with children (placed/suggested images)
  if (children) {
    return (
      <div
        ref={setNodeRef}
        className={cn(
          'relative my-3 rounded-lg border-2 border-dashed transition-all duration-200 group/snapzone',
          isActive
            ? 'border-violet-500 bg-violet-500/10'
            : 'border-violet-400/40 hover:border-violet-500/60'
        )}
      >
        {children}
        {onDelete && (
          <RichTooltip content={t('export.imagePosition.deleteSnapPoint', 'Remove snap point')} size="compact">
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              className="absolute -top-2 -right-2 p-1 rounded-full bg-red-500 text-white opacity-0 group-hover/snapzone:opacity-100 transition-opacity shadow-sm hover:bg-red-600"
            >
              <X className="w-3 h-3" />
            </button>
          </RichTooltip>
        )}
      </div>
    );
  }

  // Empty snap zone — visible drop target
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'relative my-3 py-4 rounded-lg border-2 border-dashed group/snapzone',
        isOver
          ? 'border-violet-500 bg-violet-500/20'
          : 'border-violet-500 bg-violet-100 dark:bg-violet-500/10'
      )}
    >
      <div className="flex flex-col items-center justify-center gap-2 text-violet-600 dark:text-violet-400">
        <div className="flex items-center gap-2">
          <ImagePlus className="w-4 h-4" />
          <span className="text-xs font-medium">
            {isOver
              ? t('export.imagePosition.dropHere', 'Drop here')
              : t('export.imagePosition.dropZoneLabel', 'Drop image here')}
          </span>
        </div>
        {onPickFromLibrary && !isOver && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPickFromLibrary();
            }}
            className="mt-1 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-violet-500 text-white hover:bg-violet-600 transition-colors shadow-sm"
          >
            <Library className="w-3.5 h-3.5" />
            {t('export.imagePosition.browseLibrary', 'Browse Library')}
          </button>
        )}
      </div>
      {onDelete && (
        <RichTooltip content={t('export.imagePosition.deleteSnapPoint', 'Remove snap point')} size="compact">
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="absolute -top-2 -right-2 p-1 rounded-full bg-red-500 text-white opacity-100 lg:opacity-0 lg:group-hover/snapzone:opacity-100 transition-opacity shadow-sm hover:bg-red-600"
          >
            <X className="w-3 h-3" />
          </button>
        </RichTooltip>
      )}
    </div>
  );
}
