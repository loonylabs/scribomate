/**
 * Transition Registry
 *
 * Config-driven registry for per-clip image transitions (entry/exit).
 * This is separate from the inter-clip TransitionType (crossfade, dip-to-white etc.)
 * defined in TimelineEditor.types.ts.
 *
 * Render logic is delegated to the shared module `src/shared/utils/transitionEffects.ts`
 * so that both this registry and the Remotion bundle share the same code.
 */

import {
  type TransitionEffect,
  type TransitionRenderFn,
  renderNone,
  renderFadeBlack,
  renderFadeWhite,
  renderDissolve,
  renderIrisIn,
  renderIrisOut,
  renderWipeLeft,
  renderWipeRight,
  renderBlur,
  renderBackgroundBlur,
  renderTypewriter,
  // renderSlideUp, renderSlideDown — disabled (R17)
} from '@/shared/utils/transitionEffects';

// Re-export for consumers
export type { TransitionEffect, TransitionRenderFn };

// ============================================================================
// Types
// ============================================================================

export type TransitionType =
  | 'none'
  | 'fade-black'
  | 'fade-white'
  | 'dissolve'
  | 'iris-in'
  | 'iris-out'
  | 'wipe-left'
  | 'wipe-right'
  | 'blur'
  | 'background-blur'
  // | 'slide-up'   // R17: transform not applied in animationHelpers.ts — looks like dissolve
  // | 'slide-down' // R17: transform not applied in animationHelpers.ts — looks like dissolve
  | 'typewriter';

/** @deprecated Use TransitionType instead */
export type ImageTransitionType = TransitionType;

export interface TransitionConfig {
  type: TransitionType;
  /** Duration in seconds */
  duration: number;
}

/** @deprecated Use TransitionConfig instead */
export type ImageTransitionConfig = TransitionConfig;

export type TransitionDirection = 'in' | 'out' | 'both';
export type TransitionCategory = 'none' | 'fade' | 'wipe' | 'iris' | 'blur' | 'shape' | 'reveal';

export interface TransitionDescriptor {
  type: TransitionType;
  label: string;
  direction: TransitionDirection;
  counterpart: TransitionType;
  defaultDuration: number;
  category: TransitionCategory;
  render: TransitionRenderFn;
}

// ============================================================================
// Constraints
// ============================================================================

export const TRANSITION_DURATION_CONSTRAINTS = {
  min: 0.1,
  max: 6.0,
  step: 0.1,
} as const;

// ============================================================================
// Registry
// ============================================================================

export const TRANSITION_REGISTRY: Record<TransitionType, TransitionDescriptor> = {
  none: {
    type: 'none',
    label: 'None',
    direction: 'both',
    counterpart: 'none',
    defaultDuration: 0,
    category: 'none',
    render: renderNone,
  },
  'fade-black': {
    type: 'fade-black',
    label: 'Fade to Black',
    direction: 'both',
    counterpart: 'fade-black',
    defaultDuration: 0.5,
    category: 'fade',
    render: renderFadeBlack,
  },
  'fade-white': {
    type: 'fade-white',
    label: 'Fade to White',
    direction: 'both',
    counterpart: 'fade-white',
    defaultDuration: 0.5,
    category: 'fade',
    render: renderFadeWhite,
  },
  dissolve: {
    type: 'dissolve',
    label: 'Dissolve',
    direction: 'both',
    counterpart: 'dissolve',
    defaultDuration: 0.5,
    category: 'fade',
    render: renderDissolve,
  },
  'iris-in': {
    type: 'iris-in',
    label: 'Iris In',
    direction: 'in',
    counterpart: 'iris-out',
    defaultDuration: 0.5,
    category: 'iris',
    render: renderIrisIn,
  },
  'iris-out': {
    type: 'iris-out',
    label: 'Iris Out',
    direction: 'out',
    counterpart: 'iris-in',
    defaultDuration: 0.5,
    category: 'iris',
    render: renderIrisOut,
  },
  'wipe-left': {
    type: 'wipe-left',
    label: 'Wipe Left',
    direction: 'both',
    counterpart: 'wipe-right',
    defaultDuration: 0.5,
    category: 'wipe',
    render: renderWipeLeft,
  },
  'wipe-right': {
    type: 'wipe-right',
    label: 'Wipe Right',
    direction: 'both',
    counterpart: 'wipe-left',
    defaultDuration: 0.5,
    category: 'wipe',
    render: renderWipeRight,
  },
  blur: {
    type: 'blur',
    label: 'Blur',
    direction: 'both',
    counterpart: 'blur',
    defaultDuration: 0.5,
    category: 'blur',
    render: renderBlur,
  },
  'background-blur': {
    type: 'background-blur',
    label: 'Background Blur',
    direction: 'both',
    counterpart: 'background-blur',
    defaultDuration: 0.8,
    category: 'blur',
    render: renderBackgroundBlur,
  },
  // slide-up / slide-down: disabled — R17 (transform not applied, looks like dissolve)
  // Re-enable after fixing calculateTransitionEffects() in animationHelpers.ts
  typewriter: {
    type: 'typewriter',
    label: 'Typewriter',
    direction: 'in',
    counterpart: 'typewriter',
    defaultDuration: 1.0,
    category: 'reveal',
    render: renderTypewriter,
  },
};

// ============================================================================
// Helper Functions
// ============================================================================

export function getTransitionDescriptor(type: TransitionType): TransitionDescriptor {
  return TRANSITION_REGISTRY[type] ?? TRANSITION_REGISTRY['none'];
}

export function getEntryTransitions(): TransitionDescriptor[] {
  return Object.values(TRANSITION_REGISTRY).filter(
    (d) => d.direction === 'in' || d.direction === 'both'
  );
}

export function getExitTransitions(): TransitionDescriptor[] {
  return Object.values(TRANSITION_REGISTRY).filter(
    (d) => d.direction === 'out' || d.direction === 'both'
  );
}

export function getCounterpart(type: TransitionType): TransitionType {
  return (TRANSITION_REGISTRY[type] ?? TRANSITION_REGISTRY['none']).counterpart;
}
