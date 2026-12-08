'use client';

/**
 * ScaleSlider Component
 *
 * Slider for adjusting animation scale (zoom level).
 * Shows visual feedback of current scale value.
 *
 * Story 4: Animation System
 */

import React from 'react';
import type { ScaleSliderProps } from '../TimelineEditor.types';
import { SCALE_CONSTRAINTS } from '../config/animationPresets';

/**
 * ScaleSlider allows adjustment of zoom scale for animations.
 * Values range from 0.8 (80%) to 2.0 (200%).
 */
export function ScaleSlider({
  value,
  onChange,
  disabled = false,
  min = SCALE_CONSTRAINTS.min,
  max = SCALE_CONSTRAINTS.max,
}: ScaleSliderProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(parseFloat(e.target.value));
  };

  // Calculate visual indicator position
  const percentage = ((value - min) / (max - min)) * 100;

  return (
    <div className={`relative ${disabled ? 'opacity-50' : ''}`}>
      {/* Track background */}
      <div className="relative h-2 bg-surface rounded-full">
        {/* Filled portion */}
        <div
          className="absolute left-0 top-0 h-full bg-accent-violet rounded-full transition-all"
          style={{ width: `${percentage}%` }}
        />
        {/* Center marker (100%) */}
        <div
          className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3 bg-text-muted"
          style={{ left: `${((1.0 - min) / (max - min)) * 100}%` }}
        />
      </div>

      {/* Input slider (invisible, covers full area) */}
      <input
        type="range"
        min={min}
        max={max}
        step={SCALE_CONSTRAINTS.step}
        value={value}
        onChange={handleChange}
        disabled={disabled}
        className={`
          absolute inset-0 w-full h-2 opacity-0 cursor-pointer
          ${disabled ? 'cursor-not-allowed' : ''}
        `}
      />

      {/* Thumb indicator */}
      <div
        className={`
          absolute top-1/2 -translate-y-1/2 -translate-x-1/2
          w-4 h-4 rounded-full bg-white border-2 border-accent-violet
          shadow-md pointer-events-none transition-all
          ${disabled ? 'bg-highlight border-border' : ''}
        `}
        style={{ left: `${percentage}%` }}
      />

      {/* Scale labels */}
      <div className="flex justify-between mt-1.5 text-xs text-text-muted">
        <span>{Math.round(min * 100)}%</span>
        <span>100%</span>
        <span>{Math.round(max * 100)}%</span>
      </div>
    </div>
  );
}
