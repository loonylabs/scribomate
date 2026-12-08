/**
 * Video Animation Configuration
 *
 * Defines available animations, their metadata, and defaults
 * for the video export feature.
 */

import type { VideoAnimationType, FadeEffect } from '@/shared/types/tti.animation.types';

// ============================================
// ANIMATION TYPE CONFIGURATION
// ============================================

export interface AnimationTypeConfig {
  /** Unique identifier */
  type: VideoAnimationType;
  /** Display label (translated key or fallback) */
  labelKey: string;
  /** Fallback label in English */
  label: string;
  /** Short description */
  description: string;
  /** Icon name (Lucide icon) */
  icon: string;
  /** Whether this is the default animation */
  isDefault?: boolean;
}

/**
 * Available animation types for video scenes.
 * Order determines display order in UI.
 */
export const ANIMATION_TYPES: AnimationTypeConfig[] = [
  {
    type: 'ken-burns',
    labelKey: 'video.animation.kenBurns',
    label: 'Ken Burns',
    description: 'Slow zoom with subtle pan movement',
    icon: 'Maximize2',
    isDefault: true,
  },
  {
    type: 'static',
    labelKey: 'video.animation.static',
    label: 'Static',
    description: 'No movement, image stays fixed',
    icon: 'Square',
  },
  {
    type: 'zoom-in',
    labelKey: 'video.animation.zoomIn',
    label: 'Zoom In',
    description: 'Dramatic zoom from normal to close-up',
    icon: 'ZoomIn',
  },
  {
    type: 'zoom-out',
    labelKey: 'video.animation.zoomOut',
    label: 'Zoom Out',
    description: 'Reveal effect from close-up to normal',
    icon: 'ZoomOut',
  },
  {
    type: 'pan-left',
    labelKey: 'video.animation.panLeft',
    label: 'Pan Left',
    description: 'Horizontal movement from right to left',
    icon: 'ArrowLeft',
  },
  {
    type: 'pan-right',
    labelKey: 'video.animation.panRight',
    label: 'Pan Right',
    description: 'Horizontal movement from left to right',
    icon: 'ArrowRight',
  },
  {
    type: 'pan-up',
    labelKey: 'video.animation.panUp',
    label: 'Pan Up',
    description: 'Vertical movement from bottom to top',
    icon: 'ArrowUp',
  },
  {
    type: 'pan-down',
    labelKey: 'video.animation.panDown',
    label: 'Pan Down',
    description: 'Vertical movement from top to bottom',
    icon: 'ArrowDown',
  },
];

/**
 * Get animation config by type.
 */
export function getAnimationConfig(type: VideoAnimationType): AnimationTypeConfig {
  return ANIMATION_TYPES.find((a) => a.type === type) ?? ANIMATION_TYPES[0];
}

/**
 * Get the default animation type.
 */
export function getDefaultAnimationType(): VideoAnimationType {
  return ANIMATION_TYPES.find((a) => a.isDefault)?.type ?? 'ken-burns';
}

// ============================================
// FADE EFFECT CONFIGURATION
// ============================================

export interface FadePreset {
  /** Preset identifier */
  id: string;
  /** Display label */
  label: string;
  /** Duration in seconds */
  durationSeconds: number;
}

/**
 * Preset durations for fade effects.
 */
export const FADE_PRESETS: FadePreset[] = [
  { id: 'quick', label: 'Quick (0.3s)', durationSeconds: 0.3 },
  { id: 'normal', label: 'Normal (0.5s)', durationSeconds: 0.5 },
  { id: 'slow', label: 'Slow (1.0s)', durationSeconds: 1.0 },
  { id: 'dramatic', label: 'Dramatic (2.0s)', durationSeconds: 2.0 },
];

/**
 * Default fade effect settings.
 */
export const DEFAULT_FADE_IN: FadeEffect = {
  enabled: false,
  durationSeconds: 0.5,
};

export const DEFAULT_FADE_OUT: FadeEffect = {
  enabled: false,
  durationSeconds: 0.5,
};

/**
 * Min/max constraints for fade duration.
 */
export const FADE_DURATION_MIN = 0.1;
export const FADE_DURATION_MAX = 3.0;

// ============================================
// EDITOR MODE CONFIGURATION
// ============================================

/**
 * Editor mode for ImagePositionEditor.
 * - 'simple': Only position/snap functionality (PDF-focused)
 * - 'advanced': Positions + animations (Video-focused)
 */
export type EditorMode = 'simple' | 'advanced';

/**
 * LocalStorage key for persisting editor mode preference.
 */
export const EDITOR_MODE_STORAGE_KEY = 'scribomate:image-editor-mode';

/**
 * Default editor mode for new users.
 */
export const DEFAULT_EDITOR_MODE: EditorMode = 'simple';
