'use client';

/**
 * VideoClip Component
 *
 * A single video clip on the timeline.
 * Displays video thumbnail, title, duration, and provides drag/resize/split functionality.
 *
 * Story 6: Video Clip support in Timeline Editor.
 */

import React, { useState, useCallback, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Video, Volume2, VolumeX } from 'lucide-react';
import { ClipResizeHandle } from './ClipResizeHandle';
import { ClipContextMenu } from './ClipContextMenu';
import { ClipTransitionIndicator } from './ClipTransitionIndicator';
import { timeToPixels, formatTime } from '../utils/timeUtils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import type { VideoClipProps } from '../TimelineEditor.types';

/**
 * Single video clip component for the Timeline.
 * Supports drag (move), resize handles, and context menu (split/remove).
 */
export function VideoClip({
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
}: VideoClipProps) {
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
      type: 'video-clip',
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
    transform: transform ? CSS.Translate.toString(transform) : undefined,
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

  // Handle click to select
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect();
    },
    [onSelect]
  );

  // Show minimum width indicator if clip is very short
  const isNarrow = width < 60;

  // Video settings
  const isMuted = clip.videoSettings?.muted ?? false;
  const playbackRate = clip.videoSettings?.playbackRate ?? 1.0;

  return (
    <>
      <div
        ref={(node) => {
          setNodeRef(node);
          (clipRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }}
        data-testid={`video-clip-${clip.id}`}
        className={`
          absolute top-1 bottom-1 rounded-md overflow-hidden
          border-2 transition-all duration-150
          ${isSelected
            ? 'border-accent-mint shadow-lg shadow-accent-mint/30 ring-1 ring-accent-mint/50'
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
          style={{ left: '12px', right: '12px' }} // Leave space for resize handles
          {...listeners}
        />

        {/* Video Thumbnail Background */}
        <div className="absolute inset-0">
          {clip.thumbnailUrl ? (
            <GDriveImage
              src={clip.thumbnailUrl}
              alt={clip.title}
              className="w-full h-full object-cover"
            />
          ) : (
            // Fallback: gradient background with video icon
            <div className="w-full h-full bg-gradient-to-br from-accent-mint/30 to-accent-mint/10 flex items-center justify-center">
              <Video className="w-8 h-8 text-accent-mint/50" />
            </div>
          )}
        </div>

        {/* Gradient overlay for readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 pointer-events-none" />

        {/* Video type indicator (top-left) */}
        <div className="absolute top-1 left-1 pointer-events-none flex items-center gap-1">
          <span className="text-[10px] text-white/90 bg-accent-mint/80 px-1.5 py-0.5 rounded flex items-center gap-1">
            <Video size={10} />
            Video
          </span>
          {playbackRate !== 1.0 && (
            <span className="text-[10px] text-white/80 bg-black/50 px-1 py-0.5 rounded">
              {playbackRate}x
            </span>
          )}
        </div>

        {/* Audio indicator (top-right) */}
        <div className="absolute top-1 right-1 pointer-events-none">
          {isMuted ? (
            <VolumeX size={14} className="text-white/60" />
          ) : (
            <Volume2 size={14} className="text-white/80" />
          )}
        </div>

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

        {/* Transition indicators */}
        <ClipTransitionIndicator entryTransition={clip.videoSettings?.entryTransition} exitTransition={clip.videoSettings?.exitTransition} />

        {/* Resize Handles (only visible when selected) */}
        {isSelected && (
          <>
            <ClipResizeHandle edge="start" onResize={handleResizeStart} />
            <ClipResizeHandle edge="end" onResize={handleResizeEnd} />
          </>
        )}

        {/* Selection indicator (top border highlight) */}
        {isSelected && (
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-accent-mint" />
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
        />
      )}
    </>
  );
}
