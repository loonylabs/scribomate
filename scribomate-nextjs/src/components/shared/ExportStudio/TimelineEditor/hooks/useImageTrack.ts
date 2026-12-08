/**
 * useImageTrack Hook
 *
 * Manages state and operations for the Clip Track in the Timeline Editor.
 * Supports both image clips and video clips with type-aware operations.
 * Provides clip management: move, resize, split, select, remove, and settings updates.
 *
 * Story 2: Image Track state management.
 * Story 6: Extended to support video clips via discriminated union.
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type {
  TimelineClip,
  ImageTimelineClip,
  VideoTimelineClip,
  SFXTimelineClip,
  ClipAnimation,
  VideoClipSettings,
  AudioSettings,
  OverlaySettings,
  TextOverlaySettings,
  SplitClipResult,
  ClipTrackState,
} from '../TimelineEditor.types';
import { isImageClip, isVideoClip, isSFXClip, isMusicClip, isAudioClip, isOverlayClip, isTextOverlayClip } from '../TimelineEditor.types';
import { getMinDuration } from '../config/clipRegistry';
import { DEFAULT_ANIMATION } from '../config/animationPresets';

// ============================================================================
// Constants
// ============================================================================

const DEFAULT_MIN_CLIP_DURATION = 0.5; // Minimum clip duration in seconds
const ADJACENCY_TOLERANCE = 0.01; // Tolerance for detecting adjacent clips (handles floating point)

// ============================================================================
// Helper Functions for Linked Clips
// ============================================================================

/**
 * Find the clip linked to the left of this clip.
 * A clip is "linked to the left" if some other clip's linkedToClipId points to this clip.
 */
function findLeftLinkedClip(
  clip: TimelineClip,
  allClips: TimelineClip[]
): TimelineClip | null {
  if (!isImageClip(clip)) return null;
  return (
    allClips.find(
      (c) => isImageClip(c) && c.linkedToClipId === clip.id
    ) ?? null
  );
}

/**
 * Find the clip linked to the right of this clip.
 * This is simply the clip that this clip's linkedToClipId points to.
 */
function findRightLinkedClip(
  clip: TimelineClip,
  allClips: TimelineClip[]
): TimelineClip | null {
  if (!isImageClip(clip) || !clip.linkedToClipId) return null;
  return allClips.find((c) => c.id === clip.linkedToClipId) ?? null;
}

// ============================================================================
// Link Chain (unified — replaces old Linked + Dock)
// ============================================================================

/**
 * Find ALL clips that should move together with the given clip.
 * Follows linkedToClipId forward (this clip → target) and backward (others → this clip).
 * BFS expansion until no new clips are found.
 */
function findLinkedChain(
  clip: TimelineClip,
  allClips: TimelineClip[]
): Set<string> {
  const chain = new Set<string>();
  const toProcess = [clip.id];

  while (toProcess.length > 0) {
    const currentId = toProcess.pop()!;
    if (chain.has(currentId)) continue;

    const currentClip = allClips.find((c) => c.id === currentId);
    if (!currentClip) continue;

    chain.add(currentId);

    // Forward: this clip is linked to another (right neighbour)
    if (isImageClip(currentClip) && currentClip.linkedToClipId) {
      if (!chain.has(currentClip.linkedToClipId)) {
        toProcess.push(currentClip.linkedToClipId);
      }
    }

    // Backward: other clips linked to this one
    for (const c of allClips) {
      if (isImageClip(c) && c.linkedToClipId === currentId && !chain.has(c.id)) {
        toProcess.push(c.id);
      }
    }
  }

  return chain;
}

// ============================================================================
// Apply Link-All (pure function)
// ============================================================================

/**
 * Link all image clips to their right neighbour (sorted by startTime).
 * Pure function version of linkAllClips for use in the auto-link wrapper.
 * The last image clip has no right neighbour → its link is cleared.
 */
