/**
 * Animation Helpers for Remotion Video Composition
 *
 * Provides calculation functions for different animation types.
 * Used by Scene.tsx to apply dynamic animations based on settings.
 */

import { interpolate } from 'remotion';
import type { VideoAnimationType, FadeEffect } from '@/shared/types/tti.animation.types';
import { renderTransitionEffect } from '@/shared/utils/transitionEffects';

// ============================================
// ANIMATION PARAMETERS
// ============================================

/**
 * Animation parameters for transform calculations.
 * Extended with clipPath, filter, and overlay fields for advanced transitions.
 */
export interface AnimationParams {
  /** Scale factor (1.0 = no zoom) */
  scale: number;
  /** X translation in pixels */
  translateX: number;
  /** Y translation in pixels */
  translateY: number;
  /** Opacity (0.0 - 1.0) */
  opacity: number;
  /** CSS clip-path value (circle(), inset(), polygon()) */
  clipPath?: string;
  /** CSS filter value (blur()) */
  filter?: string;
  /** Overlay color hex (e.g. '#ffffff') for fade-white */
  overlayColor?: string;
  /** Overlay opacity 0-1 */
  overlayOpacity?: number;
}

/**
 * Default (no animation) parameters.
 */
export const DEFAULT_ANIMATION_PARAMS: AnimationParams = {
  scale: 1,
  translateX: 0,
  translateY: 0,
  opacity: 1,
};

// ============================================
// ANIMATION CONFIGURATION
// ============================================

interface AnimationConfig {
  /** Scale range [start, end] */
  scaleRange: [number, number];
  /** X translation range [start, end] in pixels */
  translateXRange: [number, number];
  /** Y translation range [start, end] in pixels */
  translateYRange: [number, number];
}

/**
 * Animation configurations per type.
 */
const ANIMATION_CONFIGS: Record<VideoAnimationType, AnimationConfig> = {
  'ken-burns': {
    scaleRange: [1, 1.15],
    translateXRange: [0, -15], // Will be varied by hash
    translateYRange: [0, -10], // Will be varied by hash
  },
  static: {
    scaleRange: [1, 1],
    translateXRange: [0, 0],
    translateYRange: [0, 0],
  },
  'zoom-in': {
    scaleRange: [1, 1.2],
    translateXRange: [0, 0],
    translateYRange: [0, 0],
  },
  'zoom-out': {
    scaleRange: [1.2, 1],
    translateXRange: [0, 0],
    translateYRange: [0, 0],
  },
  'pan-left': {
    scaleRange: [1.05, 1.05], // Slight zoom to avoid letterboxing
    translateXRange: [20, -20],
    translateYRange: [0, 0],
  },
  'pan-right': {
    scaleRange: [1.05, 1.05],
    translateXRange: [-20, 20],
    translateYRange: [0, 0],
  },
  'pan-up': {
    scaleRange: [1.05, 1.05],
    translateXRange: [0, 0],
    translateYRange: [15, -15],
  },
  'pan-down': {
    scaleRange: [1.05, 1.05],
    translateXRange: [0, 0],
    translateYRange: [-15, 15],
  },
};

// ============================================
// ANIMATION CALCULATION FUNCTIONS
// ============================================

/**
 * Calculates animation parameters for a given frame.
 *
 * @param frame - Current frame number (local to this image)
 * @param durationInFrames - Total frames for this image
 * @param animationType - Type of animation to apply
 * @param variationHash - Hash for pan direction variation (0-3)
 * @returns Animation parameters for transform
 */
