/**
 * Shared Transition Effects Module
 *
 * Single source of truth for all per-clip image transition render functions.
 * Used by both transitionRegistry.ts (TimelineEditor UI) and
 * animationHelpers.ts (Remotion bundle).
 *
 * The `@/` webpack alias is configured for the Remotion bundle,
 * so both contexts can import from this shared location.
 */

import { interpolate } from 'remotion';

// ============================================================================
// Types
// ============================================================================

export interface TransitionEffect {
  /** 0-1 opacity */
  opacity: number;
  /** CSS clip-path value (circle(), inset(), polygon()) */
  clipPath?: string;
  /** CSS filter value (blur()) */
  filter?: string;
  /** CSS transform value (translateY(), etc.) */
  transform?: string;
  /** Overlay color hex (e.g. '#ffffff') */
  overlayColor?: string;
  /** Overlay opacity 0-1 */
  overlayOpacity?: number;
}

export type TransitionRenderFn = (
  frame: number,
  totalFrames: number,
  fps: number,
  duration: number,
  direction: 'in' | 'out'
) => TransitionEffect;

// ============================================================================
// Default (no effect)
// ============================================================================

const NO_EFFECT: TransitionEffect = { opacity: 1 };

// ============================================================================
// Helpers
// ============================================================================

/** Compute the number of transition frames and the normalized progress (0-1). */
function getTransitionProgress(
  frame: number,
  totalFrames: number,
  fps: number,
  duration: number,
  direction: 'in' | 'out'
): { active: boolean; progress: number } {
  const transitionFrames = Math.floor(duration * fps);
  if (transitionFrames <= 0) return { active: false, progress: 0 };

  if (direction === 'in') {
    if (frame >= transitionFrames) return { active: false, progress: 1 };
    return {
      active: true,
      progress: interpolate(frame, [0, transitionFrames], [0, 1], {
        extrapolateRight: 'clamp',
        extrapolateLeft: 'clamp',
      }),
    };
  }

  // direction === 'out'
  const fadeOutStart = totalFrames - transitionFrames;
  if (frame <= fadeOutStart) return { active: false, progress: 0 };
  return {
    active: true,
    progress: interpolate(frame, [fadeOutStart, totalFrames], [0, 1], {
      extrapolateRight: 'clamp',
      extrapolateLeft: 'clamp',
    }),
  };
}

// ============================================================================
// Render Functions
// ============================================================================

// --- none ---
export const renderNone: TransitionRenderFn = () => NO_EFFECT;

// --- fade-black ---
export const renderFadeBlack: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // in: 0→1, out: 1→0
  return { opacity: direction === 'in' ? progress : 1 - progress };
};

// --- fade-white ---
export const renderFadeWhite: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // Image stays visible, white overlay fades
  // in: overlay 1→0, out: overlay 0→1
  return {
    opacity: 1,
    overlayColor: '#ffffff',
    overlayOpacity: direction === 'in' ? 1 - progress : progress,
  };
};

// --- dissolve ---
export const renderDissolve: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // Ease-out curve for gentler feel: 1 - (1-t)^2
  const eased = 1 - Math.pow(1 - progress, 2);
  const opacity = direction === 'in' ? eased : 1 - eased;
  // Combine with soft blur to distinguish from plain fade-to-black
  const MAX_BLUR = 8;
  const blurAmount = direction === 'in' ? MAX_BLUR * (1 - eased) : MAX_BLUR * eased;
  return {
    opacity,
    filter: blurAmount > 0.1 ? `blur(${blurAmount.toFixed(1)}px)` : undefined,
  };
};

// --- iris-in ---
export const renderIrisIn: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // Circle expanding from center
  // in: 0→75%, out: 75→0%
  const radius = direction === 'in' ? progress * 75 : (1 - progress) * 75;
  return { opacity: 1, clipPath: `circle(${radius}% at 50% 50%)` };
};

// --- iris-out ---
export const renderIrisOut: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // Circle shrinks toward center (exit: image disappears, entry: image appears)
  // Same formula as iris-in — direction param handles the reversal
  const radius = direction === 'in' ? progress * 75 : (1 - progress) * 75;
  return { opacity: 1, clipPath: `circle(${radius}% at 50% 50%)` };
};

