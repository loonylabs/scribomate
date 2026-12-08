'use client';

/**
 * ClipTrack Component
 *
 * Generic container for all clips (images and videos) on the timeline.
 * Uses the Strategy Pattern to render appropriate clip components based on type.
 * Manages DnD context for clip dragging and positioning.
 *
 * Story 6: Unified track for image and video clips.
 */

import React, { useCallback } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { ImageClip } from './ImageClip';
import { VideoClip } from './VideoClip';
import { TrackContextMenu, type TrackContextAction } from './TrackContextMenu';
import { useTrackContextMenu } from '../hooks/useTrackContextMenu';
import { pixelsToTime } from '../utils/timeUtils';
import { DEBUG_TIMELINE_LAYOUT } from '../utils/constants';
import type { ClipTrackProps, TimelineClip, ImageTimelineClip, VideoTimelineClip } from '../TimelineEditor.types';
import { isImageClip, isVideoClip } from '../TimelineEditor.types';

/**
 * Clip Track container.
 * Renders all clips (images and videos) and handles drag & drop for repositioning.
 */
export function ClipTrack({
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
  onClipMoveToNeighbour,
  onClipReplaceImage,
  onClipToggleImageMode,
  onShiftClickSplit,
  onTrackContextAction,
}: ClipTrackProps) {
  const { contextMenu, handleContextMenu, closeContextMenu } = useTrackContextMenu(pixelsPerSecond);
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
      const clip = clips.find((c) => c.id === clipId);

      if (!clip) return;

      // Calculate new start time from pixel delta
      const deltaTime = pixelsToTime(delta.x, pixelsPerSecond);
      const newStartTime = Math.max(0, clip.startTime + deltaTime);

      onClipMove(clipId, newStartTime);
    },
    [clips, pixelsPerSecond, onClipMove]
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

  // Debug border color: RED for Clip track
  const debugBorder = DEBUG_TIMELINE_LAYOUT ? 'border-2 border-red-500' : '';

  // Pre-sort image clips for neighbour computation
  const sortedImageClips = clips.filter(isImageClip).sort((a, b) => a.startTime - b.startTime);

  // Render a single clip based on its type
  const renderClip = (clip: TimelineClip) => {
    const isSelected = clip.id === selectedClipId;
    const commonProps = {
      pixelsPerSecond,
      isSelected,
      currentTime,
      onSelect: () => onClipSelect(clip.id),
      onMove: (newStartTime: number) => onClipMove(clip.id, newStartTime),
      onResize: (edge: 'start' | 'end', newTime: number) => onClipResize(clip.id, edge, newTime),
      onSplit: (splitTime: number) => onClipSplit(clip.id, splitTime),
      onRemove: () => onClipRemove(clip.id),
      onSeek,
    };

    if (isImageClip(clip)) {
      // Compute neighbour info for this image clip
      const idx = sortedImageClips.findIndex((c) => c.id === clip.id);
      const hasLeft = idx > 0;
      const hasRight = idx >= 0 && idx < sortedImageClips.length - 1;

      return (
        <ImageClip
          key={clip.id}
          {...commonProps}
          clip={clip}
          hasLeftNeighbour={hasLeft}
          hasRightNeighbour={hasRight}
          onMoveToNeighbour={onClipMoveToNeighbour ? (dir) => onClipMoveToNeighbour(clip.id, dir) : undefined}
          onReplaceImage={onClipReplaceImage ? () => onClipReplaceImage(clip.id) : undefined}
          onToggleImageMode={onClipToggleImageMode ? () => onClipToggleImageMode(clip.id) : undefined}
          onShiftClickSplit={onShiftClickSplit ? (splitTime) => onShiftClickSplit(clip.id, splitTime) : undefined}
        />
      );
    }

    if (isVideoClip(clip)) {
      return <VideoClip key={clip.id} {...commonProps} clip={clip} />;
    }

    // SFX clips should not be rendered here (they have their own SFXTrack)
    return null;
  };

  // Empty state
  if (clips.length === 0) {
    return (
      <div
        data-testid="track-clips"
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
        onContextMenu={handleContextMenu}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-text-muted text-sm">No clips on timeline</span>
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
        {contextMenu && onTrackContextAction && (
          <TrackContextMenu
            position={contextMenu.position}
            trackType="images"
            insertTime={contextMenu.insertTime}
            onClose={closeContextMenu}
            onAction={onTrackContextAction}
            onMovePlayhead={onSeek}
          />
        )}
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      autoScroll={false}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div
        data-testid="track-clips"
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
        onContextMenu={handleContextMenu}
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

        {/* Render all clips */}
        {clips.map(renderClip)}

        {contextMenu && onTrackContextAction && (
          <TrackContextMenu
            position={contextMenu.position}
            trackType="images"
            insertTime={contextMenu.insertTime}
            onClose={closeContextMenu}
            onAction={onTrackContextAction}
            onMovePlayhead={onSeek}
          />
        )}
      </div>
    </DndContext>
  );
}