function applyLinkAll(clips: TimelineClip[]): TimelineClip[] {
  const imageClips = clips.filter(isImageClip).sort((a, b) => a.startTime - b.startTime);
  if (imageClips.length < 2) return clips;

  // Build a map: clipId → rightNeighbourId
  const linkMap = new Map<string, string>();
  for (let i = 0; i < imageClips.length - 1; i++) {
    linkMap.set(imageClips[i].id, imageClips[i + 1].id);
  }

  return clips.map((c) => {
    if (!isImageClip(c)) return c;
    const targetId = linkMap.get(c.id);
    // Last image clip: no right neighbour → clear link
    if (!targetId) {
      return c.linkedToClipId ? { ...c, linkedToClipId: undefined } : c;
    }
    // Already linked to correct target → no change
    if (c.linkedToClipId === targetId) return c;
    return { ...c, linkedToClipId: targetId };
  });
}

// ============================================================================
// Link Constraint Enforcement
// ============================================================================

/**
 * Enforce link constraints: for each image clip with linkedToClipId,
 * snap it so its endTime touches the target's startTime (maintain duration).
 * Clears orphaned links (target missing). Iterates until stable for cascades.
 */
function enforceLinkConstraints(clips: TimelineClip[]): TimelineClip[] {
  let result = [...clips];
  const MAX_ITERATIONS = 10;

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    let changed = false;

    result = result.map((clip) => {
      if (!isImageClip(clip) || !clip.linkedToClipId) return clip;

      const target = result.find((c) => c.id === clip.linkedToClipId);
      if (!target) {
        // Orphaned link — clear it
        changed = true;
        return { ...clip, linkedToClipId: undefined };
      }

      // Snap: clip.endTime = target.startTime, maintain duration
      const desiredEnd = target.startTime;
      const desiredStart = desiredEnd - clip.duration;

      if (Math.abs(clip.startTime - desiredStart) < ADJACENCY_TOLERANCE &&
          Math.abs(clip.endTime - desiredEnd) < ADJACENCY_TOLERANCE) {
        return clip; // Already in position
      }

      changed = true;
      return {
        ...clip,
        startTime: desiredStart,
        endTime: desiredEnd,
      };
    });

    if (!changed) break;
  }

  return result;
}

// ============================================================================
// Hook Interface
// ============================================================================

export interface UseImageTrackProps {
  /** Initial clips to load */
  initialClips: TimelineClip[];
  /** Minimum allowed clip duration in seconds (default: 0.5) */
  minClipDuration?: number;
  /** Whether auto-link lock is enabled (keeps all image clips linked after every mutation) */
  autoLinkEnabled?: boolean;
  /** Callback when autoLinkEnabled changes internally */
  onAutoLinkChange?: (enabled: boolean) => void;
}

export interface UseImageTrackReturn {
  /** All clips sorted by startTime */
  clips: TimelineClip[];
  /** Currently selected clip, or null */
  selectedClip: TimelineClip | null;
  /** ID of currently selected clip, or null */
  selectedClipId: string | null;

  // Selection
  /** Select a clip by ID (or null to deselect) */
  selectClip: (clipId: string | null) => void;

  // Clip Operations
  /** Move a clip to a new start time (maintains duration) */
  moveClip: (clipId: string, newStartTime: number) => void;
  /** Resize a clip by adjusting start or end time */
  resizeClip: (clipId: string, edge: 'start' | 'end', newTime: number) => void;
  /** Split a clip at a specific time, returns the two new clips or null if invalid */
  splitClip: (clipId: string, splitTime: number) => SplitClipResult | null;
  /** Remove a clip from the track */
  removeClip: (clipId: string) => void;
  /** Add a new clip to the track */
  addClip: (clip: TimelineClip) => void;

  // Image Animation
  /** Set animation for a specific image clip */
  setClipAnimation: (clipId: string, animation: ClipAnimation) => void;

  // Video Settings
  /** Set video settings for a specific video clip */
  setVideoSettings: (clipId: string, settings: VideoClipSettings) => void;

  // Audio Controls (SFX + Music)
  /** Set playback speed for an audio clip (SFX or Music) */
  setClipSpeed: (clipId: string, speed: number) => void;
  /** Set audio settings for an audio clip (SFX or Music) */
  setAudioSettings: (clipId: string, settings: AudioSettings) => void;

