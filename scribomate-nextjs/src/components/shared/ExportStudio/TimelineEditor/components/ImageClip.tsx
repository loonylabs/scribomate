'use client';

/**
 * ImageClip Component
 *
 * A single image clip on the timeline.
 * Displays thumbnail, title, duration, and provides drag/resize/split functionality.
 *
 * Story 2: Image Track clips.
 * Story 6: Updated to use ImageTimelineClip type from discriminated union.
 */

import React, { useState, useCallback, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Link, Lock } from 'lucide-react';
import { ClipThumbnail } from './ClipThumbnail';
import { ClipResizeHandle } from './ClipResizeHandle';
import { ClipContextMenu } from './ClipContextMenu';
import { ClipTransitionIndicator } from './ClipTransitionIndicator';
import { timeToPixels, formatTime } from '../utils/timeUtils';
import type { ImageClipProps } from '../TimelineEditor.types';

/**
 * Single clip component for the Image Track.
 * Supports drag (move), resize handles, and context menu (split/remove).
 */
export function ImageClip({
  clip,
  pixelsPerSecond,
  isSelected,
  currentTime,
  onSelect,
  onMove,
  onResize,
  onSplit,
  onRemove,
  onSeek,
  onMoveToNeighbour,
  hasLeftNeighbour,
  hasRightNeighbour,
  onReplaceImage,
  onToggleImageMode,
  onShiftClickSplit,
}: ImageClipProps) {
  const [showContextMenu, setShowContextMenu] = useState(false);
  const [contextMenuPos, setContextMenuPos] = useState({ x: 0, y: 0 });
  const [clickTime, setClickTime] = useState<number | undefined>(undefined);
  const clipRef = useRef<HTMLDivElement>(null);

  // DnD Kit draggable setup
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: clip.id,
    data: {
      type: 'image-clip',
      clipId: clip.id,
      startTime: clip.startTime,
      duration: clip.duration,
    },
  });

  // Calculate position and size
  const left = timeToPixels(clip.startTime, pixelsPerSecond);
  const width = timeToPixels(clip.duration, pixelsPerSecond);

  // Style with transform for dragging
  const style: React.CSSProperties = {
    left: `${left}px`,
    width: `${Math.max(width, 20)}px`, // Minimum width for visibility
    transform: transform ? CSS.Translate.toString({ ...transform, y: 0 }) : undefined,
  };

  // Handle right-click for context menu
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenuPos({ x: e.clientX, y: e.clientY });

    // Calculate the time position where user clicked within the clip
    if (clipRef.current) {
      const rect = clipRef.current.getBoundingClientRect();
      const clickXInClip = e.clientX - rect.left;
      const clickRatio = clickXInClip / rect.width;
      const timeInClip = clip.startTime + (clickRatio * clip.duration);
      setClickTime(Math.max(clip.startTime, Math.min(clip.endTime, timeInClip)));
    }

    setShowContextMenu(true);
  }, [clip.startTime, clip.duration, clip.endTime]);

  // Handle "Split here" — moves playhead to click position and splits there
  const handleSplitHere = useCallback(() => {
    if (clickTime !== undefined) {
      onSeek(clickTime);
      onSplit(clickTime);
    }
    setShowContextMenu(false);
  }, [clickTime, onSeek, onSplit]);

  // Handle resize from handles
  const handleResizeStart = useCallback(
    (deltaPixels: number) => {
      const deltaTime = deltaPixels / pixelsPerSecond;
      const newTime = clip.startTime + deltaTime;
      onResize('start', newTime);
    },
    [clip.startTime, pixelsPerSecond, onResize]
  );

  const handleResizeEnd = useCallback(
    (deltaPixels: number) => {
      const deltaTime = deltaPixels / pixelsPerSecond;
      const newTime = clip.endTime + deltaTime;
      onResize('end', newTime);
    },
    [clip.endTime, pixelsPerSecond, onResize]
  );

  // Close context menu on click outside
  const handleCloseContextMenu = useCallback(() => {
    setShowContextMenu(false);
  }, []);

  // Handle click to select (or shift+click to split)
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();

      // Shift+Click: calculate click position within clip, seek there, and split+link
      if (e.shiftKey && onShiftClickSplit && clipRef.current) {
        const rect = clipRef.current.getBoundingClientRect();
        const clickXInClip = e.clientX - rect.left;
        const clickRatio = clickXInClip / rect.width;
        const splitTime = clip.startTime + (clickRatio * clip.duration);
        const clampedTime = Math.max(clip.startTime, Math.min(clip.endTime, splitTime));

        // Seek playhead to split position, then split+link
        onSeek(clampedTime);
        onShiftClickSplit(clampedTime);
        return;
      }

      onSelect();
    },
    [onSelect, onShiftClickSplit, onSeek, clip.startTime, clip.duration, clip.endTime]
  );

  // Neighbour move handlers
  const handleMoveToLeft = useCallback(() => {
    onMoveToNeighbour?.('left');
  }, [onMoveToNeighbour]);

  const handleMoveToRight = useCallback(() => {
    onMoveToNeighbour?.('right');
  }, [onMoveToNeighbour]);

  // Show minimum width indicator if clip is very short
  const isNarrow = width < 60;

  return (
    <>
      <div
        ref={(node) => {
          setNodeRef(node);
          (clipRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }}
        data-testid={`image-clip-${clip.id}`}
        className={`
          absolute top-1 bottom-1 rounded-md overflow-hidden
          border-2 transition-all duration-150
          ${isSelected
            ? 'border-accent-violet shadow-lg shadow-accent-violet/30 ring-1 ring-accent-violet/50'
            : 'border-border hover:border-text-muted'
          }
          ${isDragging ? 'opacity-60 cursor-grabbing z-50 scale-[1.02]' : 'z-10'}
        `}
        style={style}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        {...attributes}
      >
        {/* Draggable area - only this part triggers drag, not the resize handles */}
        {/* z-10 to be below resize handles (z-20) */}
        <div
          className="absolute inset-y-0 cursor-grab z-10"
          style={{ left: '12px', right: '12px' }}
          {...listeners}
        />

        {/* Thumbnail Background */}
        <ClipThumbnail imageUrl={clip.imageUrl} alt={clip.title} />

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
            <span className="text-[10px] text-white/80 bg-accent-violet/80 px-1 py-0.5 rounded">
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

        {/* Top-right badges: static-lock indicator + link indicator */}
        <div className="absolute top-1 right-1 flex gap-0.5 pointer-events-none">
          {/* Static badge — shown when clip has a locked image independent of the moment */}
          {clip.imageMode === 'static' && (
            <span className="flex items-center gap-0.5 text-[10px] text-white/90 bg-black/50 px-1 py-0.5 rounded" title="Locked — image independent of active moment image">
              <Lock size={8} />
            </span>
          )}
          {clip.linkedToClipId && (
            <span className="flex items-center gap-0.5 text-[10px] text-white/80 bg-blue-500/80 px-1 py-0.5 rounded">
              <Link size={10} />
            </span>
          )}
        </div>

        {/* Transition indicators for image clips */}
        <ClipTransitionIndicator entryTransition={clip.animation?.entryTransition} exitTransition={clip.animation?.exitTransition} />

        {/* Resize Handles (only visible when selected) */}
        {isSelected && (
          <>
            <ClipResizeHandle edge="start" onResize={handleResizeStart} />
            <ClipResizeHandle edge="end" onResize={handleResizeEnd} />
          </>
        )}

        {/* Selection indicator (top border highlight) */}
        {isSelected && (
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-accent-violet" />
        )}
      </div>

      {/* Context Menu (portal-like, positioned fixed) */}
      {showContextMenu && (
        <ClipContextMenu
          position={contextMenuPos}
          onClose={handleCloseContextMenu}
          onSplitHere={handleSplitHere}
          onRemove={onRemove}
          clickTime={clickTime}
          onMoveToLeftNeighbour={onMoveToNeighbour ? handleMoveToLeft : undefined}
          onMoveToRightNeighbour={onMoveToNeighbour ? handleMoveToRight : undefined}
          hasLeftNeighbour={hasLeftNeighbour}
          hasRightNeighbour={hasRightNeighbour}
          onReplaceImage={onReplaceImage}
          onToggleImageMode={onToggleImageMode}
          imageMode={clip.imageMode ?? 'live'}
        />
      )}
    </>
  );
}
