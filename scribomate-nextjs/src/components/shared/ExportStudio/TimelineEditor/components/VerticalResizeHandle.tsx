'use client';

/**
 * VerticalResizeHandle Component
 *
 * Horizontal drag handle for resizing vertical sections (top/bottom).
 * Used between preview and timeline in TimelineEditorModal.
 *
 * @since Timeline Video Editor Feature v1.1
 */

import React, { useCallback, useEffect, useState } from 'react';
import { GripHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface VerticalResizeHandleProps {
  /** Callback when height changes */
  onHeightChange: (deltaY: number) => void;
  /** Optional className for additional styling */
  className?: string;
}

/**
 * Horizontal resize handle for vertical panel resizing.
 * Drag up/down to resize the sections above/below.
 */
export function VerticalResizeHandle({
  onHeightChange,
  className,
}: VerticalResizeHandleProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [startY, setStartY] = useState(0);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setStartY(e.clientY);
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging) return;

      const deltaY = e.clientY - startY;
      if (deltaY !== 0) {
        onHeightChange(deltaY);
        setStartY(e.clientY);
      }
    },
    [isDragging, startY, onHeightChange]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Global mouse event listeners for smooth dragging
  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      // Prevent text selection during drag
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'ns-resize';
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  return (
    <div
      onMouseDown={handleMouseDown}
      className={cn(
        'relative flex items-center justify-center cursor-ns-resize',
        'h-2 bg-surface hover:bg-highlight-hover transition-colors',
        'border-y border-border',
        isDragging && 'bg-accent-violet/20',
        className
      )}
    >
      {/* Grip indicator */}
      <div
        className={cn(
          'flex items-center justify-center rounded px-3 py-0.5',
          'transition-colors',
          isDragging ? 'text-accent-violet' : 'text-text-muted'
        )}
      >
        <GripHorizontal size={16} />
      </div>

      {/* Invisible wider hit area */}
      <div
        className="absolute inset-x-0 -top-1 -bottom-1 cursor-ns-resize"
        style={{ zIndex: 1 }}
      />
    </div>
  );
}
