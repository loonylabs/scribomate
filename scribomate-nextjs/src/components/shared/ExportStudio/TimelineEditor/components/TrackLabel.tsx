'use client';

/**
 * TrackLabel Component
 *
 * Fixed label column on the left side of each track.
 * Does not scroll horizontally with the timeline content.
 * Includes integrated resize handle at the bottom.
 */

import React, { useCallback, useRef, useState } from 'react';
import { GripHorizontal, Info } from 'lucide-react';
import { TIMELINE_CONSTANTS, DEBUG_TIMELINE_LAYOUT } from '../utils/constants';
import type { TrackLabelProps } from '../TimelineEditor.types';

interface ExtendedTrackLabelProps extends TrackLabelProps {
  /** Track ID for resize callback */
  trackId?: string;
  /** Callback when track height changes via resize */
  onHeightChange?: (trackId: string, newHeight: number) => void;
  /** Optional info tooltip text (shown on hover) */
  infoTooltip?: string;
}

/**
 * Track label displayed in the fixed left column.
 * Shows the track name (e.g., "Audio", "Images").
 * Includes a resize handle at the bottom for adjusting track height.
 * Optionally shows an info icon with tooltip for additional context.
 */
export function TrackLabel({
  label,
  height,
  action,
  trackId,
  onHeightChange,
  infoTooltip,
}: ExtendedTrackLabelProps) {
  const [isDragging, setIsDragging] = useState(false);
  const startY = useRef(0);
  const startHeight = useRef(height);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (!trackId || !onHeightChange) return;

      e.preventDefault();
      e.stopPropagation();

      setIsDragging(true);
      startY.current = e.clientY;
      startHeight.current = height;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaY = moveEvent.clientY - startY.current;
        const newHeight = Math.min(
          TIMELINE_CONSTANTS.MAX_TRACK_HEIGHT,
          Math.max(TIMELINE_CONSTANTS.MIN_TRACK_HEIGHT, startHeight.current + deltaY)
        );
        onHeightChange(trackId, newHeight);
      };

      const handleMouseUp = () => {
        setIsDragging(false);
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [trackId, height, onHeightChange]
  );

  const showResizeHandle = trackId && onHeightChange;

  // Debug border color: BLUE for label area
  const debugBorder = DEBUG_TIMELINE_LAYOUT ? 'border-2 border-blue-500' : '';
  const debugHandleBorder = DEBUG_TIMELINE_LAYOUT ? 'border-2 border-yellow-500' : '';

  return (
    <div className="flex flex-col">
      {/* Label area */}
      <div
        className={`flex items-center px-3 bg-surface border-b border-border ${debugBorder}`}
        style={{ height }}
      >
        <span className="text-sm font-medium text-text-secondary truncate">
          {label}
        </span>
        {action && (
          <div className="ml-auto pl-2">
            {action}
          </div>
        )}
        {infoTooltip && (
          <div className="relative ml-1 group">
            <Info className="w-3.5 h-3.5 text-text-muted hover:text-text-secondary cursor-help transition-colors" />
            {/* Tooltip on hover */}
            <div className="absolute left-0 bottom-full mb-1 hidden group-hover:block z-50">
              <div className="bg-panel border border-border rounded-md shadow-lg px-2 py-1.5 text-xs text-text-secondary whitespace-nowrap">
                {infoTooltip}
              </div>
            </div>
          </div>
        )}
        {DEBUG_TIMELINE_LAYOUT && (
          <span className="ml-1 text-[10px] text-blue-500">{height}px</span>
        )}
      </div>

      {/* Resize handle at bottom of track */}
      {showResizeHandle && (
        <div
          className={`
            relative flex items-center justify-center cursor-ns-resize
            transition-colors group
            ${isDragging ? 'bg-violet-500/30' : 'hover:bg-violet-500/20'}
            ${debugHandleBorder}
          `}
          style={{ height: TIMELINE_CONSTANTS.RESIZE_HANDLE_HEIGHT }}
          onMouseDown={handleMouseDown}
        >
          {/* Grip icon indicator */}
          <div
            className={`
              flex items-center justify-center rounded px-2 py-0.5
              transition-opacity
              ${isDragging ? 'opacity-100 bg-violet-500' : 'opacity-0 group-hover:opacity-100 bg-violet-500/50'}
            `}
          >
            <GripHorizontal className="w-4 h-3 text-white" />
          </div>
        </div>
      )}
    </div>
  );
}
