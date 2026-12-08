'use client';

/**
 * ImageTrack Component
 *
 * Container for all image clips on the timeline.
 * Manages DnD context for clip dragging and positioning.
 *
 * Story 2: Image Track container with drag & drop support.
 *
 * @deprecated Use ClipTrack instead, which handles both image and video clips.
 */

import React, { useCallback, useMemo } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { ImageClip } from './ImageClip';
import { pixelsToTime } from '../utils/timeUtils';
import { DEBUG_TIMELINE_LAYOUT } from '../utils/constants';
import type { ImageTrackProps, ImageTimelineClip } from '../TimelineEditor.types';
import { isImageClip } from '../TimelineEditor.types';

/**
 * Image Track container.
 * Renders all clips and handles drag & drop for repositioning.
 *
 * @deprecated Use ClipTrack instead, which handles both image and video clips.
 */
export function ImageTrack({
  clips,
  pixelsPerSecond,
  selectedClipId,
  currentTime,
  height,
  width,
  onClipSelect,
  onClipMove,
  onClipResize,
  onClipSplit,
  onClipRemove,
  onSeek,
}: ImageTrackProps) {
  // Filter to only image clips (for backward compatibility)
  const imageClips = useMemo(
    () => clips.filter(isImageClip) as ImageTimelineClip[],
    [clips]
  );

  // Configure sensors for drag detection
  // PointerSensor with activation constraint to distinguish click from drag
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5, // 5px movement required to start drag
      },
    })
  );

  // Handle drag start
  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const { active } = event;
      // Select the clip when drag starts
      onClipSelect(active.id as string);
    },
    [onClipSelect]
  );

  // Handle drag end - calculate new position
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, delta } = event;

      if (!delta || (delta.x === 0 && delta.y === 0)) {
        return;
      }

      const clipId = active.id as string;
      const clip = imageClips.find((c) => c.id === clipId);

      if (!clip) return;

      // Calculate new start time from pixel delta
      const deltaTime = pixelsToTime(delta.x, pixelsPerSecond);
      const newStartTime = Math.max(0, clip.startTime + deltaTime);

      onClipMove(clipId, newStartTime);
    },
    [imageClips, pixelsPerSecond, onClipMove]
  );

  // Deselect when clicking on empty track area
  const handleTrackClick = useCallback(
    (e: React.MouseEvent) => {
      // Only deselect if clicking directly on the track, not on a clip
      if (e.target === e.currentTarget) {
        onClipSelect(null);
      }
    },
    [onClipSelect]
  );

  // Debug border color: RED for Image track
  const debugBorder = DEBUG_TIMELINE_LAYOUT ? 'border-2 border-red-500' : '';

  // Empty state
  if (imageClips.length === 0) {
    return (
      <div
        data-testid="track-images"
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-text-muted text-sm">No images selected</span>
        </div>
        {/* Grid pattern */}
        <div
          className="absolute inset-0 pointer-events-none opacity-5"
          style={{
            backgroundImage: `
              linear-gradient(to right, var(--border) 1px, transparent 1px),
              linear-gradient(to bottom, var(--border) 1px, transparent 1px)
            `,
            backgroundSize: '50px 100%',
          }}
        />
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div
        data-testid="track-images"
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
      >
        {/* Grid pattern for visual reference */}
        <div
          className="absolute inset-0 pointer-events-none opacity-5"
          style={{
            backgroundImage: `
              linear-gradient(to right, var(--border) 1px, transparent 1px),
              linear-gradient(to bottom, var(--border) 1px, transparent 1px)
            `,
            backgroundSize: '50px 100%',
          }}
        />

        {/* Render all image clips */}
        {imageClips.map((clip) => (
          <ImageClip
            key={clip.id}
            clip={clip}
            pixelsPerSecond={pixelsPerSecond}
            isSelected={clip.id === selectedClipId}
            currentTime={currentTime}
            onSelect={() => onClipSelect(clip.id)}
            onMove={(newStartTime) => onClipMove(clip.id, newStartTime)}
            onResize={(edge, newTime) => onClipResize(clip.id, edge, newTime)}
            onSplit={(splitTime) => onClipSplit(clip.id, splitTime)}
            onRemove={() => onClipRemove(clip.id)}
            onSeek={onSeek}
          />
        ))}
      </div>
    </DndContext>
  );
}
