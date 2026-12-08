'use client';

/**
 * PositionPicker Component
 *
 * Visual picker for selecting animation start/end positions.
 * Shows the image as background with a draggable position marker.
 *
 * Story 4: Animation System
 */

import React, { useRef, useState, useCallback } from 'react';
import type { PositionPickerProps } from '../TimelineEditor.types';
import { GDriveImage } from '@/components/shared/GDriveImage';

/**
 * Convert position (-1 to 1) to percentage (0 to 100).
 */
function toPercent(val: number): number {
  return ((val + 1) / 2) * 100;
}

/**
 * Convert percentage (0 to 100) to position (-1 to 1).
 */
function fromPercent(percent: number): number {
  return (percent / 100) * 2 - 1;
}

/**
 * PositionPicker allows visual selection of a position on an image.
 * Position values range from -1 (left/top) to +1 (right/bottom).
 */
export function PositionPicker({
  position,
  onChange,
  imageUrl,
  disabled = false,
}: PositionPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Update position from mouse event
  const updatePosition = useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      if (!containerRef.current || disabled) return;

      const rect = containerRef.current.getBoundingClientRect();
      const percentX = ((e.clientX - rect.left) / rect.width) * 100;
      const percentY = ((e.clientY - rect.top) / rect.height) * 100;

      // Clamp to 0-100 and convert to -1 to 1
      const clampedX = Math.max(0, Math.min(100, percentX));
      const clampedY = Math.max(0, Math.min(100, percentY));

      onChange({
        x: fromPercent(clampedX),
        y: fromPercent(clampedY),
      });
    },
    [onChange, disabled]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (disabled) return;
      e.preventDefault();
      setIsDragging(true);
      updatePosition(e);
    },
    [disabled, updatePosition]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDragging || disabled) return;
      updatePosition(e);
    },
    [isDragging, disabled, updatePosition]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Handle mouse leave - stop dragging
  const handleMouseLeave = useCallback(() => {
    if (isDragging) {
      setIsDragging(false);
    }
  }, [isDragging]);

  return (
    <div
      ref={containerRef}
      className={`
        relative w-full aspect-video rounded-md overflow-hidden
        border border-border select-none
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-crosshair'}
        ${isDragging ? 'cursor-grabbing' : ''}
      `}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
    >
      {/* Background image */}
      <GDriveImage
        src={imageUrl}
        alt="Position picker background"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        draggable={false}
      />

      {/* Grid overlay for reference */}
      <div className="absolute inset-0 pointer-events-none">
        {/* Vertical lines */}
        <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/20" />
        <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/20" />
        {/* Horizontal lines */}
        <div className="absolute top-1/3 left-0 right-0 h-px bg-white/20" />
        <div className="absolute top-2/3 left-0 right-0 h-px bg-white/20" />
        {/* Center cross */}
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/30" />
        <div className="absolute top-1/2 left-0 right-0 h-px bg-white/30" />
      </div>

      {/* Position marker */}
      <div
        className="absolute w-5 h-5 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        style={{
          left: `${toPercent(position.x)}%`,
          top: `${toPercent(position.y)}%`,
        }}
      >
        {/* Outer ring */}
        <div className="absolute inset-0 rounded-full border-2 border-white shadow-lg" />
        {/* Inner dot */}
        <div className="absolute inset-1.5 rounded-full bg-accent-mint" />
        {/* Crosshair lines */}
        <div className="absolute left-1/2 -top-2 h-2 w-px bg-white/70 -translate-x-1/2" />
        <div className="absolute left-1/2 -bottom-2 h-2 w-px bg-white/70 -translate-x-1/2" />
        <div className="absolute top-1/2 -left-2 w-2 h-px bg-white/70 -translate-y-1/2" />
        <div className="absolute top-1/2 -right-2 w-2 h-px bg-white/70 -translate-y-1/2" />
      </div>

      {/* Disabled overlay */}
      {disabled && (
        <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
          <span className="text-white/70 text-xs font-medium">Linked</span>
        </div>
      )}
    </div>
  );
}
