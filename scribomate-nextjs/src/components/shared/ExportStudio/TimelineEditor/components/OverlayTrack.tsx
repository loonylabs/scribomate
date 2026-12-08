'use client';

/**
 * OverlayTrack Component
 *
 * Track container for overlay image clips.
 * Follows AudioTrack pattern: DnD repositioning, resize, thumbnail display.
 *
 * @since Overlay Track Feature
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
import { OverlayClip } from './OverlayClip';
import { TextOverlayClip } from './TextOverlayClip';
import { TrackContextMenu, type TrackContextAction } from './TrackContextMenu';
import { useTrackContextMenu } from '../hooks/useTrackContextMenu';
import { pixelsToTime } from '../utils/timeUtils';
import { DEBUG_TIMELINE_LAYOUT } from '../utils/constants';
import type { OverlayTimelineClip, TextOverlayTimelineClip } from '../TimelineEditor.types';

// ============================================================================
// Props
// ============================================================================

export interface OverlayTrackProps {
  /** Overlay clips (image + text) to render on the track */
  clips: (OverlayTimelineClip | TextOverlayTimelineClip)[];
  /** Pixels per second for positioning and sizing */
  pixelsPerSecond: number;
  /** Currently selected clip ID */
  selectedClipId: string | null;
  /** Current playhead time */
  currentTime: number;
  /** Height of the track in pixels */
  height: number;
  /** Width of the track in pixels */
  width: number;
  /** Callback when a clip is selected */
  onClipSelect: (clipId: string | null) => void;
  /** Callback when a clip is moved */
  onClipMove: (clipId: string, newStartTime: number) => void;
  /** Callback when a clip is resized */
  onClipResize: (clipId: string, edge: 'start' | 'end', newTime: number) => void;
  /** Callback when a clip is removed */
  onClipRemove: (clipId: string) => void;
  /** Callback when a track context menu action is triggered */
  onTrackContextAction?: (action: TrackContextAction, insertTime: number) => void;
}

// ============================================================================
// Component
// ============================================================================

export function OverlayTrack({
  clips,
  pixelsPerSecond,
  selectedClipId,
  currentTime,
  height,
  width,
  onClipSelect,
  onClipMove,
  onClipResize,
  onClipRemove,
  onTrackContextAction,
}: OverlayTrackProps) {
  const { contextMenu, handleContextMenu, closeContextMenu } = useTrackContextMenu(pixelsPerSecond);
  // Configure sensors for drag detection
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    })
  );

  // Handle drag start
  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      onClipSelect(event.active.id as string);
    },
    [onClipSelect]
  );

  // Handle drag end - calculate new position
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, delta } = event;
      if (!delta || (delta.x === 0 && delta.y === 0)) return;

      const clipId = active.id as string;
      const clip = clips.find((c) => c.id === clipId);
      if (!clip) return;

      const deltaTime = pixelsToTime(delta.x, pixelsPerSecond);
      const newStartTime = Math.max(0, clip.startTime + deltaTime);
      onClipMove(clipId, newStartTime);
    },
    [clips, pixelsPerSecond, onClipMove]
  );

  // Deselect when clicking on empty track area
  const handleTrackClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        onClipSelect(null);
      }
    },
    [onClipSelect]
  );

  // Handle resize from OverlayClip (convert pixel delta to time)
  const handleClipResize = useCallback(
    (clipId: string, edge: 'start' | 'end', deltaPixels: number) => {
      const clip = clips.find((c) => c.id === clipId);
      if (!clip) return;

      const deltaTime = pixelsToTime(deltaPixels, pixelsPerSecond);
      if (edge === 'start') {
        onClipResize(clipId, 'start', clip.startTime + deltaTime);
      } else {
        onClipResize(clipId, 'end', clip.endTime + deltaTime);
      }
    },
    [clips, pixelsPerSecond, onClipResize]
  );

  // Debug border
  const debugBorder = DEBUG_TIMELINE_LAYOUT ? 'border-2 border-amber-500' : '';

  // Grid pattern background
  const gridPattern = (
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
  );

  // Empty state
  if (clips.length === 0) {
    return (
      <div
        data-testid="track-overlay"
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
        onContextMenu={handleContextMenu}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-text-muted text-sm">No overlays on timeline</span>
        </div>
        {gridPattern}
        {contextMenu && onTrackContextAction && (
          <TrackContextMenu
            position={contextMenu.position}
            trackType="overlay"
            insertTime={contextMenu.insertTime}
            onClose={closeContextMenu}
            onAction={onTrackContextAction}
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
        data-testid="track-overlay"
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
        onContextMenu={handleContextMenu}
      >
        {gridPattern}

        {/* Render all overlay clips (image + text) */}
        {clips.map((clip) => {
          const isSelected = clip.id === selectedClipId;

          if (clip.type === 'text-overlay') {
            return (
              <TextOverlayClip
                key={clip.id}
                clip={clip as TextOverlayTimelineClip}
                pixelsPerSecond={pixelsPerSecond}
                isSelected={isSelected}
                currentTime={currentTime}
                onSelect={() => onClipSelect(clip.id)}
                onMove={(newStartTime) => onClipMove(clip.id, newStartTime)}
                onResize={(edge, delta) => handleClipResize(clip.id, edge, delta)}
                onRemove={() => onClipRemove(clip.id)}
              />
            );
          }

          return (
            <OverlayClip
              key={clip.id}
              clip={clip as OverlayTimelineClip}
              pixelsPerSecond={pixelsPerSecond}
              isSelected={isSelected}
              currentTime={currentTime}
              onSelect={() => onClipSelect(clip.id)}
              onMove={(newStartTime) => onClipMove(clip.id, newStartTime)}
              onResize={(edge, delta) => handleClipResize(clip.id, edge, delta)}
              onRemove={() => onClipRemove(clip.id)}
            />
          );
        })}

        {contextMenu && onTrackContextAction && (
          <TrackContextMenu
            position={contextMenu.position}
            trackType="overlay"
            insertTime={contextMenu.insertTime}
            onClose={closeContextMenu}
            onAction={onTrackContextAction}
          />
        )}
      </div>
    </DndContext>
  );
}
