'use client';

/**
 * OverlayClip Component
 *
 * Renders a single overlay image clip on the timeline.
 * Full-bleed thumbnail with gradient overlay, animation badges,
 * transition indicators, and title/duration bar.
 * Matches ImageClip visual quality.
 *
 * @since Overlay Track Feature (visually upgraded)
 */

import React, { useState, useCallback, useRef, useMemo } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { timeToPixels, formatTime } from '../utils/timeUtils';
import { AudioSegmentContextMenu } from './AudioSegmentContextMenu';
import { ClipResizeHandle } from './ClipResizeHandle';
import { ClipTransitionIndicator } from './ClipTransitionIndicator';
import type { OverlayTimelineClip } from '../TimelineEditor.types';

// ============================================================================
// Props
// ============================================================================

export interface OverlayClipProps {
  /** The overlay clip data */
  clip: OverlayTimelineClip;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Whether this clip is selected */
  isSelected: boolean;
  /** Current playhead time */
  currentTime: number;
  /** Callback when clip is clicked/selected */
  onSelect: () => void;
  /** Callback when clip is moved */
  onMove: (newStartTime: number) => void;
  /** Callback when clip is resized (edge + pixel delta) */
  onResize: (edge: 'start' | 'end', deltaPixels: number) => void;
  /** Callback when clip is removed */
  onRemove: () => void;
}

// ============================================================================
// Component
// ============================================================================

export function OverlayClip({
  clip,
  pixelsPerSecond,
  isSelected,
  currentTime,
  onSelect,
  onMove,
  onResize,
  onRemove,
}: OverlayClipProps) {
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const clipRef = useRef<HTMLDivElement>(null);

  // DnD-Kit draggable
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: clip.id,
  });

  const style = {
    transform: transform ? CSS.Translate.toString({ ...transform, y: 0 }) : undefined,
  };

  // Calculate position and width
  const left = timeToPixels(clip.startTime, pixelsPerSecond);
  const width = timeToPixels(clip.duration, pixelsPerSecond);
  const isNarrow = width < 80;

  // Handle context menu
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  // Handle resize from ClipResizeHandle
  const handleStartResize = useCallback(
    (deltaPixels: number) => {
      onResize('start', deltaPixels);
    },
    [onResize]
  );

  const handleEndResize = useCallback(
    (deltaPixels: number) => {
      onResize('end', deltaPixels);
    },
    [onResize]
  );

  return (
    <>
      <div
        ref={(node) => {
          setNodeRef(node);
          (clipRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }}
        style={{
          ...style,
          position: 'absolute',
          left: `${left}px`,
          top: '4px',
          width: `${Math.max(width, 20)}px`,
          height: 'calc(100% - 8px)',
        }}
        className={`
          rounded-md overflow-hidden border-2 transition-colors
          ${isSelected
            ? 'border-amber-500 z-20'
            : 'border-amber-500/40 hover:border-amber-500/70 z-10'}
          ${isDragging ? 'opacity-70 cursor-grabbing shadow-lg z-50' : ''}
          ${!isSelected && !isDragging ? 'cursor-grab' : ''}
        `}
        onClick={onSelect}
        onContextMenu={handleContextMenu}
        role="button"
        tabIndex={0}
        aria-label={`Overlay clip: ${clip.title}`}
      >
        {/* Draggable area — between resize handles */}
        <div
          className="absolute inset-y-0 cursor-grab z-10"
          style={{ left: isSelected ? '12px' : '0', right: isSelected ? '12px' : '0' }}
          {...attributes}
          {...listeners}
        />

        {/* Full-bleed thumbnail background */}
        <div className="absolute inset-0 bg-black/20">
          <img
            // eslint-disable-next-line no-restricted-syntax -- overlayUrl is a Supabase signed URL from the overlay-effects bucket.
            src={clip.overlayUrl}
            alt={clip.title}
            className="w-full h-full object-contain"
            loading="lazy"
            draggable={false}
          />
        </div>

        {/* Gradient overlay for readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 pointer-events-none" />

        {/* Title and duration (only show if clip is wide enough) */}
        {!isNarrow && (
          <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between pointer-events-none">
            <span className="text-xs text-white truncate font-medium max-w-[70%]">
              {clip.title}
            </span>
            <span className="text-xs text-white/80 bg-black/50 px-1.5 py-0.5 rounded">
              {formatTime(clip.duration)}
            </span>
          </div>
        )}

        {/* Narrow clip: just show duration */}
        {isNarrow && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-xs text-white/80 bg-black/50 px-1 rounded">
              {formatTime(clip.duration)}
            </span>
          </div>
        )}

        {/* Animation badges (top-left) */}
        <div className="absolute top-1 left-1 flex gap-0.5 pointer-events-none">
          {/* Camera preset badge */}
          {clip.animation?.preset && clip.animation.preset !== 'ken-burns' && (
            <span className="text-[10px] text-white/80 bg-amber-500/80 px-1 py-0.5 rounded">
              {clip.animation.preset}
            </span>
          )}
          {/* Emphasis badge */}
          {clip.animation?.emphasis && (
            <span className="text-[10px] text-white/80 bg-accent-mint/80 px-1 py-0.5 rounded">
              {clip.animation.emphasis.type}
            </span>
          )}
        </div>

        {/* Transition indicators */}
        <ClipTransitionIndicator
          entryTransition={clip.animation?.entryTransition}
          exitTransition={clip.animation?.exitTransition}
        />

        {/* Resize handles — only when selected */}
        {isSelected && !isDragging && (
          <>
            <ClipResizeHandle edge="start" onResize={handleStartResize} />
            <ClipResizeHandle edge="end" onResize={handleEndResize} />
          </>
        )}

        {/* Selection indicator (top border highlight) */}
        {isSelected && (
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-amber-500" />
        )}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <AudioSegmentContextMenu
          position={contextMenu}
          onClose={() => setContextMenu(null)}
          onPlay={() => {}} // No preview for images
          onResetSpeed={() => {}} // No speed for overlays
          onRemove={() => onRemove()}
          playbackRate={1}
          sourceDuration={clip.duration}
        />
      )}
    </>
  );
}
