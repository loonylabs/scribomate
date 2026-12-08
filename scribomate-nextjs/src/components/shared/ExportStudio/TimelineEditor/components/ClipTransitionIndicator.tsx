'use client';

/**
 * ClipTransitionIndicator Component
 *
 * Visual indicator for entry/exit transitions on image clips.
 * Shows gradient overlays at clip edges based on transition type.
 * Replaces ClipFadeIndicator for image clips only.
 */

import type { ImageTransitionConfig } from '../TimelineEditor.types';

export interface ClipTransitionIndicatorProps {
  /** Entry transition configuration (left edge) */
  entryTransition?: ImageTransitionConfig;
  /** Exit transition configuration (right edge) */
  exitTransition?: ImageTransitionConfig;
}

/**
 * Renders entry/exit transition visual indicators on an image clip.
 * Must be placed inside a `position: relative` container with `overflow: hidden`.
 */
export function ClipTransitionIndicator({ entryTransition, exitTransition }: ClipTransitionIndicatorProps) {
  return (
    <>
      {/* Entry transition indicator (left edge) */}
      {entryTransition && entryTransition.type !== 'none' && (
        <div
          className="absolute top-0 bottom-0 left-0 pointer-events-none"
          style={{ width: `${Math.min(30, Math.max(8, entryTransition.duration * 20))}%` }}
        >
          <div className={`w-full h-full ${getEntryGradientClass(entryTransition.type)}`} />
          <div className={`absolute top-1/2 left-1 -translate-y-1/2 w-1.5 h-1.5 rounded-full ${getDotClass(entryTransition.type)}`} />
        </div>
      )}

      {/* Exit transition indicator (right edge) */}
      {exitTransition && exitTransition.type !== 'none' && (
        <div
          className="absolute top-0 bottom-0 right-0 pointer-events-none"
          style={{ width: `${Math.min(30, Math.max(8, exitTransition.duration * 20))}%` }}
        >
          <div className={`w-full h-full ${getExitGradientClass(exitTransition.type)}`} />
          <div className={`absolute top-1/2 right-1 -translate-y-1/2 w-1.5 h-1.5 rounded-full ${getDotClass(exitTransition.type)}`} />
        </div>
      )}
    </>
  );
}

function getEntryGradientClass(type: string): string {
  switch (type) {
    case 'fade-black':
      return 'bg-gradient-to-r from-black/60 to-transparent';
    case 'fade-white':
      return 'bg-gradient-to-r from-white/60 to-transparent';
    case 'dissolve':
      return 'bg-gradient-to-r from-gray-400/40 to-transparent';
    case 'iris-in':
    case 'iris-out':
      return 'bg-gradient-to-r from-sky-400/40 to-transparent';
    case 'wipe-left':
    case 'wipe-right':
      return 'bg-gradient-to-r from-amber-400/40 to-transparent';
    case 'blur':
      return 'bg-gradient-to-r from-purple-400/40 to-transparent';
    case 'background-blur':
      return 'bg-gradient-to-r from-violet-400/40 to-transparent';
    case 'typewriter':
      return 'bg-gradient-to-r from-rose-400/40 to-transparent';
    default:
      return 'bg-gradient-to-r from-accent-violet/30 to-transparent';
  }
}

function getExitGradientClass(type: string): string {
  switch (type) {
    case 'fade-black':
      return 'bg-gradient-to-l from-black/60 to-transparent';
    case 'fade-white':
      return 'bg-gradient-to-l from-white/60 to-transparent';
    case 'dissolve':
      return 'bg-gradient-to-l from-gray-400/40 to-transparent';
    case 'iris-in':
    case 'iris-out':
      return 'bg-gradient-to-l from-sky-400/40 to-transparent';
    case 'wipe-left':
    case 'wipe-right':
      return 'bg-gradient-to-l from-amber-400/40 to-transparent';
    case 'blur':
      return 'bg-gradient-to-l from-purple-400/40 to-transparent';
    case 'background-blur':
      return 'bg-gradient-to-l from-violet-400/40 to-transparent';
    case 'typewriter':
      return 'bg-gradient-to-l from-rose-400/40 to-transparent';
    default:
      return 'bg-gradient-to-l from-accent-violet/30 to-transparent';
  }
}

function getDotClass(type: string): string {
  switch (type) {
    case 'fade-black':
      return 'bg-white/60';
    case 'fade-white':
      return 'bg-black/60';
    case 'dissolve':
      return 'bg-gray-400/60';
    case 'iris-in':
    case 'iris-out':
      return 'bg-sky-400/60';
    case 'wipe-left':
    case 'wipe-right':
      return 'bg-amber-400/60';
    case 'blur':
      return 'bg-purple-400/60';
    case 'background-blur':
      return 'bg-violet-400/60';
    case 'typewriter':
      return 'bg-rose-400/60';
    default:
      return 'bg-accent-violet/60';
  }
}