  // Overlay Controls
  /** Set overlay settings for an overlay clip (position, scale, opacity) */
  setOverlaySettings: (clipId: string, settings: OverlaySettings) => void;
  /** Set animation for an overlay clip (camera motion, transitions, emphasis) */
  setOverlayAnimation: (clipId: string, animation: ClipAnimation) => void;

  // Text Overlay Controls
  /** Set text overlay settings for a text overlay clip */
  setTextOverlaySettings: (clipId: string, settings: TextOverlaySettings) => void;

  // Link & Snap
  /** Snap a clip to its left or right neighbour (one-time, no auto-follow) */
  moveClipToNeighbour: (clipId: string, direction: 'left' | 'right') => void;
  /** Set link state for an image clip (pass target clip ID to link, null to unlink) */
  setClipLink: (clipId: string, linkedToClipId: string | null) => void;

  // Composite Operations
  /** Split a clip at splitTime and auto-link both halves to their neighbours. Returns the two new clips or null if invalid. */
  splitAndLink: (clipId: string, splitTime: number) => SplitClipResult | null;

  // Bulk Operations
  /** Link all clips together in sequence (auto-apply when auto-link is enabled) */
  linkAllClips: () => void;
  /** Replace all clips (used for loading saved data) */
  setClips: (clips: TimelineClip[]) => void;

  // Auto-Link Lock
  /** Whether auto-link lock is currently enabled */
  autoLinkEnabled: boolean;
  /** Toggle auto-link lock on/off */
  setAutoLinkEnabled: (enabled: boolean) => void;
}

// ============================================================================
// Hook Implementation
// ============================================================================

