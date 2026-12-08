'use client';

/**
 * GapIndicator Component
 *
 * Visual indicator for gaps (pauses) between audio segments.
 * Clicking removes the gap by snapping segments together.
 *
 * Story 3: TTS Track
 */

import React from 'react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { timeToPixels, formatTime } from '../utils/timeUtils';
import type { GapIndicatorProps } from '../TimelineEditor.types';

/**
 * Renders a visual gap between audio segments.
 *
 * Features:
 * - Shows gap duration if wide enough
 * - Click to remove gap
 * - Dashed border styling
 * - Hover state for interaction feedback
 *
 * @example
 * ```tsx
 * <GapIndicator
 *   startTime={3.5}
 *   endTime={5.0}
 *   pixelsPerSecond={50}
 *   onRemoveGap={() => removeGap('segment-2')}
 * />
 * ```
 */
export function GapIndicator({
  startTime,
  endTime,
  pixelsPerSecond,
  onRemoveGap,
}: GapIndicatorProps) {
  const duration = endTime - startTime;
  const left = timeToPixels(startTime, pixelsPerSecond);
  const width = timeToPixels(duration, pixelsPerSecond);

  // Don't render very small gaps
  if (width < 10) return null;

  const showLabel = width > 40;

  return (
    <RichTooltip content={`Pause: ${formatTime(duration, true)} - Click to remove`} size="compact">
      <div
        className="
          absolute top-1 bottom-1 flex items-center justify-center
          bg-surface/30 border border-dashed border-text-muted/40
          rounded cursor-pointer
          hover:bg-highlight-hover/50 hover:border-text-muted/60
          transition-colors group
        "
        style={{
          left: `${left}px`,
          width: `${width}px`,
        }}
        onClick={(e) => {
          e.stopPropagation();
          onRemoveGap();
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onRemoveGap();
          }
        }}
        aria-label={`Gap of ${formatTime(duration, true)}. Click to remove.`}
      >
        {showLabel && (
          <span className="text-xs text-text-muted group-hover:text-text-secondary transition-colors">
            +{formatTime(duration, duration < 1)}
          </span>
        )}
      </div>
    </RichTooltip>
  );
}