export function calculateAnimationParams(
  frame: number,
  durationInFrames: number,
  animationType: VideoAnimationType = 'ken-burns',
  variationHash: number = 0
): Omit<AnimationParams, 'opacity'> {
  const config = ANIMATION_CONFIGS[animationType];
  const duration = Math.max(durationInFrames, 1);

  // Calculate scale
  const scale = interpolate(frame, [0, duration], config.scaleRange, {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Calculate translation with variation for ken-burns
  let translateXRange = config.translateXRange;
  let translateYRange = config.translateYRange;

  if (animationType === 'ken-burns') {
    // Apply hash-based variation for visual variety
    translateXRange = variationHash < 2 ? [0, -15] : [0, 15];
    translateYRange = variationHash % 2 === 0 ? [0, -10] : [0, 10];
  }

  const translateX = interpolate(frame, [0, duration], translateXRange, {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  const translateY = interpolate(frame, [0, duration], translateYRange, {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  return { scale, translateX, translateY };
}

/**
 * Calculates opacity for fade effects.
 *
 * @param frame - Current frame number (local to this image)
 * @param durationInFrames - Total frames for this image
 * @param fps - Frames per second
 * @param fadeIn - Fade in configuration
 * @param fadeOut - Fade out configuration
 * @returns Opacity value (0.0 - 1.0)
 */
export function calculateFadeOpacity(
  frame: number,
  durationInFrames: number,
  fps: number,
  fadeIn?: FadeEffect,
  fadeOut?: FadeEffect
): number {
  let opacity = 1;
  const duration = Math.max(durationInFrames, 1);

  // Fade in
  if (fadeIn?.enabled && fadeIn.durationSeconds > 0) {
    const fadeInFrames = Math.floor(fadeIn.durationSeconds * fps);
    if (frame < fadeInFrames) {
      opacity = interpolate(frame, [0, fadeInFrames], [0, 1], {
        extrapolateRight: 'clamp',
        extrapolateLeft: 'clamp',
      });
    }
  }

  // Fade out
  if (fadeOut?.enabled && fadeOut.durationSeconds > 0) {
    const fadeOutFrames = Math.floor(fadeOut.durationSeconds * fps);
    const fadeOutStart = duration - fadeOutFrames;
    if (frame > fadeOutStart) {
      const fadeOutOpacity = interpolate(frame, [fadeOutStart, duration], [1, 0], {
        extrapolateRight: 'clamp',
        extrapolateLeft: 'clamp',
      });
      // Multiply with existing opacity (in case both fade in and out overlap)
      opacity = opacity * fadeOutOpacity;
    }
  }

  return opacity;
}

/**
 * Calculates all animation parameters including opacity.
 *
 * @param frame - Current frame number (local to this image)
 * @param durationInFrames - Total frames for this image
 * @param fps - Frames per second
 * @param animationType - Type of animation to apply
 * @param variationHash - Hash for pan direction variation (0-3)
 * @param fadeIn - Fade in configuration
 * @param fadeOut - Fade out configuration
 * @returns Complete animation parameters
 */
export function calculateFullAnimationParams(
  frame: number,
  durationInFrames: number,
  fps: number,
  animationType: VideoAnimationType = 'ken-burns',
  variationHash: number = 0,
  fadeIn?: FadeEffect,
  fadeOut?: FadeEffect
): AnimationParams {
  const transform = calculateAnimationParams(frame, durationInFrames, animationType, variationHash);
  const opacity = calculateFadeOpacity(frame, durationInFrames, fps, fadeIn, fadeOut);

  return {
    ...transform,
    opacity,
  };
}

/**
 * Builds a CSS transform string from animation parameters.
 *
 * @param params - Animation parameters
 * @returns CSS transform string
 */
export function buildTransformString(
  params: Omit<AnimationParams, 'opacity'>,
  rotate?: number
): string {
  const base = `scale(${params.scale}) translate(${params.translateX}px, ${params.translateY}px)`;
  if (rotate && Math.abs(rotate) > 0.001) {
    return `${base} rotate(${rotate}deg)`;
  }
  return base;
}

// ============================================
// TIMELINE EDITOR ANIMATION SUPPORT (Story 5)
// ============================================

/**
 * Timeline clip animation data format (from TimelineEditor).
 * This is the persistence format used by Story 5.
 */
export interface TimelineClipAnimation {
  startPosition: { x: number; y: number };
  startScale: number;
  endPosition: { x: number; y: number };
  endScale: number;
  preset: string;
  easing: string;
  /** @deprecated Legacy fade — use entryTransition/exitTransition */
  fadeIn?: { duration: number };
  /** @deprecated Legacy fade — use entryTransition/exitTransition */
  fadeOut?: { duration: number };
  /** Generic entry transition */
  entryTransition?: { type: string; duration: number };
  /** Generic exit transition */
  exitTransition?: { type: string; duration: number };
  /** Optional emphasis effect */
  emphasis?: { type: string; intensity: number; speed: number };
}

/**
 * Easing function implementations.
 */
function applyEasing(t: number, easing: string): number {
  const clampedT = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'ease-in':
      return clampedT * clampedT;
    case 'ease-out':
      return 1 - (1 - clampedT) * (1 - clampedT);
    case 'ease-in-out':
      return clampedT < 0.5
        ? 2 * clampedT * clampedT
        : 1 - Math.pow(-2 * clampedT + 2, 2) / 2;
    default: // linear
      return clampedT;
  }
}

/**
 * Calculates animation parameters from TimelineClipAnimation data.
 * This supports explicit start/end positions and scales from the TimelineEditor.
 *
 * Uses the transition registry for entry/exit transitions when available,
 * falling back to legacy fadeIn/fadeOut for backward compatibility.
 *
 * @param frame - Current frame number (local to this clip)
 * @param durationInFrames - Total frames for this clip
 * @param fps - Frames per second
 * @param animation - TimelineClipAnimation data
 * @param compositionWidth - Composition width in pixels (for correct pan calculation)
 * @param compositionHeight - Composition height in pixels (for correct pan calculation)
 * @returns Complete animation parameters
 */
export function calculateTimelineAnimationParams(
  frame: number,
  durationInFrames: number,
  fps: number,
  animation: TimelineClipAnimation,
  compositionWidth: number,
  compositionHeight: number
): AnimationParams {
  const duration = Math.max(durationInFrames, 1);
  const progress = frame / duration;
  const easedProgress = applyEasing(progress, animation.easing);

  // Interpolate scale
  const scale = interpolate(
    easedProgress,
    [0, 1],
    [animation.startScale, animation.endScale],
    { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' }
  );

  // Interpolate normalized position (-1 to +1)
  const positionX = interpolate(
    easedProgress,
    [0, 1],
    [animation.startPosition.x, animation.endPosition.x],
    { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' }
  );

  const positionY = interpolate(
    easedProgress,
    [0, 1],
    [animation.startPosition.y, animation.endPosition.y],
    { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' }
  );

  // Scale-dependent pan in pixels.
  // At scale S with CSS `scale(S) translate(Xpx, Ypx)` and transformOrigin center,
  // the visible center shifts by S*X from the viewport center.
  // To reach the image edge: S*X = W/2*(S-1)  →  X = W*(S-1)/(2*S)
  // Position ±1 maps to this maximum, so the camera can pan to the image edge at any zoom.
  // Negated because CSS translate moves the IMAGE, not the viewport:
  // positive position = "show right side" requires moving the image LEFT (negative translate).
  const maxPanX = scale > 1 ? (compositionWidth * (scale - 1)) / (2 * scale) : 0;
  const maxPanY = scale > 1 ? (compositionHeight * (scale - 1)) / (2 * scale) : 0;
  const translateX = -positionX * maxPanX;
  const translateY = -positionY * maxPanY;

  // Calculate transition effects (opacity, clipPath, filter, overlay)
  const transitionResult = calculateTransitionEffects(frame, duration, fps, animation);

  return { scale, translateX, translateY, ...transitionResult };
}

/**
 * Resolves all transition effect fields from entry/exit transitions or legacy fadeIn/fadeOut.
 * Returns opacity, clipPath, filter, overlayColor, overlayOpacity.
 */
function calculateTransitionEffects(
  frame: number,
  totalFrames: number,
  fps: number,
  animation: TimelineClipAnimation
): Pick<AnimationParams, 'opacity' | 'clipPath' | 'filter' | 'overlayColor' | 'overlayOpacity'> {
  let opacity = 1;
  let clipPath: string | undefined;
  let filter: string | undefined;
  let overlayColor: string | undefined;
  let overlayOpacity: number | undefined;

  // --- Entry ---
  if (animation.entryTransition && animation.entryTransition.duration > 0) {
    const entryEffect = renderTransitionEffect(
      animation.entryTransition.type,
      frame, totalFrames, fps,
      animation.entryTransition.duration,
      'in'
    );
    opacity *= entryEffect.opacity;
    if (entryEffect.clipPath) clipPath = entryEffect.clipPath;
    if (entryEffect.filter) filter = entryEffect.filter;
    if (entryEffect.overlayColor) overlayColor = entryEffect.overlayColor;
    if (entryEffect.overlayOpacity !== undefined) overlayOpacity = entryEffect.overlayOpacity;
  } else if (animation.fadeIn && animation.fadeIn.duration > 0) {
    // Legacy fallback
    const fadeInFrames = Math.floor(animation.fadeIn.duration * fps);
    if (frame < fadeInFrames) {
      opacity = interpolate(frame, [0, fadeInFrames], [0, 1], {
        extrapolateRight: 'clamp',
        extrapolateLeft: 'clamp',
      });
    }
  }

  // --- Exit ---
  if (animation.exitTransition && animation.exitTransition.duration > 0) {
    const exitEffect = renderTransitionEffect(
      animation.exitTransition.type,
      frame, totalFrames, fps,
      animation.exitTransition.duration,
      'out'
    );
    opacity *= exitEffect.opacity;
    // Merge exit clipPath/filter — exit takes precedence if both active
    if (exitEffect.clipPath) clipPath = exitEffect.clipPath;
    if (exitEffect.filter) filter = exitEffect.filter;
    if (exitEffect.overlayColor) overlayColor = exitEffect.overlayColor;
    if (exitEffect.overlayOpacity !== undefined) {
      overlayOpacity = Math.max(overlayOpacity ?? 0, exitEffect.overlayOpacity);
    }
  } else if (animation.fadeOut && animation.fadeOut.duration > 0) {
    // Legacy fallback
    const fadeOutFrames = Math.floor(animation.fadeOut.duration * fps);
    const fadeOutStart = totalFrames - fadeOutFrames;
    if (frame > fadeOutStart) {
      const fadeOutOpacity = interpolate(frame, [fadeOutStart, totalFrames], [1, 0], {
        extrapolateRight: 'clamp',
        extrapolateLeft: 'clamp',
      });
      opacity *= fadeOutOpacity;
    }
  }

  return { opacity, clipPath, filter, overlayColor, overlayOpacity };
}

// ============================================
// EMPHASIS EFFECTS (overlay on camera motion)
// ============================================

/**
 * Delta values from emphasis effects, applied additively to camera animation.
 */
export interface EmphasisDelta {
  /** Multiplicative scale factor (1.0 = no change) */
  deltaScale: number;
  /** Additional X translation in pixels */
  deltaTranslateX: number;
  /** Additional Y translation in pixels */
  deltaTranslateY: number;
  /** Rotation in degrees */
  rotate: number;
}

const EMPHASIS_NONE: EmphasisDelta = {
  deltaScale: 1,
  deltaTranslateX: 0,
  deltaTranslateY: 0,
  rotate: 0,
};

/**
 * Emphasis effect input from the timeline editor.
 */
export interface EmphasisInput {
  type: string;
  intensity: number;
  speed: number;
}

/**
 * Calculates emphasis delta values for a given frame.
 * These deltas are applied ON TOP of the camera animation.
 *
 * @param frame - Current frame number (local to this clip)
 * @param durationInFrames - Total frames for this clip
 * @param fps - Frames per second
 * @param emphasis - Emphasis configuration
 * @returns Delta values to add/multiply with camera animation
 */
export function calculateEmphasisDelta(
  frame: number,
  durationInFrames: number,
  fps: number,
  emphasis: EmphasisInput
): EmphasisDelta {
  if (!emphasis || !emphasis.type) return EMPHASIS_NONE;

  const { type, intensity, speed } = emphasis;
  const t = frame / fps; // time in seconds

  switch (type) {
    case 'shake':
      return calculateShake(frame, durationInFrames, fps, intensity, speed);
    case 'pulse':
      return calculatePulse(t, intensity, speed);
    case 'bounce-in':
      return calculateBounceIn(frame, durationInFrames, fps, intensity, speed);
    case 'drift':
      return calculateDrift(t, intensity, speed);
    case 'wobble':
      return calculateWobble(t, intensity, speed);
    default:
      return EMPHASIS_NONE;
  }
}

/**
 * Shake: High-frequency jitter on translateX/Y.
 * Uses different frequencies for X and Y to avoid a perfectly circular pattern.
 * Decays slightly at clip start/end for natural feel.
 */
function calculateShake(
  frame: number,
  durationInFrames: number,
  fps: number,
  intensity: number,
  speed: number
): EmphasisDelta {
  const t = frame / fps;
  const amplitude = intensity * 8; // max ±8px at full intensity
  const freqX = speed * 18; // Hz — fast jitter
  const freqY = speed * 23; // slightly different for organic feel

  // Envelope: ramp up in first 3 frames, ramp down in last 3 frames
  const rampFrames = Math.min(3, Math.floor(durationInFrames / 4));
  let envelope = 1;
  if (frame < rampFrames) {
    envelope = frame / rampFrames;
  } else if (frame > durationInFrames - rampFrames) {
    envelope = (durationInFrames - frame) / rampFrames;
  }

  return {
    deltaScale: 1,
    deltaTranslateX: Math.sin(t * freqX * Math.PI * 2) * amplitude * envelope,
    deltaTranslateY: Math.cos(t * freqY * Math.PI * 2) * amplitude * 0.7 * envelope,
    rotate: 0,
  };
}

/**
 * Pulse: Rhythmic breathing scale oscillation.
 * Scale oscillates between 1.0 and 1.0 + (intensity * 0.06).
 */
function calculatePulse(t: number, intensity: number, speed: number): EmphasisDelta {
  const amplitude = intensity * 0.06; // max 6% scale change
  const freq = speed * 1.2; // slow breathing (1.2 Hz at speed=1)
  // sin produces -1..+1, map to 0..1 for always-positive pulse
  const pulse = (Math.sin(t * freq * Math.PI * 2 - Math.PI / 2) + 1) / 2;

  return {
    deltaScale: 1 + pulse * amplitude,
    deltaTranslateX: 0,
    deltaTranslateY: 0,
    rotate: 0,
  };
}

/**
 * Bounce-In: Entrance effect with elastic overshoot.
 * Plays once over the first ~0.6s of the clip, then holds at 1.0.
 */
function calculateBounceIn(
  frame: number,
  durationInFrames: number,
  fps: number,
  intensity: number,
  speed: number
): EmphasisDelta {
  const bounceDuration = (0.6 / speed) * fps; // frames for the bounce
  if (frame >= bounceDuration) return EMPHASIS_NONE;

  const progress = frame / bounceDuration; // 0 → 1
  const overshoot = intensity * 0.15; // max 15% overshoot

  // Spring-like curve: starts small, overshoots, settles at 1.0
  // Using damped sine: scale = 1 + overshoot * sin(π * p) * (1-p)^2
  const springScale = 1 + overshoot * Math.sin(Math.PI * progress * 2.5) * Math.pow(1 - progress, 2);

  // Also bounce in from below slightly
  const translateY = intensity * 20 * Math.pow(1 - progress, 3); // starts 20px below

  return {
    deltaScale: springScale,
    deltaTranslateX: 0,
    deltaTranslateY: translateY,
    rotate: 0,
  };
}

/**
 * Drift: Gentle floating movement with slow sine waves.
 * X and Y use different frequencies for organic feel.
 */
function calculateDrift(t: number, intensity: number, speed: number): EmphasisDelta {
  const amplitude = intensity * 6; // max ±6px
  const freqX = speed * 0.4; // very slow
  const freqY = speed * 0.55; // slightly different

  return {
    deltaScale: 1,
    deltaTranslateX: Math.sin(t * freqX * Math.PI * 2) * amplitude,
    deltaTranslateY: Math.sin(t * freqY * Math.PI * 2 + 1.3) * amplitude * 0.8,
    rotate: 0,
  };
}

/**
 * Wobble: Gentle oscillating rotation around center.
 * Tilts left/right by up to ±3 degrees at full intensity.
 */
function calculateWobble(t: number, intensity: number, speed: number): EmphasisDelta {
  const maxAngle = intensity * 3; // max ±3 degrees
  const freq = speed * 0.8; // moderate speed

  return {
    deltaScale: 1,
    deltaTranslateX: 0,
    deltaTranslateY: 0,
    rotate: Math.sin(t * freq * Math.PI * 2) * maxAngle,
  };
}

/**
 * Merges camera animation params with emphasis deltas.
 */
export function mergeEmphasis(
  params: AnimationParams,
  delta: EmphasisDelta
): AnimationParams & { rotate: number } {
  return {
    scale: params.scale * delta.deltaScale,
    translateX: params.translateX + delta.deltaTranslateX,
    translateY: params.translateY + delta.deltaTranslateY,
    opacity: params.opacity,
    clipPath: params.clipPath,
    filter: params.filter,
    overlayColor: params.overlayColor,
    overlayOpacity: params.overlayOpacity,
    rotate: delta.rotate,
  };
}

// ============================================
// OVERLAY ANIMATION SUPPORT
// ============================================

/**
 * Overlay animation result — screen-space positions + visual effects.
 */
export interface OverlayAnimationResult {
  /** Absolute position X (0..1 fraction of frame width) */
  positionX: number;
  /** Absolute position Y (0..1 fraction of frame height) */
  positionY: number;
  /** Multiplicative scale factor */
  scale: number;
  /** Opacity (0..1) */
  opacity: number;
  /** Rotation in degrees */
  rotate: number;
  /** CSS clip-path for transitions */
  clipPath?: string;
  /** CSS filter for transitions */
  filter?: string;
  /** Overlay color for fade transitions */
  overlayColor?: string;
  /** Overlay color opacity */
  overlayOpacity?: number;
}

/**
 * Maximum screen-fraction an overlay can drift per unit of animation position.
 * Position values of -1..+1 map to ±15% of screen at most.
 */
const OVERLAY_PAN_RANGE = 0.15;

/**
 * Calculates animation parameters for an overlay clip.
 *
 * Unlike image clips where positions (-1..+1) mean "pan within oversized image",
 * overlay positions are absolute screen placements (0..1). Animation positions
 * are applied as relative DELTAS from the base position.
 *
 * @param frame - Current frame number (local to this overlay)
 * @param durationInFrames - Total frames for this overlay
 * @param fps - Frames per second
 * @param animation - Animation data (same shape as TimelineClipAnimation)
 * @param basePositionX - Base screen position X (0..1)
 * @param basePositionY - Base screen position Y (0..1)
 * @param baseScale - Base scale factor
 * @param baseOpacity - Base opacity (0..1)
 */
export function calculateOverlayAnimationParams(
  frame: number,
  durationInFrames: number,
  fps: number,
  animation: TimelineClipAnimation,
  basePositionX: number,
  basePositionY: number,
  baseScale: number,
  baseOpacity: number
): OverlayAnimationResult {
  const duration = Math.max(durationInFrames, 1);
  const progress = frame / duration;
  const easedProgress = applyEasing(progress, animation.easing);

  // Interpolate animation position (-1..+1) and apply as delta from base
  const animPosX = interpolate(
    easedProgress, [0, 1],
    [animation.startPosition.x, animation.endPosition.x],
    { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' }
  );
  const animPosY = interpolate(
    easedProgress, [0, 1],
    [animation.startPosition.y, animation.endPosition.y],
    { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' }
  );

  // Apply as relative delta, clamped to screen bounds
  const positionX = Math.max(0, Math.min(1, basePositionX + animPosX * OVERLAY_PAN_RANGE));
  const positionY = Math.max(0, Math.min(1, basePositionY + animPosY * OVERLAY_PAN_RANGE));

  // Interpolate scale multiplicatively with base
  const animScale = interpolate(
    easedProgress, [0, 1],
    [animation.startScale, animation.endScale],
    { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' }
  );
  const scale = baseScale * animScale;

  // Calculate transition effects (opacity, clipPath, filter, overlay)
  const transitionResult = calculateTransitionEffects(frame, duration, fps, animation);
  const opacity = baseOpacity * transitionResult.opacity;

  // Calculate emphasis if present
  let rotate = 0;
  let finalPosX = positionX;
  let finalPosY = positionY;
  let finalScale = scale;

  if (animation.emphasis) {
    const emphasisDelta = calculateEmphasisDelta(frame, durationInFrames, fps, animation.emphasis);
    finalScale = scale * emphasisDelta.deltaScale;
    // Convert pixel deltas to screen fractions (using 1920x1080 reference)
    finalPosX = Math.max(0, Math.min(1, positionX + emphasisDelta.deltaTranslateX / 1920));
    finalPosY = Math.max(0, Math.min(1, positionY + emphasisDelta.deltaTranslateY / 1080));
    rotate = emphasisDelta.rotate;
  }

  return {
    positionX: finalPosX,
    positionY: finalPosY,
    scale: finalScale,
    opacity,
    rotate,
    clipPath: transitionResult.clipPath,
    filter: transitionResult.filter,
    overlayColor: transitionResult.overlayColor,
    overlayOpacity: transitionResult.overlayOpacity,
  };
}