export function useImageTrack({
  initialClips,
  minClipDuration = DEFAULT_MIN_CLIP_DURATION,
  autoLinkEnabled: initialAutoLinkEnabled = false,
  onAutoLinkChange,
}: UseImageTrackProps): UseImageTrackReturn {
  const [rawClips, rawSetClips] = useState<TimelineClip[]>(initialClips);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const hasEverSynced = useRef(initialClips.length > 0); // Track if we've synced initial data

  // Auto-link lock state
  const [autoLinkEnabled, setAutoLinkEnabledState] = useState(initialAutoLinkEnabled);
  const autoLinkRef = useRef(initialAutoLinkEnabled);

  // Keep ref in sync with state
  useEffect(() => {
    autoLinkRef.current = autoLinkEnabled;
  }, [autoLinkEnabled]);

  // Public setter: updates state + notifies parent
  const setAutoLinkEnabled = useCallback((enabled: boolean) => {
    setAutoLinkEnabledState(enabled);
    onAutoLinkChange?.(enabled);
    // When enabling, immediately apply link-all to current clips
    if (enabled) {
      rawSetClips((prev) => enforceLinkConstraints(applyLinkAll(prev)));
    }
  }, [onAutoLinkChange]);

  // Wrapped setter: every mutation passes through auto-link if enabled
  const setClipsState = useCallback((updater: TimelineClip[] | ((prev: TimelineClip[]) => TimelineClip[])) => {
    rawSetClips((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return autoLinkRef.current ? enforceLinkConstraints(applyLinkAll(next)) : next;
    });
  }, []);

  // ONE-TIME sync: Only sync when initialClips changes from empty to non-empty (async data load)
  // After first sync, ignore all further changes to prevent echo loops
  // Uses rawSetClips to bypass auto-link (initial data should be loaded as-is)
  useEffect(() => {
    // Only sync if we haven't synced yet AND initialClips is now non-empty
    if (!hasEverSynced.current && initialClips.length > 0) {
      rawSetClips(initialClips);
      hasEverSynced.current = true;
    }
  }, [initialClips]);

  // ========================================
  // Computed Values
  // ========================================

  /**
   * Get the currently selected clip object
   */
  const selectedClip = useMemo(
    () => rawClips.find((c) => c.id === selectedClipId) ?? null,
    [rawClips, selectedClipId]
  );

  /**
   * Clips sorted by start time
   */
  const sortedClips = useMemo(
    () => [...rawClips].sort((a, b) => a.startTime - b.startTime),
    [rawClips]
  );

  // ========================================
  // Selection
  // ========================================

  const selectClip = useCallback((clipId: string | null) => {
    setSelectedClipId(clipId);
  }, []);

  // ========================================
  // Clip Movement
  // ========================================

  /**
   * Move a clip to a new start time (duration stays the same).
   * Linked clips (via linkedToClipId chain) move together as a block.
   */
  const moveClip = useCallback((clipId: string, newStartTime: number) => {
    setClipsState((prev) => {
      const clip = prev.find((c) => c.id === clipId);
      if (!clip) return prev;

      // Find ALL clips that move together (linked chain)
      const movingIds = findLinkedChain(clip, prev);

      // Calculate the delta from the moved clip
      const delta = newStartTime - clip.startTime;

      // Clamp: ensure earliest clip in chain doesn't go below 0
      const movingClips = prev
        .filter((c) => movingIds.has(c.id))
        .sort((a, b) => a.startTime - b.startTime);
      const firstClip = movingClips[0];
      const clampedDelta = Math.max(-firstClip.startTime, delta);

      const moved = prev.map((c) => {
        if (!movingIds.has(c.id)) return c;

        return {
          ...c,
          startTime: c.startTime + clampedDelta,
          endTime: c.endTime + clampedDelta,
        };
      });

      return enforceLinkConstraints(moved);
    });
  }, []);

  // ========================================
  // Clip Resizing
  // ========================================

  /**
   * Resize a clip by adjusting start or end time.
   * Enforces minimum clip duration (type-aware: images vs videos have different minimums).
   * Adjacent linked clips (same momentId) are adjusted to maintain seamless connection.
   */
  const resizeClip = useCallback(
    (clipId: string, edge: 'start' | 'end', newTime: number) => {
      setClipsState((prev) => {
        const clip = prev.find((c) => c.id === clipId);
        if (!clip) return prev;

        // Get type-aware minimum duration for this clip
        const clipMinDuration = Math.max(minClipDuration, getMinDuration(clip));

        let result: TimelineClip[];

        if (edge === 'start') {
          // Resizing start edge
          const maxStart = clip.endTime - clipMinDuration;
          let clampedStart = Math.max(0, Math.min(newTime, maxStart));

          // Find linked clip to the left (clip whose linkedToClipId points to this clip)
          const leftClip = findLeftLinkedClip(clip, prev);

          if (leftClip) {
            // Ensure left clip maintains minimum duration
            const leftMinDuration = Math.max(minClipDuration, getMinDuration(leftClip));
            const leftMinEnd = leftClip.startTime + leftMinDuration;
            clampedStart = Math.max(clampedStart, leftMinEnd);
          }

          // For audio clips: drag-left cannot extend past the start of the source
          // audio. The earliest reachable startTime is the timeline position where
          // sourceOffset would clamp to 0 — i.e. `currentStart - currentSourceOffset`
          // (in source-time, scaled back by playbackRate). Without this guard, the
          // clip keeps growing on the left while sourceOffset stays clamped at 0,
          // producing visual drag without semantic effect.
          if (isAudioClip(clip)) {
            const sourceOffset = clip.sourceOffset ?? 0;
            const minStartFromSource = clip.startTime - sourceOffset / clip.playbackRate;
            clampedStart = Math.max(clampedStart, minStartFromSource);
          }

          result = prev.map((c) => {
            if (c.id === clipId) {
              const updated: typeof c = {
                ...c,
                startTime: clampedStart,
                duration: c.endTime - clampedStart,
              };
              // For audio clips, update sourceOffset when trimming from start
              if (isAudioClip(c) && isAudioClip(updated)) {
                const timeDelta = clampedStart - c.startTime;
                const currentOffset = c.sourceOffset || 0;
                updated.sourceOffset = Math.max(0, currentOffset + timeDelta * c.playbackRate);
              }
              return updated;
            }
            if (leftClip && c.id === leftClip.id) {
              // Adjust left clip's end to match (maintain seamless connection)
              return {
                ...c,
                endTime: clampedStart,
                duration: clampedStart - c.startTime,
              };
            }
            return c;
          });
        } else {
          // Resizing end edge
          const minEnd = clip.startTime + clipMinDuration;
          let clampedEnd = Math.max(minEnd, newTime);

          // Find linked clip to the right (this clip's linkedToClipId target)
          const rightClip = findRightLinkedClip(clip, prev);

          if (rightClip) {
            // Ensure right clip maintains minimum duration
            const rightMinDuration = Math.max(minClipDuration, getMinDuration(rightClip));
            const rightMaxStart = rightClip.endTime - rightMinDuration;
            clampedEnd = Math.min(clampedEnd, rightMaxStart);
          }

          result = prev.map((c) => {
            if (c.id === clipId) {
              return {
                ...c,
                endTime: clampedEnd,
                duration: clampedEnd - c.startTime,
              };
            }
            if (rightClip && c.id === rightClip.id) {
              // Adjust right clip's start to match (maintain seamless connection)
              return {
                ...c,
                startTime: clampedEnd,
                duration: c.endTime - clampedEnd,
              };
            }
            return c;
          });
        }

        return enforceLinkConstraints(result);
      });
    },
    [minClipDuration]
  );

  // ========================================
  // Clip Splitting
  // ========================================

  /**
   * Split a clip at a specific time
   * Creates two clips from one, both referencing the same media (image or video)
   * Returns null if split would result in clips shorter than minClipDuration
   *
   * For image clips: resets animation on the second clip
   * For video clips: adjusts trim points appropriately
   */
  const splitClip = useCallback(
    (clipId: string, splitTime: number): SplitClipResult | null => {
      const clip = rawClips.find((c) => c.id === clipId);
      if (!clip) return null;

      // Get type-aware minimum duration
      const clipMinDuration = Math.max(minClipDuration, getMinDuration(clip));

      // Validate split time is within clip bounds with enough room
      if (
        splitTime <= clip.startTime + clipMinDuration ||
        splitTime >= clip.endTime - clipMinDuration
      ) {
        return null; // Split would create clips that are too short
      }

      let clipBefore: TimelineClip;
      let clipAfter: TimelineClip;

      if (isImageClip(clip)) {
        // Image clip: create two image clips, link them, reset animation on the second
        const beforeId = `${clip.id}-a`;
        const afterId = `${clip.id}-b`;

        clipBefore = {
          ...clip,
          id: beforeId,
          endTime: splitTime,
          duration: splitTime - clip.startTime,
          linkedToClipId: afterId, // Explicitly link left → right
          imageMode: 'static', // Lock image after split so both halves are independently editable
        } as ImageTimelineClip;

        clipAfter = {
          ...clip,
          id: afterId,
          startTime: splitTime,
          duration: clip.endTime - splitTime,
          animation: { ...DEFAULT_ANIMATION },
          linkedToClipId: clip.linkedToClipId, // Inherit original's forward link (if any)
          imageMode: 'static', // Lock image after split so both halves are independently editable
        } as ImageTimelineClip;
      } else if (isAudioClip(clip)) {
        // SFX/Music clip: create two audio clips, adjust sourceOffset for the second
        // sourceOffset tracks where in the source audio file playback starts
        const timelineOffset = splitTime - clip.startTime;
        const sourceOffsetAfter = (clip.sourceOffset || 0) + timelineOffset * clip.playbackRate;

        clipBefore = {
          ...clip,
          id: `${clip.id}-a`,
          endTime: splitTime,
          duration: splitTime - clip.startTime,
        };

        clipAfter = {
          ...clip,
          id: `${clip.id}-b`,
          startTime: splitTime,
          duration: clip.endTime - splitTime,
          sourceOffset: sourceOffsetAfter,
        };
      } else {
        // Video clip: create two video clips, adjust trim points
        // TypeScript exhaustive check: at this point clip must be a VideoTimelineClip
        const videoClip = clip as VideoTimelineClip;
        const originalSettings = videoClip.videoSettings;
        const splitRatio = (splitTime - clip.startTime) / clip.duration;

        // Calculate trim points based on the split position
        const trimStart = originalSettings?.trimStart ?? 0;
        const trimEnd = originalSettings?.trimEnd ?? originalSettings?.originalDuration ?? clip.duration;
        const trimDuration = trimEnd - trimStart;
        const splitPointInTrim = trimStart + (trimDuration * splitRatio);

        clipBefore = {
          ...videoClip,
          id: `${clip.id}-a`,
          endTime: splitTime,
          duration: splitTime - clip.startTime,
          videoSettings: originalSettings ? {
            ...originalSettings,
            trimEnd: splitPointInTrim,
          } : undefined,
        } as VideoTimelineClip;

        clipAfter = {
          ...videoClip,
          id: `${clip.id}-b`,
          startTime: splitTime,
          duration: clip.endTime - splitTime,
          videoSettings: originalSettings ? {
            ...originalSettings,
            trimStart: splitPointInTrim,
          } : undefined,
        } as VideoTimelineClip;
      }

      // Update state: replace original clip with two new clips
      setClipsState((prev) => {
        const index = prev.findIndex((c) => c.id === clipId);
        if (index === -1) return prev;

        const newClips = [...prev];
        newClips.splice(index, 1, clipBefore, clipAfter);
        return newClips;
      });

      // Keep selection on the first part
      setSelectedClipId(clipBefore.id);

      return { clipBefore, clipAfter };
    },
    [rawClips, minClipDuration, setClipsState]
  );

  // ========================================
  // Clip Removal
  // ========================================

  /**
   * Remove a clip from the track
   * Clears selection if the removed clip was selected
   */
  const removeClip = useCallback(
    (clipId: string) => {
      setClipsState((prev) => {
        const filtered = prev.filter((c) => c.id !== clipId);
        // Clear linkedToClipId on any clips that were linked to the removed clip
        return filtered.map((c) => {
          if (isImageClip(c) && c.linkedToClipId === clipId) {
            return { ...c, linkedToClipId: undefined };
          }
          return c;
        });
      });

      if (selectedClipId === clipId) {
        setSelectedClipId(null);
      }
    },
    [selectedClipId]
  );

  // ========================================
  // Clip Addition
  // ========================================

  /**
   * Add a new clip to the track
   */
  const addClip = useCallback((clip: TimelineClip) => {
    setClipsState((prev) => [...prev, clip]);
  }, []);

  // ========================================
  // Animation Updates
  // ========================================

  /**
   * Set animation settings for a specific image clip
   * Used by Animation Editor in Story 4
   */
  const setClipAnimation = useCallback(
    (clipId: string, animation: ClipAnimation) => {
      setClipsState((prev) => {
        // First: apply animation to the target clip
        let updated = prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          if (!isImageClip(clip)) {
            console.warn(`setClipAnimation called on non-image clip: ${clipId}`);
            return clip;
          }
          return { ...clip, animation };
        });

        // Second: propagate to next clip(s) that have matchPreviousLocked
        const sortedImageClips = updated.filter(isImageClip).sort((a, b) => a.startTime - b.startTime);
        const updatedIndex = sortedImageClips.findIndex((c) => c.id === clipId);
        if (updatedIndex >= 0 && updatedIndex < sortedImageClips.length - 1) {
          const nextClip = sortedImageClips[updatedIndex + 1];
          if (nextClip.animation?.matchPreviousLocked) {
            updated = updated.map((clip) => {
              if (clip.id !== nextClip.id || !isImageClip(clip) || !clip.animation) return clip;
              return {
                ...clip,
                animation: {
                  ...clip.animation,
                  startPosition: { ...animation.endPosition },
                  startScale: animation.endScale,
                },
              };
            });
          }
        }

        return updated;
      });
    },
    []
  );

  /**
   * Set video settings for a specific video clip
   * Used by Video Clip Editor
   */
  const setVideoSettings = useCallback(
    (clipId: string, settings: VideoClipSettings) => {
      setClipsState((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          // Only apply video settings to video clips
          if (!isVideoClip(clip)) {
            console.warn(`setVideoSettings called on non-video clip: ${clipId}`);
            return clip;
          }
          return { ...clip, videoSettings: settings };
        })
      );
    },
    []
  );

  /**
   * Set playback speed for an audio clip (SFX or Music).
   * Updates the playbackRate property (0.5 - 2.0).
   */
  const setClipSpeed = useCallback(
    (clipId: string, speed: number) => {
      setClipsState((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          if (!isAudioClip(clip)) {
            console.warn(`setClipSpeed called on non-audio clip: ${clipId}`);
            return clip;
          }
          return { ...clip, playbackRate: speed };
        })
      );
    },
    []
  );

  /**
   * Set audio settings for an audio clip (SFX or Music).
   * Updates volume, playbackRate, fadeIn, fadeOut.
   */
  const setAudioSettings = useCallback(
    (clipId: string, settings: AudioSettings) => {
      setClipsState((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          if (!isAudioClip(clip)) {
            console.warn(`setAudioSettings called on non-audio clip: ${clipId}`);
            return clip;
          }
          return {
            ...clip,
            volume: settings.volume,
            playbackRate: settings.playbackRate,
            fadeIn: settings.fadeIn,
            fadeOut: settings.fadeOut,
          };
        })
      );
    },
    []
  );

  // ========================================
  // Overlay Controls
  // ========================================

  /**
   * Set overlay settings for an overlay clip.
   * Updates positionX, positionY, scale, opacity.
   */
  const setOverlaySettings = useCallback(
    (clipId: string, settings: OverlaySettings) => {
      setClipsState((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          if (!isOverlayClip(clip)) {
            console.warn(`setOverlaySettings called on non-overlay clip: ${clipId}`);
            return clip;
          }
          return {
            ...clip,
            positionX: settings.positionX,
            positionY: settings.positionY,
            scale: settings.scale,
            opacity: settings.opacity,
          };
        })
      );
    },
    []
  );

  /**
   * Set animation for an overlay clip.
   * Updates the animation field (camera motion, transitions, emphasis).
   */
  const setOverlayAnimation = useCallback(
    (clipId: string, animation: ClipAnimation) => {
      setClipsState((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          if (!isOverlayClip(clip)) {
            console.warn(`setOverlayAnimation called on non-overlay clip: ${clipId}`);
            return clip;
          }
          return {
            ...clip,
            animation,
          };
        })
      );
    },
    []
  );

  // ========================================
  // Text Overlay Controls
  // ========================================

  /**
   * Set text overlay settings for a text overlay clip.
   * Updates all text styling properties.
   */
  const setTextOverlaySettings = useCallback(
    (clipId: string, settings: TextOverlaySettings) => {
      setClipsState((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          if (!isTextOverlayClip(clip)) {
            console.warn(`setTextOverlaySettings called on non-text-overlay clip: ${clipId}`);
            return clip;
          }
          return {
            ...clip,
            ...settings,
          };
        })
      );
    },
    []
  );

  // ========================================
  // Link & Snap
  // ========================================

  /**
   * Snap a clip to its left or right neighbour (one-time, no auto-follow).
   * Only works for image clips. Maintains clip duration.
   */
  const moveClipToNeighbour = useCallback((clipId: string, direction: 'left' | 'right') => {
    setClipsState((prev) => {
      const clip = prev.find((c) => c.id === clipId);
      if (!clip || !isImageClip(clip)) return prev;

      // Sort image clips by startTime
      const imageClips = prev.filter(isImageClip).sort((a, b) => a.startTime - b.startTime);
      const idx = imageClips.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;

      if (direction === 'right') {
        const next = imageClips[idx + 1];
        if (!next) return prev;
        // Snap: clip.endTime = next.startTime
        const newEnd = next.startTime;
        const newStart = newEnd - clip.duration;
        if (Math.abs(clip.startTime - newStart) < ADJACENCY_TOLERANCE) return prev; // Already adjacent
        return prev.map((c) =>
          c.id === clipId ? { ...c, startTime: newStart, endTime: newEnd } : c
        );
      } else {
        const prevClip = imageClips[idx - 1];
        if (!prevClip) return prev;
        // Snap: clip.startTime = prevClip.endTime
        const newStart = prevClip.endTime;
        const newEnd = newStart + clip.duration;
        if (Math.abs(clip.startTime - newStart) < ADJACENCY_TOLERANCE) return prev;
        return prev.map((c) =>
          c.id === clipId ? { ...c, startTime: newStart, endTime: newEnd } : c
        );
      }
    });
  }, []);

  /**
   * Set link state for an image clip.
   * When linked, the clip snaps to the target's left side and auto-follows.
   * Pass null to unlink.
   */
  const setClipLink = useCallback((clipId: string, linkedToClipId: string | null) => {
    setClipsState((prev) => {
      const updated = prev.map((c) => {
        if (c.id !== clipId || !isImageClip(c)) return c;
        return {
          ...c,
          linkedToClipId: linkedToClipId ?? undefined,
        };
      });
      return enforceLinkConstraints(updated);
    });
  }, []);

  // ========================================
  // Composite Operations
  // ========================================

  /**
   * Split a clip at splitTime and auto-link both halves to their neighbours.
   * The split itself already links clipBefore → clipAfter (done in splitClip).
   * This additionally snaps + links clipBefore to its left neighbour,
   * and clipAfter to its right neighbour.
   */
  const splitAndLink = useCallback(
    (clipId: string, splitTime: number): SplitClipResult | null => {
      const result = splitClip(clipId, splitTime);
      if (!result) return null;

      const { clipBefore, clipAfter } = result;

      // After split, snap + link each half to its outer neighbour.
      // splitClip already linked clipBefore → clipAfter internally.
      // We now link left neighbour → clipBefore and clipAfter → right neighbour.
      setClipsState((prev) => {
        const imageClips = prev.filter(isImageClip).sort((a, b) => a.startTime - b.startTime);

        const beforeIdx = imageClips.findIndex((c) => c.id === clipBefore.id);
        const afterIdx = imageClips.findIndex((c) => c.id === clipAfter.id);

        let updated = [...prev];

        // Snap clipBefore to left neighbour and set link
        if (beforeIdx > 0) {
          const leftNeighbour = imageClips[beforeIdx - 1];
          updated = updated.map((c) => {
            if (c.id === leftNeighbour.id && isImageClip(c)) {
              // Link left neighbour → clipBefore (snap endTime → clipBefore.startTime)
              return { ...c, linkedToClipId: clipBefore.id };
            }
            return c;
          });
        }

        // Snap clipAfter to right neighbour and set link
        if (afterIdx >= 0 && afterIdx < imageClips.length - 1) {
          const rightNeighbour = imageClips[afterIdx + 1];
          updated = updated.map((c) => {
            if (c.id === clipAfter.id && isImageClip(c)) {
              // Link clipAfter → right neighbour
              return { ...c, linkedToClipId: rightNeighbour.id };
            }
            return c;
          });
        }

        return enforceLinkConstraints(updated);
      });

      return result;
    },
    [splitClip]
  );

  // ========================================
  // Bulk Operations
  // ========================================

  /**
   * Link all image clips to their right neighbour.
   * Delegates to the pure applyLinkAll function + enforceLinkConstraints.
   */
  const linkAllClips = useCallback(() => {
    setClipsState((prev) => enforceLinkConstraints(applyLinkAll(prev)));
  }, [setClipsState]);

  /**
   * Replace all clips (used for loading saved data).
   * Bypasses auto-link to preserve the exact clip state being loaded.
   */
  const setClips = useCallback((newClips: TimelineClip[]) => {
    rawSetClips(newClips);
    setSelectedClipId(null);
  }, []);

  // ========================================
  // Return
  // ========================================

  return {
    clips: sortedClips,
    selectedClip,
    selectedClipId,

    selectClip,
    moveClip,
    resizeClip,
    splitClip,
    removeClip,
    addClip,
    setClipAnimation,
    setVideoSettings,
    setClipSpeed,
    setAudioSettings,
    setOverlaySettings,
    setOverlayAnimation,
    setTextOverlaySettings,
    moveClipToNeighbour,
    setClipLink,
    splitAndLink,
    linkAllClips,
    setClips,
    autoLinkEnabled,
    setAutoLinkEnabled,
  };
}
