'use client';

/**
 * Playhead Component
 *
 * The vertical line indicating the current playback position.
 * Draggable horizontally to seek through the timeline.
 * Shows a time tooltip during drag.
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import type { PlayheadProps } from '../types';
import { TIMELINE_CONSTANTS } from '../utils/constants';
import { timeToPixels, pixelsToTime, formatTime } from '../utils/timeUtils';

/**
 * Draggable playhead showing current time position.
 * Features:
 * - Vertical line spanning all tracks
 * - Handle at top for dragging
 * - Time tooltip on hover/drag
 */
export function Playhead({
  currentTime,
  pixelsPerSecond,
  height,
  onDragStart,
  onDrag,
  onDragEnd,
}: PlayheadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const playheadRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Calculate position from time
  const position = timeToPixels(currentTime, pixelsPerSecond);

  // Handle mouse down on playhead handle
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      setIsDragging(true);
      setShowTooltip(true);
      onDragStart();

      // Store the parent container for position calculations
      if (playheadRef.current) {
        containerRef.current = playheadRef.current.parentElement as HTMLDivElement;
      }
    },
    [onDragStart]
  );

  // Global mouse move and up handlers during drag
  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const newTime = pixelsToTime(x, pixelsPerSecond);

      onDrag(Math.max(0, newTime));
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setShowTooltip(false);
      onDragEnd();
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, pixelsPerSecond, onDrag, onDragEnd]);

  return (
    <div
      ref={playheadRef}
      data-testid="playhead"
      className="absolute top-0 z-50 pointer-events-none"
      style={{
        left: `${position}px`,
        height: `${height}px`,
        width: '12px', // Explicit width for the container
      }}
    >
      {/* Playhead line - centered in container */}
      <div
        className="absolute left-1/2 top-0 bottom-0 -translate-x-1/2 bg-accent-mint shadow-[0_0_4px_rgba(0,255,200,0.5)]"
        style={{ width: `${Math.max(TIMELINE_CONSTANTS.PLAYHEAD_WIDTH, 3)}px` }}
      />

      {/* Draggable handle at top - more visible */}
      <div
        className={`
          absolute left-1/2 -translate-x-1/2 top-0
          w-4 h-5 rounded-b-md cursor-grab pointer-events-auto
          bg-accent-mint hover:bg-accent-mint/90
          border border-accent-mint/50
          shadow-md transition-all
          ${isDragging ? 'cursor-grabbing scale-110' : 'hover:scale-105'}
        `}
        onMouseDown={handleMouseDown}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => !isDragging && setShowTooltip(false)}
      >
        {/* Handle notch for visual affordance */}
        <div className="absolute inset-x-1 top-1.5 h-px bg-white/60" />
        <div className="absolute inset-x-1 top-2.5 h-px bg-white/60" />
      </div>

      {/* Time tooltip */}
      {showTooltip && (
        <div
          className={`
            absolute left-1/2 -translate-x-1/2 -top-8
            px-2 py-0.5 rounded text-xs font-mono
            bg-panel border border-border shadow-lg
            text-text-primary whitespace-nowrap
          `}
        >
          {formatTime(currentTime, true)}
        </div>
      )}
    </div>
  );
}
