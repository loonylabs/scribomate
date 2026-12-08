/**
 * useClipAnimation Hook
 *
 * Manages animation state for a selected image clip.
 * Provides preset selection, position/scale adjustments, and Auto-Link functionality.
 *
 * Story 4: Animation System
 * Story 6: Updated to use ImageTimelineClip type (animation is only for images)
 */

import { useCallback, useMemo } from 'react';
import type {
  ImageTimelineClip,
  OverlayTimelineClip,
  ClipAnimation,
  AnimationPreset,
  Position2D,
  EasingType,
  AnimationPresetConfig,
  EmphasisType,
  EmphasisConfig,
  ImageTransitionConfig,
} from '../TimelineEditor.types';
import {
  applyPreset,
  DEFAULT_ANIMATION,
  ANIMATION_PRESETS,
  SCALE_CONSTRAINTS,
  EMPHASIS_PRESETS,
  createDefaultEmphasis,
  type EmphasisPresetConfig,
} from '../config/animationPresets';

// ============================================================================
// Hook Interface
// ============================================================================

export interface UseClipAnimationProps {
  /** The clip being edited — image or overlay (null if none selected) */
  clip: ImageTimelineClip | OverlayTimelineClip | null;
  /** Callback to update the clip's animation */
  onUpdate: (clipId: string, animation: ClipAnimation) => void;
  /** Previous image clip for Auto-Link feature (optional, only relevant for image clips) */
  previousClip?: ImageTimelineClip | null;
}

export interface UseClipAnimationReturn {
  /** Current animation settings (or defaults if none) */
  animation: ClipAnimation;
  /** Whether Auto-Link is available (same image as previous clip) */
  canAutoLink: boolean;
  /** Whether Auto-Link is currently active */
  isAutoLinked: boolean;
  /** Whether there is ANY previous image clip (for Match Previous feature) */
  canMatchPrevious: boolean;
  /** Whether the match-previous lock is currently active */
  isMatchLocked: boolean;
  /** Available animation presets */
  presets: AnimationPresetConfig[];

  // Actions
  /** Update animation with partial values */
  updateAnimation: (updates: Partial<ClipAnimation>) => void;
  /** Apply a preset */
  selectPreset: (presetId: AnimationPreset) => void;
  /** Enable Auto-Link (copy end values from previous clip) */
  enableAutoLink: () => void;
  /** One-shot: copy start position/scale from previous clip's end values */
  matchPreviousStart: () => void;
  /** Toggle the match-previous lock (persisted on the clip) */
  toggleMatchLock: () => void;
  /** Set start position */
  setStartPosition: (position: Position2D) => void;
  /** Set end position */
  setEndPosition: (position: Position2D) => void;
  /** Set start scale */
  setStartScale: (scale: number) => void;
  /** Set end scale */
  setEndScale: (scale: number) => void;
  /** Set easing function */
  setEasing: (easing: EasingType) => void;
  /** Set entry transition (null to remove) */
  setEntryTransition: (config: ImageTransitionConfig | null) => void;
  /** Set exit transition (null to remove) */
  setExitTransition: (config: ImageTransitionConfig | null) => void;
  /** Set emphasis effect (null to disable) */
  setEmphasis: (type: EmphasisType | null) => void;
  /** Update emphasis intensity */
  setEmphasisIntensity: (intensity: number) => void;
  /** Update emphasis speed */
  setEmphasisSpeed: (speed: number) => void;
  /** Available emphasis presets */
  emphasisPresets: EmphasisPresetConfig[];
}

// ============================================================================
// Hook Implementation
// ============================================================================

