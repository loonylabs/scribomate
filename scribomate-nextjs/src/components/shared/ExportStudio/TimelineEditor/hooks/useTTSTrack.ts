/**
 * useTTSTrack Hook
 *
 * State management for TTS track segments.
 * Handles segment movement, speed changes, gaps, and export data generation.
 *
 * Story 3: TTS Track
 */

import { useState, useCallback, useMemo } from 'react';
import type { AudioSegment, AudioEditData } from '../TimelineEditor.types';

interface UseTTSTrackProps {
  /** Initial segments (from silence detection or loaded data) */
  initialSegments: AudioSegment[];
  /** URL of the original audio file */
  audioUrl: string;
  /** Original audio duration in seconds */
  audioDuration: number;
}

interface UseTTSTrackReturn {
  /** Current segments sorted by timeline position */
  segments: AudioSegment[];
  /** Total timeline duration after all edits */
  totalDuration: number;
  /** Complete audio edit data for export */
  audioEditData: AudioEditData;

  // Actions
  /** Move a segment to a new timeline position */
  moveSegment: (segmentId: string, newTimelineStart: number) => void;
  /** Change playback speed of a segment */
  setSegmentSpeed: (segmentId: string, playbackRate: number) => void;
  /** Insert a gap after a segment */
  insertGap: (afterSegmentId: string, gapDuration: number) => void;
  /** Remove gap before a segment (snap to previous) */
  removeGap: (beforeSegmentId: string) => void;
  /** Reset segments to initial state */
  resetSegments: (newSegments: AudioSegment[]) => void;
}

/**
 * Hook for managing TTS track segment state.
 *
 * Features:
 * - Segment repositioning (creates gaps/pauses)
 * - Playback speed adjustment per segment
 * - Gap insertion and removal
 * - Export data generation (AudioEditData)
 *
 * Key principle: Original audio is never modified.
 * All edits are stored as "instructions" that get applied during export.
 *
 * @example
 * ```tsx
 * const {
 *   segments,
 *   totalDuration,
 *   audioEditData,
 *   moveSegment,
 *   setSegmentSpeed,
 * } = useTTSTrack({
 *   initialSegments: detectedSegments,
 *   audioUrl: 'audio.mp3',
 *   audioDuration: 120,
 * });
 * ```
 */
