/**
 * Animation Presets Configuration
 *
 * Defines available animation presets for image clips.
 * Each preset provides default start/end positions, scales, and easing.
 *
 * Story 4: Animation System
 */

import type {
  AnimationPreset,
  AnimationPresetConfig,
  ClipAnimation,
  EasingType,
  EmphasisType,
  EmphasisConfig,
} from '../TimelineEditor.types';

// ============================================================================
// Preset Definitions
// ============================================================================

export const ANIMATION_PRESETS: AnimationPresetConfig[] = [
  {
    id: 'ken-burns',
    label: 'Ken Burns',
    description: 'Slow zoom with subtle pan',
    startPosition: { x: -0.1, y: -0.1 },
    endPosition: { x: 0.1, y: 0.1 },
    startScale: 1.0,
    endScale: 1.15,
    defaultEasing: 'ease-in-out',
  },
  {
    id: 'static',
    label: 'Static',
    description: 'No movement',
    startPosition: { x: 0, y: 0 },
    endPosition: { x: 0, y: 0 },
    startScale: 1.0,
    endScale: 1.0,
    defaultEasing: 'linear',
  },
  {
    id: 'zoom-in',
    label: 'Zoom In',
    description: 'Dramatic zoom from normal to close-up',
    startPosition: { x: 0, y: 0 },
    endPosition: { x: 0, y: 0 },
    startScale: 1.0,
    endScale: 1.3,
    defaultEasing: 'ease-in',
  },
  {
    id: 'zoom-out',
    label: 'Zoom Out',
    description: 'Reveal shot from close-up to normal',
    startPosition: { x: 0, y: 0 },
    endPosition: { x: 0, y: 0 },
    startScale: 1.3,
    endScale: 1.0,
    defaultEasing: 'ease-out',
  },
  {
    id: 'pan-left',
    label: 'Pan Left',
    description: 'Camera moves from right to left',
    startPosition: { x: 0.3, y: 0 },
    endPosition: { x: -0.3, y: 0 },
    startScale: 1.05,
    endScale: 1.05,
    defaultEasing: 'linear',
  },
  {
    id: 'pan-right',
    label: 'Pan Right',
    description: 'Camera moves from left to right',
    startPosition: { x: -0.3, y: 0 },
    endPosition: { x: 0.3, y: 0 },
    startScale: 1.05,
    endScale: 1.05,
    defaultEasing: 'linear',
  },
  {
    id: 'pan-up',
    label: 'Pan Up',
    description: 'Camera moves from bottom to top',
    startPosition: { x: 0, y: 0.3 },
    endPosition: { x: 0, y: -0.3 },
    startScale: 1.05,
    endScale: 1.05,
    defaultEasing: 'linear',
  },
  {
    id: 'pan-down',
    label: 'Pan Down',
    description: 'Camera moves from top to bottom',
    startPosition: { x: 0, y: -0.3 },
    endPosition: { x: 0, y: 0.3 },
    startScale: 1.05,
    endScale: 1.05,
    defaultEasing: 'linear',
  },
  {
    id: 'zoom-in-pan-right',
    label: 'Zoom In + Pan Right',
    description: 'Combined zoom and pan',
    startPosition: { x: -0.2, y: 0 },
    endPosition: { x: 0.2, y: 0 },
    startScale: 1.0,
    endScale: 1.2,
    defaultEasing: 'ease-in-out',
  },
  {
    id: 'zoom-out-pan-left',
    label: 'Zoom Out + Pan Left',
    description: 'Combined zoom out and pan',
    startPosition: { x: 0.2, y: 0 },
    endPosition: { x: -0.2, y: 0 },
    startScale: 1.2,
    endScale: 1.0,
    defaultEasing: 'ease-in-out',
  },
];

// ============================================================================
// Emphasis Presets (overlay effects on top of camera motion)
// ============================================================================

export interface EmphasisPresetConfig {
  /** Unique identifier */
  id: EmphasisType;
  /** Display label */
  label: string;
  /** Short description */
  description: string;
  /** Lucide icon name */
  icon: string;
  /** Default intensity (0.0 - 1.0) */
  defaultIntensity: number;
  /** Default speed multiplier (0.5 - 2.0) */
  defaultSpeed: number;
}

