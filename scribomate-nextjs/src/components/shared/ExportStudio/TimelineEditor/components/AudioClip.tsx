'use client';

/**
 * AudioClip Component
 *
 * Unified component for rendering SFX and Music clips on the timeline.
 * Config-driven: icon, colors, and URL accessor are parameterized.
 * Features: draggable positioning, resize handles, speed control, context menu.
 */

import React, { useState, useCallback, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Volume2, Music } from 'lucide-react';
import { timeToPixels, formatTime, pixelsToTime } from '../utils/timeUtils';
import { SegmentSpeedControl } from './SegmentSpeedControl';
import { AudioSegmentContextMenu } from './AudioSegmentContextMenu';
import { ClipResizeHandle } from './ClipResizeHandle';
import { ClipFadeIndicator } from './ClipFadeIndicator';
import type { SFXTimelineClip, MusicTimelineClip } from '../TimelineEditor.types';

// ============================================================================
// Audio Clip Configuration
// ============================================================================

export interface AudioClipConfig {
  /** Icon component to display */
  icon: 'sfx' | 'music';
  /** CSS classes for selected state */
  colorSelected: string;
  /** CSS classes for default state */
  colorDefault: string;
  /** CSS class for icon color */
  iconColor: string;
  /** Waveform accent color */
  waveformColor: string;
  /** Aria label prefix */
  ariaPrefix: string;
}

export const SFX_CLIP_CONFIG: AudioClipConfig = {
  icon: 'sfx',
  colorSelected: 'border-accent-mint bg-accent-mint/20 z-20',
  colorDefault: 'border-accent-mint/50 bg-accent-mint/10 hover:bg-accent-mint/20 z-10',
  iconColor: 'text-accent-mint',
  waveformColor: 'rgb(79, 209, 197)',
  ariaPrefix: 'SFX clip',
};

export const MUSIC_CLIP_CONFIG: AudioClipConfig = {
  icon: 'music',
  colorSelected: 'border-violet-500 bg-violet-500/20 z-20',
  colorDefault: 'border-violet-500/50 bg-violet-500/10 hover:bg-violet-500/20 z-10',
  iconColor: 'text-violet-400',
  waveformColor: 'rgb(139, 92, 246)',
  ariaPrefix: 'Music clip',
};

// ============================================================================
// Props
// ============================================================================

export interface AudioClipProps {
  /** The audio clip data (SFX or Music) */
  clip: SFXTimelineClip | MusicTimelineClip;
  /** Visual configuration */
  config: AudioClipConfig;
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
  /** Callback when clip speed is changed */
  onSpeedChange: (speed: number) => void;
  /** Callback when clip audio is played */
  onPlay: () => void;
  /** Callback when speed is reset to 1.0x */
  onResetSpeed: () => void;
  /** Callback when clip is removed */
  onRemove: () => void;
  /** Callback to split the clip at a specific time */
  onSplit?: (splitTime: number) => void;
  /** Callback to move the playhead to a specific time */
  onSeek?: (time: number) => void;
}

// ============================================================================
// Component
// ============================================================================

/**
 * Unified audio clip on the timeline.
 * Draggable block with resize handles, speed control, and context menu.
 */
export function AudioClip({
  clip,
  config,
  pixelsPerSecond,
  isSelected,
  currentTime,
  onSelect,
  onMove,
  onResize,
  onSpeedChange,
  onPlay,
  onResetSpeed,
  onRemove,
  onSplit,
  onSeek,
}: AudioClipProps) {
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clickTime?: number } | null>(null);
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

  const isSpeedModified = clip.playbackRate !== 1.0;
  const isVolumeModified = clip.volume !== 1.0;

  // Icon component
  const IconComponent = config.icon === 'sfx' ? Volume2 : Music;

  // Handle context menu — calculate click time within the clip
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    let clickTime: number | undefined;
    if (clipRef.current) {
      const rect = clipRef.current.getBoundingClientRect();
      const clickXInClip = e.clientX - rect.left;
      const clickRatio = clickXInClip / rect.width;
      clickTime = Math.max(clip.startTime, Math.min(clip.endTime, clip.startTime + clickRatio * clip.duration));
    }

    setContextMenu({ x: e.clientX, y: e.clientY, clickTime });
  }, [clip.startTime, clip.endTime, clip.duration]);

  // Handle "Split here" — moves playhead and splits at click position
  const handleSplitHere = useCallback(() => {
    if (contextMenu?.clickTime !== undefined && onSeek && onSplit) {
      onSeek(contextMenu.clickTime);
      onSplit(contextMenu.clickTime);
    }
  }, [contextMenu, onSeek, onSplit]);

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
          rounded-md overflow-hidden border transition-colors
          ${isSelected ? config.colorSelected : config.colorDefault}
          ${isDragging ? 'opacity-70 cursor-grabbing shadow-lg z-50' : ''}
          ${!isSelected && !isDragging ? 'cursor-grab' : ''}
        `}
        onClick={onSelect}
        onContextMenu={handleContextMenu}
        role="button"
        tabIndex={0}
        aria-label={`${config.ariaPrefix}: ${clip.title}`}
      >
        {/* Draggable area — between resize handles */}
        <div
          className="absolute inset-y-0 cursor-grab"
          style={{ left: isSelected ? '12px' : '0', right: isSelected ? '12px' : '0' }}
          {...attributes}
          {...listeners}
        />

        {/* Content wrapper */}
        <div className="absolute inset-0 flex items-center justify-between px-2 pointer-events-none">
          {/* Left: Icon + Title */}
          <div className="flex items-center gap-1.5 min-w-0">
            <IconComponent className={`w-4 h-4 ${config.iconColor} flex-shrink-0`} />
            <span className="text-xs text-text-secondary truncate">
              {clip.title}
            </span>
          </div>

          {/* Right: Speed indicator (only if modified or enough space) */}
          {(isSpeedModified || width > 60) && (
            <div className="pointer-events-auto" data-speed-control>
              <SegmentSpeedControl
                currentSpeed={clip.playbackRate}
                onSpeedChange={onSpeedChange}
              />
            </div>
          )}
        </div>

        {/* Duration label (bottom-left, only if enough space) */}
        {width > 80 && (
          <div className="absolute bottom-0.5 left-2 text-[10px] text-text-muted/60">
            {formatTime(clip.duration, clip.duration < 1)}
          </div>
        )}

        {/* Volume indicator (bottom-right, only if modified) */}
        {isVolumeModified && width > 40 && (
          <div className={`absolute bottom-0.5 right-1 text-[10px] font-semibold ${config.iconColor} px-1 py-0.5 bg-black/20 rounded pointer-events-none`}>
            {Math.round(clip.volume * 100)}%
          </div>
        )}

        {/* Fade indicators */}
        <ClipFadeIndicator fadeIn={clip.fadeIn} fadeOut={clip.fadeOut} />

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
          onSplitHere={onSplit && onSeek ? handleSplitHere : undefined}
          onPlay={() => onPlay()}
          onResetSpeed={() => onResetSpeed()}
          onRemove={() => onRemove()}
          playbackRate={clip.playbackRate}
          sourceDuration={clip.duration / clip.playbackRate}
          clickTime={contextMenu.clickTime}
        />
      )}
    </>
  );
}