export function useTTSTrack({
  initialSegments,
  audioUrl,
  audioDuration,
}: UseTTSTrackProps): UseTTSTrackReturn {
  const [segments, setSegments] = useState<AudioSegment[]>(initialSegments);

  /**
   * Move a segment to a new timeline position.
   * This can create gaps between segments.
   * If moving right causes overlap, subsequent segments are pushed forward.
   */
  const moveSegment = useCallback((segmentId: string, newTimelineStart: number) => {
    setSegments((prev) => {
      // First, update the moved segment
      const updated = prev.map((segment) => {
        if (segment.id !== segmentId) return segment;

        // Calculate effective duration with speed adjustment
        const effectiveDuration = segment.sourceDuration / segment.playbackRate;
        const clampedStart = Math.max(0, newTimelineStart);

        return {
          ...segment,
          timelineStart: clampedStart,
          timelineEnd: clampedStart + effectiveDuration,
        };
      });

      // Sort by timeline position to detect overlaps
      const sorted = [...updated].sort((a, b) => a.timelineStart - b.timelineStart);
      const movedIndex = sorted.findIndex((s) => s.id === segmentId);

      if (movedIndex === -1) return updated;

      // Push forward any overlapping subsequent segments (cascade)
      let result = [...sorted];
      for (let i = movedIndex + 1; i < result.length; i++) {
        const prevSegment = result[i - 1];
        const currentSegment = result[i];

        // Check for overlap
        const overlap = prevSegment.timelineEnd - currentSegment.timelineStart;

        if (overlap > 0) {
          // Push this segment forward
          result[i] = {
            ...currentSegment,
            timelineStart: currentSegment.timelineStart + overlap,
            timelineEnd: currentSegment.timelineEnd + overlap,
          };
        } else {
          // No more overlaps, stop cascading
          break;
        }
      }

      return result;
    });
  }, []);

  /**
   * Change playback speed of a segment.
   * Speed affects the timeline duration but not the source.
   */
  const setSegmentSpeed = useCallback((segmentId: string, playbackRate: number) => {
    setSegments((prev) =>
      prev.map((segment) => {
        if (segment.id !== segmentId) return segment;

        // Clamp speed to valid range
        const clampedRate = Math.max(0.5, Math.min(2.0, playbackRate));

        // Recalculate timeline end based on new speed
        const newEffectiveDuration = segment.sourceDuration / clampedRate;

        return {
          ...segment,
          playbackRate: clampedRate,
          timelineEnd: segment.timelineStart + newEffectiveDuration,
        };
      })
    );
  }, []);

  /**
   * Insert a gap (pause) after a specific segment.
   * All following segments are shifted forward.
   */
  const insertGap = useCallback((afterSegmentId: string, gapDuration: number) => {
    setSegments((prev) => {
      const sorted = [...prev].sort((a, b) => a.timelineStart - b.timelineStart);
      const targetIndex = sorted.findIndex((s) => s.id === afterSegmentId);

      if (targetIndex === -1 || targetIndex === sorted.length - 1) {
        // Segment not found or is last segment
        return prev;
      }

      // Shift all segments after the target
      return sorted.map((segment, index) => {
        if (index <= targetIndex) return segment;

        return {
          ...segment,
          timelineStart: segment.timelineStart + gapDuration,
          timelineEnd: segment.timelineEnd + gapDuration,
        };
      });
    });
  }, []);

  /**
   * Remove gap before a segment by snapping it to the previous segment.
   */
  const removeGap = useCallback((beforeSegmentId: string) => {
    setSegments((prev) => {
      const sorted = [...prev].sort((a, b) => a.timelineStart - b.timelineStart);
      const targetIndex = sorted.findIndex((s) => s.id === beforeSegmentId);

      if (targetIndex <= 0) {
        // Segment not found or is first segment
        return prev;
      }

      const prevSegment = sorted[targetIndex - 1];
      const currentSegment = sorted[targetIndex];
      const gap = currentSegment.timelineStart - prevSegment.timelineEnd;

      if (gap <= 0) {
        // No gap to remove
        return prev;
      }

      // Shift this and all following segments back by the gap amount
      return sorted.map((segment, index) => {
        if (index < targetIndex) return segment;

        return {
          ...segment,
          timelineStart: segment.timelineStart - gap,
          timelineEnd: segment.timelineEnd - gap,
        };
      });
    });
  }, []);

  /**
   * Reset segments to a new state (used when audio changes).
   */
  const resetSegments = useCallback((newSegments: AudioSegment[]) => {
    setSegments(newSegments);
  }, []);

  /**
   * Calculate total timeline duration.
   * This is the end time of the last segment.
   */
  const totalDuration = useMemo(() => {
    if (segments.length === 0) return audioDuration;

    const sorted = [...segments].sort((a, b) => b.timelineEnd - a.timelineEnd);
    return sorted[0].timelineEnd;
  }, [segments, audioDuration]);

  /**
   * Generate complete audio edit data for export.
   */
  const audioEditData: AudioEditData = useMemo(
    () => ({
      audioUrl,
      audioDuration,
      segments: [...segments].sort((a, b) => a.timelineStart - b.timelineStart),
      totalDuration,
    }),
    [audioUrl, audioDuration, segments, totalDuration]
  );

  /**
   * Sort segments by timeline position for rendering.
   */
  const sortedSegments = useMemo(
    () => [...segments].sort((a, b) => a.timelineStart - b.timelineStart),
    [segments]
  );

  return {
    segments: sortedSegments,
    totalDuration,
    audioEditData,
    moveSegment,
    setSegmentSpeed,
    insertGap,
    removeGap,
    resetSegments,
  };
}

export type { UseTTSTrackProps, UseTTSTrackReturn };