// --- wipe-left ---
export const renderWipeLeft: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // Reveals from left edge: inset(0 X% 0 0) where X goes 100→0 (in) or 0→100 (out)
  const rightInset = direction === 'in' ? (1 - progress) * 100 : progress * 100;
  return { opacity: 1, clipPath: `inset(0 ${rightInset}% 0 0)` };
};

// --- wipe-right ---
export const renderWipeRight: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // Reveals from right edge: inset(0 0 0 X%) where X goes 100→0 (in) or 0→100 (out)
  const leftInset = direction === 'in' ? (1 - progress) * 100 : progress * 100;
  return { opacity: 1, clipPath: `inset(0 0 0 ${leftInset}%)` };
};

// --- blur ---
export const renderBlur: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  const MAX_BLUR = 20; // px
  // in: 20→0, out: 0→20
  const blurAmount = direction === 'in' ? MAX_BLUR * (1 - progress) : MAX_BLUR * progress;
  return { opacity: 1, filter: `blur(${blurAmount.toFixed(1)}px)` };
};

// --- background-blur ---
// NOTE: Intentionally identical render output to blur.
// The distinction is in HOW it is applied: TextOverlay.tsx routes this filter
// to a full-frame backdropFilter div, creating a frosted-glass effect behind text.
// For image clips it behaves the same as blur.
export const renderBackgroundBlur: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  const MAX_BLUR = 20; // px
  const blurAmount = direction === 'in' ? MAX_BLUR * (1 - progress) : MAX_BLUR * progress;
  return { opacity: 1, filter: `blur(${blurAmount.toFixed(1)}px)` };
};

// --- slide-up ---
export const renderSlideUp: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // in: translateY(+50px) → 0 + opacity 0→1. out: reverse
  const p = direction === 'in' ? progress : 1 - progress;
  return {
    opacity: p,
    transform: `translateY(${(1 - p) * 50}px)`,
  };
};

// --- slide-down ---
export const renderSlideDown: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, duration, direction);
  if (!active) return NO_EFFECT;
  // in: translateY(-50px) → 0 + opacity 0→1. out: reverse
  const p = direction === 'in' ? progress : 1 - progress;
  return {
    opacity: p,
    transform: `translateY(${(1 - p) * -50}px)`,
  };
};

// --- typewriter ---
export const renderTypewriter: TransitionRenderFn = (frame, totalFrames, fps, duration, direction) => {
  // Typewriter uses double duration for a slower reveal
  const effectiveDuration = duration * 2;
  const { active, progress } = getTransitionProgress(frame, totalFrames, fps, effectiveDuration, direction);
  if (!active) return NO_EFFECT;
  // in: reveal left→right via clipPath. out: hide right→left
  if (direction === 'in') {
    return { opacity: 1, clipPath: `inset(0 ${(1 - progress) * 100}% 0 0)` };
  }
  // out: hide from left
  return { opacity: 1, clipPath: `inset(0 0 0 ${progress * 100}%)` };
};

// ============================================================================
// Registry Map
// ============================================================================

/** Map of transition type → render function. Used by both transitionRegistry and animationHelpers. */
export const TRANSITION_RENDER_MAP: Record<string, TransitionRenderFn> = {
  none: renderNone,
  'fade-black': renderFadeBlack,
  'fade-white': renderFadeWhite,
  dissolve: renderDissolve,
  'iris-in': renderIrisIn,
  'iris-out': renderIrisOut,
  'wipe-left': renderWipeLeft,
  'wipe-right': renderWipeRight,
  blur: renderBlur,
  'background-blur': renderBackgroundBlur,
  'slide-up': renderSlideUp,
  'slide-down': renderSlideDown,
  typewriter: renderTypewriter,
};

/**
 * Resolve a transition effect for a given type.
 * Falls back to no-effect for unknown types.
 */
export function renderTransitionEffect(
  type: string,
  frame: number,
  totalFrames: number,
  fps: number,
  duration: number,
  direction: 'in' | 'out'
): TransitionEffect {
  const renderFn = TRANSITION_RENDER_MAP[type] ?? renderNone;
  return renderFn(frame, totalFrames, fps, duration, direction);
}
