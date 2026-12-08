/**
 * DraggableImage Component
 *
 * A draggable thumbnail shown in the right column for unplaced images.
 *
 * @since PDF Image Positioning Feature v1.0
 */

'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Lightbulb, Check, GripVertical } from 'lucide-react';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils/cn';

export type ImageState = 'unplaced' | 'suggested' | 'placed';

export interface DraggableImageProps {
  /** Unique ID for the draggable */
  id: string;
  /** Moment ID */
  momentId: string;
  /** Moment title */
  title: string;
  /** Image URL */
  imageUrl: string;
  /** Current state of the image */
  state: ImageState;
}

export function DraggableImage({
  id,
  momentId,
  title,
  imageUrl,
  state,
}: DraggableImageProps) {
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

  // When dragging, DragOverlay handles the moving copy — original stays in place.
  const style: React.CSSProperties = {
    touchAction: 'none',
    ...(!isDragging && transform ? { transform: CSS.Transform.toString(transform) } : {}),
  };

  // State label and styling
  const getStateDisplay = () => {
    switch (state) {
      case 'suggested':
        return {
          label: t('export.imagePosition.suggested', 'Suggested'),
          icon: <Lightbulb className="w-3 h-3" />,
          className: 'bg-violet-500 text-white',
        };
      case 'placed':
        return {
          label: t('export.imagePosition.placed', 'Placed'),
          icon: <Check className="w-3 h-3" />,
          className: 'bg-green-500/20 text-green-600 dark:text-green-400',
        };
      default:
        return {
          label: t('export.imagePosition.dragMe', 'Drag me'),
          icon: <GripVertical className="w-3 h-3" />,
          className: 'bg-surface text-text-muted',
        };
    }
  };

  const stateDisplay = getStateDisplay();

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        'relative rounded-lg overflow-hidden border-2 cursor-grab active:cursor-grabbing transition-all',
        isDragging
          ? 'border-violet-500 opacity-50 scale-105'
          : state === 'placed'
            ? 'border-green-500/50 opacity-60'
            : state === 'suggested'
              ? 'border-violet-500/50'
              : 'border-border hover:border-violet-500'
      )}
    >
      {/* Thumbnail */}
      <div className="aspect-square">
        <GDriveImage
          src={imageUrl}
          alt={title}
          className={cn(
            'w-full h-full object-cover',
            state === 'placed' && 'opacity-50'
          )}
        />
      </div>

      {/* State badge */}
      <div
        className={cn(
          'absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium',
          stateDisplay.className
        )}
      >
        {stateDisplay.icon}
        {stateDisplay.label}
      </div>

      {/* Title overlay */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-2">
        <p className="text-xs text-white truncate">{title}</p>
      </div>
    </div>
  );
}
