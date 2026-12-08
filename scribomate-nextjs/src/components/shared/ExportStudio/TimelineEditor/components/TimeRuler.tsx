'use client';

/**
 * TimeRuler Component
 *
 * Displays the time scale at the top of the timeline.
 * Shows major (5s) and minor (1s) tick marks with time labels.
 * Clicking on the ruler seeks to that position.
 */

import React, { useMemo, useCallback, useRef } from 'react';
import type { TimeRulerProps } from '../TimelineEditor.types';
import { TIMELINE_CONSTANTS, DEBUG_TIMELINE_LAYOUT } from '../utils/constants';
import { generateRulerTicks, getAdaptiveIntervals, formatTime, pixelsToTime } from '../utils/timeUtils';

/**
 * Time ruler showing tick marks and time labels.
 * Supports click-to-seek functionality.
 */
export function TimeRuler({
  duration,
  pixelsPerSecond,
  onTimeClick,
}: TimeRulerProps) {
  const rulerRef = useRef<HTMLDivElement>(null);

  // Generate tick marks with adaptive intervals based on zoom level
  const ticks = useMemo(() => {
    const { majorInterval, minorInterval } = getAdaptiveIntervals(pixelsPerSecond);
    return generateRulerTicks(duration, pixelsPerSecond, majorInterval, minorInterval);
  }, [duration, pixelsPerSecond]);

  // Handle click to seek
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!rulerRef.current) return;

      const rect = rulerRef.current.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const time = pixelsToTime(clickX, pixelsPerSecond);

      onTimeClick(Math.max(0, Math.min(time, duration)));
    },
    [pixelsPerSecond, duration, onTimeClick]
  );

  return (
    <div
      ref={rulerRef}
      data-testid="time-ruler"
      className={`relative bg-surface border-b border-border cursor-pointer select-none ${DEBUG_TIMELINE_LAYOUT ? 'border-2 border-orange-500' : ''}`}
      style={{ height: TIMELINE_CONSTANTS.RULER_HEIGHT }}
      onClick={handleClick}
    >
      {/* Tick marks and labels */}
      {ticks.map((tick) => (
        <div
          key={tick.time}
          className="absolute top-0"
          style={{ left: tick.x }}
        >
          {/* Tick line */}
          <div
            className={`w-px ${
              tick.isMajor ? 'h-4 bg-text-secondary' : 'h-2 bg-text-muted'
            }`}
          />

          {/* Time label (only for major ticks) */}
          {tick.isMajor && (
            <span
              className="absolute text-xs text-text-secondary whitespace-nowrap"
              style={{
                top: 14,
                left: 2,
              }}
            >
              {formatTime(tick.time)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
