'use client';

/**
 * ClipResizeHandle Component
 *
 * Draggable handle on clip edges for resizing clip duration.
 * Left handle adjusts start time, right handle adjusts end time.
 *
 * Story 2: Image Track clip resizing.
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import type { ClipResizeHandleProps } from '../TimelineEditor.types';

/**
 * Resize handle for clip edge dragging.
 * Only visible when clip is selected.
 */
export function ClipResizeHandle({ edge, onResize }: ClipResizeHandleProps) {
  const [isResizing, setIsResizing] = useState(false);
  const startXRef = useRef(0);
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation(); // Prevent clip drag
      e.preventDefault(); // Prevent text selection
      setIsResizing(true);
      startXRef.current = e.clientX;
    },
    []
  );

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const delta = e.clientX - startXRef.current;
      if (delta !== 0) {
        onResizeRef.current(delta);
        startXRef.current = e.clientX;
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    // Add listeners to document to capture mouse outside the element
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  return (
    <div
      className={`
        absolute top-0 bottom-0 w-3 cursor-ew-resize z-20
        transition-colors group
        ${edge === 'start' ? 'left-0' : 'right-0'}
      `}
      onMouseDown={handleMouseDown}
    >
      {/* Hover/active highlight */}
      <div
        className={`
          absolute inset-0
          ${isResizing ? 'bg-accent-violet/50' : 'hover:bg-accent-violet/30'}
          transition-colors
        `}
      />

      {/* Visual indicator line */}
      <div
        className={`
          absolute top-1/2 -translate-y-1/2 h-6 w-0.5
          bg-text-muted group-hover:bg-accent-violet
          ${isResizing ? 'bg-accent-violet' : ''}
          transition-colors
          ${edge === 'start' ? 'left-1' : 'right-1'}
        `}
      />

      {/* Additional dots for better visibility */}
      <div
        className={`
          absolute top-1/2 -translate-y-1/2 flex flex-col gap-1
          ${edge === 'start' ? 'left-0.5' : 'right-0.5'}
        `}
      >
        <div className="w-1 h-1 rounded-full bg-text-muted group-hover:bg-accent-violet" />
        <div className="w-1 h-1 rounded-full bg-text-muted group-hover:bg-accent-violet" />
        <div className="w-1 h-1 rounded-full bg-text-muted group-hover:bg-accent-violet" />
      </div>
    </div>
  );
}
