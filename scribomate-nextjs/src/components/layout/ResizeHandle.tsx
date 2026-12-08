'use client';

// src/components/layout/ResizeHandle.tsx
/**
 * ResizeHandle - Vertical drag handle for resizing two-column layout
 *
 * Features:
 * - Thin vertical line (1px) that expands on hover (8px)
 * - Visual feedback during drag
 * - Dark mode support
 * - Smooth transitions
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface ResizeHandleProps {
  /** Callback when drag starts */
  onDragStart: () => void;
  /** Whether currently dragging */
  isDragging: boolean;
}

export const ResizeHandle: React.FC<ResizeHandleProps> = ({
  onDragStart,
  isDragging,
}) => {
  return (
    <div
      onMouseDown={onDragStart}
      className={cn(
        "relative flex-shrink-0 cursor-col-resize transition-all duration-200",
        isDragging ? "w-2" : "w-[1px] hover:w-2",
        isDragging
          ? "bg-purple-500 dark:bg-purple-600"
          : "bg-border hover:bg-purple-400 dark:hover:bg-purple-500"
      )}
      style={{
        // Ensure handle is visible and clickable
        minWidth: isDragging ? '8px' : '1px',
        zIndex: 10,
      }}
    >
      {/* Invisible wider hit area for easier grabbing */}
      <div
        className="absolute inset-y-0 -left-1 -right-1 w-4 cursor-col-resize"
        style={{ zIndex: 11 }}
      />
    </div>
  );
};

export default ResizeHandle;
