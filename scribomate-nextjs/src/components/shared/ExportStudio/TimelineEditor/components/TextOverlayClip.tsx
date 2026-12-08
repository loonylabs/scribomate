'use client';

/**
 * TextOverlayClip Component
 *
 * Renders a single text overlay clip on the timeline.
 * Shows text preview, font info, and color indicator.
 * Follows OverlayClip pattern: draggable, resizable, context menu.
 *
 * @since Text Overlay Feature
 */

import React, { useState, useCallback, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Type } from 'lucide-react';
import { timeToPixels, formatTime } from '../utils/timeUtils';
import { AudioSegmentContextMenu } from './AudioSegmentContextMenu';
import { ClipResizeHandle } from './ClipResizeHandle';
import { ClipTransitionIndicator } from './ClipTransitionIndicator';
import type { TextOverlayTimelineClip } from '../TimelineEditor.types';

// ============================================================================
// Props
// ============================================================================

export interface TextOverlayClipProps {
  /** The text overlay clip data */
  clip: TextOverlayTimelineClip;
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

export function TextOverlayClip({
  clip,
  pixelsPerSecond,
  isSelected,
  currentTime,
  onSelect,
  onMove,
  onResize,
  onRemove,
}: TextOverlayClipProps) {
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

  // Truncate text for display
  const displayText = clip.text.length > 30 ? clip.text.slice(0, 27) + '...' : clip.text;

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
          rounded-md overflow-hidden border transition-colors
          ${isSelected
            ? 'border-cyan-500 bg-cyan-500/20 z-20'
            : 'border-cyan-500/50 bg-cyan-500/10 hover:bg-cyan-500/20 z-10'}
          ${isDragging ? 'opacity-70 cursor-grabbing shadow-lg z-50' : ''}
          ${!isSelected && !isDragging ? 'cursor-grab' : ''}
        `}
        onClick={onSelect}
        onContextMenu={handleContextMenu}
        role="button"
        tabIndex={0}
        aria-label={`Text overlay: ${displayText}`}
      >
        {/* Draggable area — between resize handles */}
        <div
          className="absolute inset-y-0 cursor-grab"
          style={{ left: isSelected ? '12px' : '0', right: isSelected ? '12px' : '0' }}
          {...attributes}
          {...listeners}
        />

        {/* Content wrapper */}
        <div className="absolute inset-0 flex items-center px-2 pointer-events-none gap-1.5">
          {/* Color indicator */}
          <div
            className="w-6 h-6 rounded flex-shrink-0 flex items-center justify-center border border-white/20"
            style={{ backgroundColor: clip.backgroundEnabled ? clip.backgroundColor + '99' : 'transparent' }}
          >
            <span
              className="text-[10px] font-bold leading-none"
              style={{ color: clip.textColor }}
            >
              Aa
            </span>
          </div>

          {/* Title + info */}
          <div className="flex-1 min-w-0">
            <span className="text-xs text-text-secondary truncate block">
              {displayText}
            </span>
            {width > 120 && (
              <span className="text-[10px] text-text-muted">
                {clip.fontFamily} · {clip.fontSize}px
              </span>
            )}
          </div>

          {/* Type icon */}
          {width > 60 && (
            <Type className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
          )}
        </div>

        {/* Duration label (bottom-left, only if enough space) */}
        {width > 80 && (
          <div className="absolute bottom-0.5 left-2 text-[10px] text-text-muted/60">
            {formatTime(clip.duration, clip.duration < 1)}
          </div>
        )}

        {/* Transition indicators */}
        <ClipTransitionIndicator
          entryTransition={clip.entryTransition}
          exitTransition={clip.exitTransition}
        />

        {/* Resize handles — only when selected */}
        {isSelected && !isDragging && (
          <>
            <ClipResizeHandle edge="start" onResize={handleStartResize} />
            <ClipResizeHandle edge="end" onResize={handleEndResize} />
          </>
        )}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <AudioSegmentContextMenu
          position={contextMenu}
          onClose={() => setContextMenu(null)}
          onPlay={() => {}}
          onResetSpeed={() => {}}
          onRemove={() => onRemove()}
          playbackRate={1}
          sourceDuration={clip.duration}
        />
      )}
    </>
  );
}
