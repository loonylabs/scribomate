'use client';

/**
 * ClipFadeIndicator Component
 *
 * Shared visual indicator for fade-in/fade-out effects on timeline clips.
 * Shows a gradient overlay at the clip edges with a small dot marker.
 * Used by ImageClip, VideoClip, AudioClip, and AudioSegmentClip.
 */

import type { FadeConfig } from '../TimelineEditor.types';

export interface ClipFadeIndicatorProps {
  /** Fade-in configuration (left edge) */
  fadeIn?: FadeConfig;
  /** Fade-out configuration (right edge) */
  fadeOut?: FadeConfig;
}

/**
 * Renders fade-in/fade-out gradient overlays on a clip.
 * Must be placed inside a `position: relative` container with `overflow: hidden`.
 */
export function ClipFadeIndicator({ fadeIn, fadeOut }: ClipFadeIndicatorProps) {
  return (
    <>
      {/* Fade-in indicator (left edge gradient) */}
      {fadeIn && (
        <div
          className="absolute top-0 bottom-0 left-0 pointer-events-none"
          style={{ width: `${Math.min(30, Math.max(8, fadeIn.duration * 20))}%` }}
        >
          <div className="w-full h-full bg-gradient-to-r from-black/60 to-transparent" />
          <div className="absolute top-1/2 left-1 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/60" />
        </div>
      )}

      {/* Fade-out indicator (right edge gradient) */}
      {fadeOut && (
        <div
          className="absolute top-0 bottom-0 right-0 pointer-events-none"
          style={{ width: `${Math.min(30, Math.max(8, fadeOut.duration * 20))}%` }}
        >
          <div className="w-full h-full bg-gradient-to-l from-black/60 to-transparent" />
          <div className="absolute top-1/2 right-1 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/60" />
        </div>
      )}
    </>
  );
}
