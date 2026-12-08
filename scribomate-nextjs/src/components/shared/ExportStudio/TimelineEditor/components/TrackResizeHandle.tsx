/**
 * TrackResizeHandle Component
 *
 * Draggable handle between tracks to resize track heights.
 * Provides visual feedback during resize operation.
 *
 * @since Timeline Video Editor Feature v1.0 (Story 5 Enhancement)
 */

'use client';

import React, { useCallback, useRef, useState } from 'react';
import { GripHorizontal } from 'lucide-react';
import { TIMELINE_CONSTANTS, DEBUG_TIMELINE_LAYOUT } from '../utils/constants';

interface TrackResizeHandleProps {
  /** Track ID above the handle */
  trackId: string;
  /** Current height of the track above */
  currentHeight: number;
  /** Callback when height changes during drag */
  onHeightChange: (trackId: string, newHeight: number) => void;
  /** Full width of the timeline area */
  width?: number | string;
}

export function TrackResizeHandle({
  trackId,
  currentHeight,
  onHeightChange,
  width = '100%',
}: TrackResizeHandleProps) {
  const [isDragging, setIsDragging] = useState(false);
  const startY = useRef(0);
  const startHeight = useRef(currentHeight);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      setIsDragging(true);
      startY.current = e.clientY;
      startHeight.current = currentHeight;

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
    [trackId, currentHeight, onHeightChange]
  );

  // Debug border color: YELLOW for resize handle
  const debugBorder = DEBUG_TIMELINE_LAYOUT ? 'border-2 border-yellow-500' : '';

  return (
    <div
      className={`
        relative flex items-center justify-center cursor-ns-resize
        transition-colors group
        ${isDragging ? 'bg-violet-500/30' : 'hover:bg-violet-500/20'}
        ${debugBorder}
      `}
      style={{
        height: TIMELINE_CONSTANTS.RESIZE_HANDLE_HEIGHT,
        width: typeof width === 'number' ? `${width}px` : width,
      }}
      onMouseDown={handleMouseDown}
    >
      {/* Visual indicator */}
      <div
        className={`
          absolute left-1/2 -translate-x-1/2
          flex items-center justify-center
          rounded px-2 py-0.5
          transition-opacity
          ${isDragging ? 'opacity-100 bg-violet-500' : 'opacity-0 group-hover:opacity-100 bg-violet-500/50'}
        `}
      >
        <GripHorizontal className="w-4 h-3 text-white" />
      </div>

      {/* Full-width hover line */}
      <div
        className={`
          absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5
          transition-colors
          ${isDragging ? 'bg-violet-500' : 'bg-transparent group-hover:bg-violet-500/50'}
        `}
      />
    </div>
  );
}