export const EMPHASIS_PRESETS: EmphasisPresetConfig[] = [
  {
    id: 'shake',
    label: 'Shake',
    description: 'Quick jitter for dramatic impact',
    icon: 'Vibrate',
    defaultIntensity: 0.5,
    defaultSpeed: 1.0,
  },
  {
    id: 'pulse',
    label: 'Pulse',
    description: 'Rhythmic breathing scale effect',
    icon: 'Heart',
    defaultIntensity: 0.4,
    defaultSpeed: 0.8,
  },
  {
    id: 'bounce-in',
    label: 'Bounce In',
    description: 'Entrance with elastic overshoot',
    icon: 'ArrowDownToLine',
    defaultIntensity: 0.6,
    defaultSpeed: 1.0,
  },
  {
    id: 'drift',
    label: 'Drift',
    description: 'Gentle floating movement',
    icon: 'Wind',
    defaultIntensity: 0.4,
    defaultSpeed: 0.6,
  },
  {
    id: 'wobble',
    label: 'Wobble',
    description: 'Subtle tilting rotation',
    icon: 'RotateCw',
    defaultIntensity: 0.4,
    defaultSpeed: 0.7,
  },
];

/**
 * Get emphasis preset config by type.
 */
export function getEmphasisPresetById(type: EmphasisType): EmphasisPresetConfig | undefined {
  return EMPHASIS_PRESETS.find((p) => p.id === type);
}

/**
 * Create default EmphasisConfig for a given type.
 */
export function createDefaultEmphasis(type: EmphasisType): EmphasisConfig {
  const preset = getEmphasisPresetById(type);
  return {
    type,
    intensity: preset?.defaultIntensity ?? 0.5,
    speed: preset?.defaultSpeed ?? 1.0,
  };
}

/**
 * Emphasis constraints for UI sliders.
 */
export const EMPHASIS_CONSTRAINTS = {
  intensity: { min: 0.1, max: 1.0, step: 0.1 },
  speed: { min: 0.3, max: 2.0, step: 0.1 },
} as const;

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Get a preset configuration by ID.
 */
export function getPresetById(id: AnimationPreset): AnimationPresetConfig | undefined {
  return ANIMATION_PRESETS.find((p) => p.id === id);
}

/**
 * Apply a preset to get partial ClipAnimation values.
 * Returns undefined if preset not found.
 */
export function applyPreset(presetId: AnimationPreset): Partial<ClipAnimation> | undefined {
  const preset = getPresetById(presetId);
  if (!preset) return undefined;

  return {
    startPosition: { ...preset.startPosition },
    endPosition: { ...preset.endPosition },
    startScale: preset.startScale,
    endScale: preset.endScale,
    easing: preset.defaultEasing,
    preset: presetId,
  };
}

/**
 * Default animation for new clips (Ken Burns).
 */
export const DEFAULT_ANIMATION: ClipAnimation = {
  startPosition: { x: -0.1, y: -0.1 },
  startScale: 1.0,
  endPosition: { x: 0.1, y: 0.1 },
  endScale: 1.3,
  preset: 'ken-burns',
  easing: 'linear',
  entryTransition: { type: 'fade-black', duration: 0.5 },
  exitTransition: { type: 'fade-black', duration: 0.5 },
};

/**
 * Scale constraints for animation.
 */
export const SCALE_CONSTRAINTS = {
  min: 0.8,
  max: 2.0,
  step: 0.05,
} as const;

/**
 * Easing options for display.
 */
export const EASING_OPTIONS: Array<{ value: EasingType; label: string; description: string }> = [
  { value: 'linear', label: 'Linear', description: 'Constant speed' },
  { value: 'ease-in', label: 'Ease In', description: 'Slow start, fast end' },
  { value: 'ease-out', label: 'Ease Out', description: 'Fast start, slow end' },
  { value: 'ease-in-out', label: 'Ease In-Out', description: 'Slow start and end' },
];

/**
 * Transition type options for display.
 */
export const TRANSITION_OPTIONS: Array<{
  type: 'none' | 'crossfade' | 'fade-to-black' | 'dip-to-white';
  label: string;
  icon: string;
}> = [
  { type: 'none', label: 'None', icon: '⊘' },
  { type: 'crossfade', label: 'Crossfade', icon: '⨯' },
  { type: 'fade-to-black', label: 'Fade to Black', icon: '▪' },
  { type: 'dip-to-white', label: 'Dip to White', icon: '▫' },
];

/**
 * Transition duration constraints.
 */
export const TRANSITION_CONSTRAINTS = {
  min: 0.1,
  max: 2.0,
  step: 0.1,
  default: 0.5,
} as const;
