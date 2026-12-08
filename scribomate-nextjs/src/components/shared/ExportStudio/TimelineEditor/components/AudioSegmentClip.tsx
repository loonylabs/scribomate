'use client';

/**
 * AudioSegmentClip Component
 *
 * A draggable audio segment on the TTS track.
 * Shows duration and speed, allows repositioning.
 *
 * Story 3: TTS Track
 */

import React, { useCallback, useState, useEffect, useRef } from 'react';
import { timeToPixels, formatTime, pixelsToTime } from '../utils/timeUtils';
import { SegmentSpeedControl } from './SegmentSpeedControl';
import { AudioSegmentContextMenu } from './AudioSegmentContextMenu';
import { ClipFadeIndicator } from './ClipFadeIndicator';
import { ClipResizeHandle } from './ClipResizeHandle';
import type { AudioSegmentProps } from '../TimelineEditor.types';

/**
 * Renders a draggable audio segment on the timeline.
 *
 * Features:
 * - Drag to reposition (creates gaps)
 * - Speed control dropdown
 * - Visual feedback during drag
 * - Shows effective duration (with speed adjustment)
 *
 * Note: Uses native drag events instead of @dnd-kit to avoid
 * conflicts with the ImageTrack DndContext.
 *
 * @example
 * ```tsx
 * <AudioSegmentClip
 *   segment={segment}
 *   pixelsPerSecond={50}
 *   onMove={(newStart) => moveSegment(segment.id, newStart)}
 *   onSpeedChange={(speed) => setSpeed(segment.id, speed)}
 * />
 * ```
 */
