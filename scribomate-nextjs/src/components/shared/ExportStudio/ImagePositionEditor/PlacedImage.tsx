/**
 * PlacedImage Component
 *
 * Displays a confirmed/placed image with solid appearance.
 * Provides remove action and can be dragged to a new position.
 *
 * @since PDF Image Positioning Feature v1.0
 */

'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { X, GripVertical, Check } from 'lucide-react';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils/cn';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface PlacedImageProps {
  /** Unique ID for the draggable */
  id: string;
  /** Moment ID */
  momentId: string;
  /** Moment title */
  title: string;
  /** Image URL */
  imageUrl: string;
  /** Called when user removes the image from this position */
  onRemove: () => void;
}

export function PlacedImage({
  id,
  momentId,
  title,
  imageUrl,
  onRemove,
}: PlacedImageProps) {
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
        'relative flex items-center gap-3 p-3 rounded-lg border-2 transition-all',
        isDragging
          ? 'border-violet-500 bg-violet-500/20 opacity-50'
          : 'border-violet-500 bg-panel shadow-sm hover:shadow-md'
      )}
    >
      {/* Drag handle */}
      <div
        {...attributes}
        {...listeners}
        className="flex-shrink-0 cursor-grab active:cursor-grabbing p-1 rounded hover:bg-highlight-hover"
      >
        <GripVertical className="w-4 h-4 text-text-muted" />
      </div>

      {/* Thumbnail */}
      <div className="flex-shrink-0 w-16 h-16 rounded overflow-hidden">
        <GDriveImage
          src={imageUrl}
          alt={title}
          className="w-full h-full object-cover"
        />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-1">
          <Check className="w-3.5 h-3.5 text-green-500" />
          <span className="text-xs font-medium text-green-600 dark:text-green-400">
            {t('export.imagePosition.placed', 'Placed')}
          </span>
        </div>
        <p className="text-sm text-text-primary truncate">{title}</p>
      </div>

      {/* Remove button */}
      <RichTooltip content={t('export.imagePosition.remove', 'Remove from position')} size="compact">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="flex-shrink-0 p-1.5 rounded-full bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </RichTooltip>
    </div>
  );
}