export function useClipAnimation({
  clip,
  onUpdate,
  previousClip,
}: UseClipAnimationProps): UseClipAnimationReturn {
  // Current animation (with defaults)
  const animation = clip?.animation ?? DEFAULT_ANIMATION;

  // ========================================
  // Auto-Link Logic
  // ========================================

  /**
   * Auto-Link is available when:
   * - There's a previous clip
   * - Both clips reference the same image (momentId)
   */
  const canAutoLink = useMemo(() => {
    if (!clip || !previousClip) return false;
    // Auto-Link only available for image clips with the same moment
    if (!('momentId' in clip)) return false;
    return clip.momentId === previousClip.momentId;
  }, [clip, previousClip]);

  /**
   * Check if currently auto-linked:
   * Start values match end values of previous clip
   */
  const isAutoLinked = useMemo(() => {
    if (!canAutoLink || !previousClip?.animation) return false;

    const prevEnd = previousClip.animation;
    const tolerance = 0.001; // Float comparison tolerance

    return (
      Math.abs(animation.startPosition.x - prevEnd.endPosition.x) < tolerance &&
      Math.abs(animation.startPosition.y - prevEnd.endPosition.y) < tolerance &&
      Math.abs(animation.startScale - prevEnd.endScale) < tolerance
    );
  }, [canAutoLink, previousClip, animation]);

  // ========================================
  // Match Previous Logic (works for ANY previous image clip)
  // ========================================

  /** Whether there is ANY previous image clip available */
  const canMatchPrevious = useMemo(() => {
    return !!clip && !!previousClip;
  }, [clip, previousClip]);

  /** Whether the persistent match-previous lock is active */
  const isMatchLocked = useMemo(() => {
    return !!animation.matchPreviousLocked;
  }, [animation.matchPreviousLocked]);

  // ========================================
  // Update Helpers
  // ========================================

  /**
   * Update animation with partial values.
   * Marks preset as 'custom' unless explicitly setting a preset.
   */
  const updateAnimation = useCallback(
    (updates: Partial<ClipAnimation>) => {
      if (!clip) return;

      // Non-camera changes should not mark the preset as 'custom'
      const nonCameraKeys = ['emphasis', 'entryTransition', 'exitTransition'];
      const isNonCameraChange = Object.keys(updates).every((k) => nonCameraKeys.includes(k));
      const newAnimation: ClipAnimation = {
        ...animation,
        ...updates,
        // Mark as custom if manually changing camera values (unless preset is explicitly set)
        preset: updates.preset ?? (isNonCameraChange ? animation.preset : 'custom'),
      };

      onUpdate(clip.id, newAnimation);
    },
    [clip, animation, onUpdate]
  );

  /**
   * Apply a preset (sets all values from preset config).
   */
  const selectPreset = useCallback(
    (presetId: AnimationPreset) => {
      if (!clip) return;

      const presetValues = applyPreset(presetId);
      if (!presetValues) return;

      const newAnimation: ClipAnimation = {
        ...animation,
        ...presetValues,
      };

      onUpdate(clip.id, newAnimation);
    },
    [clip, animation, onUpdate]
  );

  /**
   * Enable Auto-Link: copy end values from previous clip as start values.
   */
  const enableAutoLink = useCallback(() => {
    if (!clip || !previousClip?.animation) return;

    const prevAnim = previousClip.animation;

    updateAnimation({
      startPosition: { ...prevAnim.endPosition },
      startScale: prevAnim.endScale,
    });
  }, [clip, previousClip, updateAnimation]);

  /**
   * One-shot: Copy start position/scale from previous clip's end values.
   * Works for ANY previous image clip (not just same momentId).
   */
  const matchPreviousStart = useCallback(() => {
    if (!clip || !previousClip?.animation) return;

    const prevAnim = previousClip.animation;
    updateAnimation({
      startPosition: { ...prevAnim.endPosition },
      startScale: prevAnim.endScale,
    });
  }, [clip, previousClip, updateAnimation]);

  /**
   * Toggle the match-previous lock. When locked, start values stay synced
   * with previous clip's end values. Also applies immediately on enable.
   */
  const toggleMatchLock = useCallback(() => {
    if (!clip) return;

    const newLocked = !animation.matchPreviousLocked;

    if (newLocked && previousClip?.animation) {
      // Enable lock: immediately sync + set flag
      const prevAnim = previousClip.animation;
      updateAnimation({
        startPosition: { ...prevAnim.endPosition },
        startScale: prevAnim.endScale,
        matchPreviousLocked: true,
      });
    } else {
      // Disable lock: just clear the flag
      updateAnimation({
        matchPreviousLocked: undefined,
      });
    }
  }, [clip, animation.matchPreviousLocked, previousClip, updateAnimation]);

  // ========================================
  // Position Setters
  // ========================================

  const setStartPosition = useCallback(
    (position: Position2D) => {
      updateAnimation({ startPosition: position });
    },
    [updateAnimation]
  );

  const setEndPosition = useCallback(
    (position: Position2D) => {
      updateAnimation({ endPosition: position });
    },
    [updateAnimation]
  );

  // ========================================
  // Scale Setters
  // ========================================

  const setStartScale = useCallback(
    (scale: number) => {
      const clamped = Math.max(
        SCALE_CONSTRAINTS.min,
        Math.min(scale, SCALE_CONSTRAINTS.max)
      );
      updateAnimation({ startScale: clamped });
    },
    [updateAnimation]
  );

  const setEndScale = useCallback(
    (scale: number) => {
      const clamped = Math.max(
        SCALE_CONSTRAINTS.min,
        Math.min(scale, SCALE_CONSTRAINTS.max)
      );
      updateAnimation({ endScale: clamped });
    },
    [updateAnimation]
  );

  // ========================================
  // Easing Setter
  // ========================================

  const setEasing = useCallback(
    (easing: EasingType) => {
      updateAnimation({ easing });
    },
    [updateAnimation]
  );

  // ========================================
  // Transition Setters
  // ========================================

  const setEntryTransition = useCallback(
    (config: ImageTransitionConfig | null) => {
      updateAnimation({
        entryTransition: config && config.type !== 'none' ? config : undefined,
      });
    },
    [updateAnimation]
  );

  const setExitTransition = useCallback(
    (config: ImageTransitionConfig | null) => {
      updateAnimation({
        exitTransition: config && config.type !== 'none' ? config : undefined,
      });
    },
    [updateAnimation]
  );

  // ========================================
  // Emphasis Setters
  // ========================================

  const setEmphasis = useCallback(
    (type: EmphasisType | null) => {
      if (!clip) return;
      if (type === null) {
        // Remove emphasis — pass full animation without emphasis
        const { emphasis: _removed, ...rest } = animation;
        onUpdate(clip.id, { ...rest, preset: rest.preset });
      } else {
        const emphasisConfig = createDefaultEmphasis(type);
        updateAnimation({ emphasis: emphasisConfig } as Partial<ClipAnimation>);
      }
    },
    [clip, animation, onUpdate, updateAnimation]
  );

  const setEmphasisIntensity = useCallback(
    (intensity: number) => {
      if (!animation.emphasis) return;
      updateAnimation({
        emphasis: { ...animation.emphasis, intensity },
      } as Partial<ClipAnimation>);
    },
    [animation, updateAnimation]
  );

  const setEmphasisSpeed = useCallback(
    (speed: number) => {
      if (!animation.emphasis) return;
      updateAnimation({
        emphasis: { ...animation.emphasis, speed },
      } as Partial<ClipAnimation>);
    },
    [animation, updateAnimation]
  );

  // ========================================
  // Return
  // ========================================

  return {
    animation,
    canAutoLink,
    isAutoLinked,
    canMatchPrevious,
    isMatchLocked,
    presets: ANIMATION_PRESETS,
    emphasisPresets: EMPHASIS_PRESETS,

    updateAnimation,
    selectPreset,
    enableAutoLink,
    matchPreviousStart,
    toggleMatchLock,
    setStartPosition,
    setEndPosition,
    setStartScale,
    setEndScale,
    setEasing,
    setEntryTransition,
    setExitTransition,
    setEmphasis,
    setEmphasisIntensity,
    setEmphasisSpeed,
  };
}
