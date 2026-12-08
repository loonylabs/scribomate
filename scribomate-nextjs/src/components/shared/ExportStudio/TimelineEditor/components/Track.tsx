'use client';

/**
 * Track Component
 *
 * Empty track container that will hold clips/segments.
 * In Story 1, this is just a placeholder - content comes in Story 2 & 3.
 */

import React from 'react';
import type { TrackProps } from '../TimelineEditor.types';

/**
 * Generic track container for timeline content.
 * Story 1: Empty container with styling.
 * Story 2: Will contain Image clips.
 * Story 3: Will contain TTS segments.
 */
export function Track({ type, height, width }: TrackProps) {
  return (
    <div
      data-testid={`track-${type}`}
      className="relative border-b border-border bg-panel/50"
      style={{
        height,
        width,
        minWidth: '100%',
      }}
    >
      {/* Empty state - tracks have no content in Story 1 */}
      {/* Future stories will add clips/segments as children */}

      {/* Subtle grid pattern for visual reference */}
      <div
        className="absolute inset-0 pointer-events-none opacity-5"
        style={{
          backgroundImage: `
            linear-gradient(to right, var(--border) 1px, transparent 1px),
            linear-gradient(to bottom, var(--border) 1px, transparent 1px)
          `,
          backgroundSize: '50px 100%',
        }}
      />
    </div>
  );
}