export function AudioSegmentClip({
  segment,
  sectionLabel,
  pixelsPerSecond,
  isSelected = false,
  onSelect,
  onMove,
  onSpeedChange,
  onPlay,
  onResetSpeed,
  onRemove,
  onTrim,
  onSplit,
  onDownload,
  onSeek,
}: AudioSegmentProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [dragStartX, setDragStartX] = useState(0);
  const [dragStartTime, setDragStartTime] = useState(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clickTime?: number } | null>(null);
  const clipRef = useRef<HTMLDivElement>(null);

  // Calculate effective duration with speed adjustment
  const effectiveDuration = segment.sourceDuration / segment.playbackRate;
  const left = timeToPixels(segment.timelineStart, pixelsPerSecond);
  const width = timeToPixels(effectiveDuration, pixelsPerSecond);

  const isSpeedModified = segment.playbackRate !== 1.0;
  const segmentVolume = segment.volume ?? 1;
  const isVolumeModified = segmentVolume !== 1.0;

  // Handle resize (trim source boundaries)
  const handleResizeStart = useCallback(
    (deltaPixels: number) => {
      const deltaSeconds = pixelsToTime(deltaPixels, pixelsPerSecond);
      onTrim?.('start', deltaSeconds);
    },
    [pixelsPerSecond, onTrim]
  );

  const handleResizeEnd = useCallback(
    (deltaPixels: number) => {
      const deltaSeconds = pixelsToTime(deltaPixels, pixelsPerSecond);
      onTrim?.('end', deltaSeconds);
    },
    [pixelsPerSecond, onTrim]
  );

  // Handle drag start
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      // Ignore if clicking on speed control
      if ((e.target as HTMLElement).closest('[data-speed-control]')) {
        return;
      }

      // Select on click
      onSelect?.();

      e.preventDefault();
      setIsDragging(true);
      setDragStartX(e.clientX);
      setDragStartTime(segment.timelineStart);
    },
    [segment.timelineStart, onSelect]
  );

  // Handle context menu — calculate click time within the segment
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    let clickTime: number | undefined;
    if (clipRef.current) {
      const rect = clipRef.current.getBoundingClientRect();
      const clickXInClip = e.clientX - rect.left;
      const clickRatio = clickXInClip / rect.width;
      const effectiveDuration = segment.sourceDuration / segment.playbackRate;
      clickTime = Math.max(
        segment.timelineStart,
        Math.min(segment.timelineEnd, segment.timelineStart + clickRatio * effectiveDuration)
      );
    }

    setContextMenu({ x: e.clientX, y: e.clientY, clickTime });
  }, [segment.timelineStart, segment.timelineEnd, segment.sourceDuration, segment.playbackRate]);

  // Handle "Split here" — moves playhead and splits at click position
  const handleSplitHere = useCallback(() => {
    if (contextMenu?.clickTime !== undefined && onSeek && onSplit) {
      onSeek(contextMenu.clickTime);
      onSplit(contextMenu.clickTime);
    }
  }, [contextMenu, onSeek, onSplit]);

  // Handle drag move and end via document events
  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - dragStartX;
      const deltaTime = pixelsToTime(deltaX, pixelsPerSecond);
      const newTimelineStart = Math.max(0, dragStartTime + deltaTime);
      onMove(newTimelineStart);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, dragStartX, dragStartTime, pixelsPerSecond, onMove]);

  return (
    <>
      <div
        ref={clipRef}
        className={`
          absolute top-1 bottom-1 rounded-md overflow-hidden
          border transition-colors
          ${isSelected
            ? 'border-accent-violet bg-accent-violet/30 z-20 ring-1 ring-accent-violet/50'
            : 'border-accent-violet/50 bg-accent-violet/20 hover:bg-accent-violet/30 z-10'
          }
          ${isDragging ? 'opacity-70 cursor-grabbing z-50 shadow-lg' : 'cursor-grab'}
        `}
        style={{
          left: `${left}px`,
          width: `${Math.max(width, 20)}px`, // Minimum width for interaction
        }}
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
        role="button"
        tabIndex={0}
        aria-label={`Audio segment: ${formatTime(effectiveDuration)}`}
      >
      {/* Section label (top-right corner) - Multi-Section Support */}
      {sectionLabel && (
        <div className="absolute top-0.5 right-1 text-[10px] font-semibold text-accent-violet px-1 py-0.5 bg-accent-violet/10 rounded">
          {sectionLabel}
        </div>
      )}

      {/* Content wrapper */}
      <div className="absolute inset-0 flex items-center justify-between px-2 pointer-events-none">
        {/* Duration label */}
        <span className="text-xs text-text-secondary truncate">
          {formatTime(effectiveDuration, effectiveDuration < 1)}
        </span>

        {/* Speed indicator (right side, only if modified or enough space) */}
        {(isSpeedModified || width > 60) && (
          <div className="pointer-events-auto" data-speed-control>
            <SegmentSpeedControl
              currentSpeed={segment.playbackRate}
              onSpeedChange={onSpeedChange}
            />
          </div>
        )}
      </div>

        {/* Source time indicator (small, at bottom) */}
        {width > 80 && (
          <div className="absolute bottom-0.5 left-2 text-[10px] text-text-muted/60">
            src: {formatTime(segment.sourceStart)}-{formatTime(segment.sourceEnd)}
          </div>
        )}

        {/* Volume indicator (bottom-right, only if modified) */}
        {isVolumeModified && width > 40 && (
          <div className="absolute bottom-0.5 right-1 text-[10px] font-semibold text-accent-violet px-1 py-0.5 bg-accent-violet/10 rounded pointer-events-none">
            {Math.round(segmentVolume * 100)}%
          </div>
        )}

        {/* Fade indicators */}
        <ClipFadeIndicator fadeIn={segment.fadeIn} fadeOut={segment.fadeOut} />

        {/* Resize handles (trim source boundaries) */}
        {isSelected && onTrim && (
          <>
            <ClipResizeHandle edge="start" onResize={handleResizeStart} />
            <ClipResizeHandle edge="end" onResize={handleResizeEnd} />
          </>
        )}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <AudioSegmentContextMenu
          position={contextMenu}
          onClose={() => setContextMenu(null)}
          onSplitHere={onSplit && onSeek ? handleSplitHere : undefined}
          onPlay={() => onPlay?.()}
          onDownload={onDownload ? () => onDownload() : undefined}
          onResetSpeed={() => onResetSpeed?.()}
          onRemove={() => onRemove?.()}
          playbackRate={segment.playbackRate}
          sourceDuration={segment.sourceDuration}
          clickTime={contextMenu.clickTime}
        />
      )}
    </>
  );
}
