/**
 * SuggestedImage Component
 *
 * Displays an AI-suggested image with ghosted/dashed appearance.
 * Provides confirm and dismiss actions.
 *
 * @since PDF Image Positioning Feature v1.0
 */

'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Check, X, Lightbulb, GripVertical } from 'lucide-react';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils/cn';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface SuggestedImageProps {
  /** Unique ID for the draggable */
  id: string;
  /** Moment ID */
  momentId: string;
  /** Moment title */
  title: string;
  /** Image URL */
  imageUrl: string;
  /** Confidence score (0-1) */
  confidence: number;
  /** Called when user confirms the suggestion */
  onConfirm: () => void;
  /** Called when user dismisses the suggestion */
  onDismiss: () => void;
}

export function SuggestedImage({
  id,
  momentId,
  title,
  imageUrl,
  confidence,
  onConfirm,
  onDismiss,
}: SuggestedImageProps) {
  const { t } = useTranslation();

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id,
    data: {
      type: 'image',
      momentId,
      title,
      imageUrl,
    },
  });

  const style = transform
    ? {
        transform: CSS.Transform.toString(transform),
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'relative flex items-center gap-3 p-3 rounded-lg border-2 border-dashed transition-all',
        isDragging
          ? 'border-violet-500 bg-violet-500/20 opacity-50'
          : 'border-violet-400/50 bg-violet-500/5 hover:border-violet-500/70'
      )}
    >
      {/* Drag handle */}
      <div
        {...attributes}
        {...listeners}
        className="flex-shrink-0 cursor-grab active:cursor-grabbing p-1 rounded hover:bg-violet-500/20"
      >
        <GripVertical className="w-4 h-4 text-violet-500" />
      </div>

      {/* Thumbnail */}
      <div className="flex-shrink-0 w-16 h-16 rounded overflow-hidden opacity-70">
        <GDriveImage
          src={imageUrl}
          alt={title}
          className="w-full h-full object-cover"
        />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-1">
          <Lightbulb className="w-3.5 h-3.5 text-violet-500" />
          <span className="text-xs font-medium text-violet-600 dark:text-violet-400">
            {t('export.imagePosition.suggested', 'Suggested')}
          </span>
          {confidence > 0.7 && (
            <span className="text-xs text-text-muted">
              ({Math.round(confidence * 100)}%)
            </span>
          )}
        </div>
        <p className="text-sm text-text-primary truncate">{title}</p>
      </div>

      {/* Actions */}
      <div className="flex-shrink-0 flex items-center gap-1">
        <RichTooltip content={t('export.imagePosition.confirm', 'Confirm placement')} size="compact">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onConfirm();
            }}
            className="p-1.5 rounded-full bg-green-500/20 text-green-600 hover:bg-green-500/30 transition-colors"
          >
            <Check className="w-4 h-4" />
          </button>
        </RichTooltip>
        <RichTooltip content={t('export.imagePosition.dismiss', 'Dismiss suggestion')} size="compact">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            className="p-1.5 rounded-full bg-red-500/20 text-red-500 hover:bg-red-500/30 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </RichTooltip>
      </div>
    </div>
  );
}
