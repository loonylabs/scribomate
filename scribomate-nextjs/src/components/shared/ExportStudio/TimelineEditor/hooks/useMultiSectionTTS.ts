/**
 * useMultiSectionTTS Hook
 *
 * Manages audio segments for multiple sections in a single TTS track.
 * Concatenates segments sequentially and handles per-section editing.
 *
 * @since Multi-Section TTS Track (Story 3 Extension)
 */

import { useState, useCallback, useMemo } from 'react';
import type { AudioSegment, AudioEditData, AudioSource } from '../TimelineEditor.types';

export interface UseMultiSectionTTSProps {
  /** Audio sources from all sections */
  audioSources: AudioSource[];
  /** Initial segments grouped by sectionId */
  initialSegmentsBySection?: Map<string, AudioSegment[]>;
  /** Timeline offsets for each section (from useMultiAudioAnalysis) */
  getTimelineOffset: (sectionId: string) => number;
}

export interface UseMultiSectionTTSReturn {
  /** All segments from all sections (concatenated) */
  segments: AudioSegment[];
  /** Total duration across all segments */
  totalDuration: number;
  /** Move a segment to a new timeline position */
  moveSegment: (segmentId: string, newTimelineStart: number) => void;
  /** Change playback speed for a segment */
  setSegmentSpeed: (segmentId: string, playbackRate: number) => void;
  /** Trim a segment edge (adjust sourceStart or sourceEnd) */
  trimSegment: (segmentId: string, edge: 'start' | 'end', deltaSeconds: number) => void;
  /** Remove a gap between segments */
  removeGap: (afterSegmentId: string) => void;
  /** Split a segment at a global timeline time — creates two segments */
  splitSegment: (segmentId: string, globalSplitTime: number) => void;
  /** Reset segments for a specific section */
  resetSectionSegments: (sectionId: string, segments: AudioSegment[]) => void;
  /** Get audio edit data for a specific section */
  getAudioEditData: (sectionId: string) => AudioEditData | null;
  /** Get segments for a specific section */
  getSectionSegments: (sectionId: string) => AudioSegment[];
  /** Update volume/fade settings for a segment */
  updateSegmentSettings: (segmentId: string, updates: Partial<Pick<AudioSegment, 'volume' | 'fadeIn' | 'fadeOut'>>) => void;
}

/**
 * Manage audio segments for multiple sections in a single TTS track.
 *
 * Segments are concatenated based on section timeline offsets:
 * - Section 1 segments: offset by 0s
 * - Section 2 segments: offset by Section 1 duration
 * - Section 3 segments: offset by Section 1 + Section 2 duration
 */
export function useMultiSectionTTS({
  audioSources,
  initialSegmentsBySection,
  getTimelineOffset,
}: UseMultiSectionTTSProps): UseMultiSectionTTSReturn {
  // Store segments grouped by sectionId
  const [segmentsBySection, setSegmentsBySection] = useState<Map<string, AudioSegment[]>>(
    () => initialSegmentsBySection || new Map()
  );

  // Concatenate all segments with timeline offsets
  const segments = useMemo(() => {
    const allSegments: AudioSegment[] = [];

    for (const source of audioSources) {
      const sectionSegments = segmentsBySection.get(source.sectionId) || [];
      const offset = getTimelineOffset(source.sectionId);

      // Apply timeline offset to each segment
      const offsetSegments = sectionSegments.map((seg) => ({
        ...seg,
        timelineStart: seg.timelineStart + offset,
        timelineEnd: seg.timelineEnd + offset,
      }));

      allSegments.push(...offsetSegments);
    }

    // Sort by timeline start
    return allSegments.sort((a, b) => a.timelineStart - b.timelineStart);
  }, [audioSources, segmentsBySection, getTimelineOffset]);

  // Calculate total duration
  const totalDuration = useMemo(() => {
    if (segments.length === 0) return 0;
    return Math.max(...segments.map((s) => s.timelineEnd));
  }, [segments]);

  // Move segment (adjust timeline position)
  const moveSegment = useCallback((segmentId: string, newTimelineStart: number) => {
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);

      // Find which section this segment belongs to
      for (const [sectionId, segments] of updated) {
        const segmentIndex = segments.findIndex((s) => s.id === segmentId);
        if (segmentIndex === -1) continue;

        const segment = segments[segmentIndex];
        const offset = getTimelineOffset(sectionId);

        // Convert global timeline position to section-relative position
        const relativeTimelineStart = newTimelineStart - offset;
        const duration = segment.timelineEnd - segment.timelineStart;

        // Update segment
        const updatedSegments = [...segments];
        updatedSegments[segmentIndex] = {
          ...segment,
          timelineStart: relativeTimelineStart,
          timelineEnd: relativeTimelineStart + duration,
        };

        updated.set(sectionId, updatedSegments);
        break;
      }

      return updated;
    });
    // Notification happens in TTSTrack.tsx via useEffect (line 99-117)
  }, [getTimelineOffset]);

  // Set segment playback speed
  const setSegmentSpeed = useCallback((segmentId: string, playbackRate: number) => {
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);

      // Find which section this segment belongs to
      for (const [sectionId, segments] of updated) {
        const segmentIndex = segments.findIndex((s) => s.id === segmentId);
        if (segmentIndex === -1) continue;

        const segment = segments[segmentIndex];
        const sourceDuration = segment.sourceEnd - segment.sourceStart;
        const newTimelineDuration = sourceDuration / playbackRate;

        // Update segment
        const updatedSegments = [...segments];
        updatedSegments[segmentIndex] = {
          ...segment,
          playbackRate,
          timelineEnd: segment.timelineStart + newTimelineDuration,
        };

        updated.set(sectionId, updatedSegments);
        break;
      }

      return updated;
    });
    // Notification happens in TTSTrack.tsx via useEffect (line 99-117)
  }, []);

  // Trim segment edge (adjust sourceStart or sourceEnd)
  const trimSegment = useCallback((segmentId: string, edge: 'start' | 'end', deltaSeconds: number) => {
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);

      for (const [sectionId, segments] of updated) {
        const segmentIndex = segments.findIndex((s) => s.id === segmentId);
        if (segmentIndex === -1) continue;

        const segment = segments[segmentIndex];
        const source = audioSources.find((s) => s.sectionId === sectionId);
        const audioDuration = source?.audioDuration ?? segment.sourceEnd;

        const updatedSegments = [...segments];

        if (edge === 'start') {
          // Move sourceStart, keep timelineEnd fixed (left edge moves, right stays)
          const newSourceStart = Math.max(0, Math.min(segment.sourceEnd - 0.1, segment.sourceStart + deltaSeconds));
          const newSourceDuration = segment.sourceEnd - newSourceStart;
          const newTimelineStart = segment.timelineEnd - newSourceDuration / segment.playbackRate;
          updatedSegments[segmentIndex] = {
            ...segment,
            sourceStart: newSourceStart,
            sourceDuration: newSourceDuration,
            timelineStart: newTimelineStart,
          };
        } else {
          // Move sourceEnd, keep timelineStart fixed
          const newSourceEnd = Math.max(segment.sourceStart + 0.1, Math.min(audioDuration, segment.sourceEnd + deltaSeconds));
          const newSourceDuration = newSourceEnd - segment.sourceStart;
          updatedSegments[segmentIndex] = {
            ...segment,
            sourceEnd: newSourceEnd,
            sourceDuration: newSourceDuration,
            timelineEnd: segment.timelineStart + newSourceDuration / segment.playbackRate,
          };
        }

        updated.set(sectionId, updatedSegments);
        break;
      }

      return updated;
    });
    // Notification happens in TTSTrack.tsx via useEffect
  }, [audioSources]);

  // Remove gap between segments (move next segment to end of previous)
  const removeGap = useCallback((afterSegmentId: string) => {
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);

      // Find which section this segment belongs to
      for (const [sectionId, segments] of updated) {
        const segmentIndex = segments.findIndex((s) => s.id === afterSegmentId);
        if (segmentIndex === -1 || segmentIndex === segments.length - 1) continue;

        const segment = segments[segmentIndex];
        const nextSegment = segments[segmentIndex + 1];
        const gap = nextSegment.timelineStart - segment.timelineEnd;

        if (gap <= 0) continue; // No gap to remove

        // Shift this segment and all following segments
        const updatedSegments = segments.map((s, i) => {
          if (i <= segmentIndex) return s;
          return {
            ...s,
            timelineStart: s.timelineStart - gap,
            timelineEnd: s.timelineEnd - gap,
          };
        });

        updated.set(sectionId, updatedSegments);
        break;
      }

      return updated;
    });
    // Notification happens in TTSTrack.tsx via useEffect (line 99-117)
  }, []);

  // Split a segment at a global timeline time
  const splitSegment = useCallback((segmentId: string, globalSplitTime: number) => {
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);

      for (const [sectionId, sectionSegments] of updated) {
        const segmentIndex = sectionSegments.findIndex((s) => s.id === segmentId);
        if (segmentIndex === -1) continue;

        const segment = sectionSegments[segmentIndex];
        const offset = getTimelineOffset(sectionId);

        // Convert global split time to section-relative
        const relativeSplitTime = globalSplitTime - offset;

        // Validate: split must be inside the segment with a minimum margin
        const MIN_DURATION = 0.1;
        if (
          relativeSplitTime <= segment.timelineStart + MIN_DURATION ||
          relativeSplitTime >= segment.timelineEnd - MIN_DURATION
        ) {
          return prev;
        }

        // Calculate how far into the source audio the split point falls
        const timelineOffsetInSegment = relativeSplitTime - segment.timelineStart;
        const sourceOffsetAtSplit = timelineOffsetInSegment * segment.playbackRate;
        const splitSourcePosition = segment.sourceStart + sourceOffsetAtSplit;

        const segmentBefore: AudioSegment = {
          ...segment,
          id: `${segment.id}-a`,
          timelineEnd: relativeSplitTime,
          sourceEnd: splitSourcePosition,
          sourceDuration: splitSourcePosition - segment.sourceStart,
        };

        const segmentAfter: AudioSegment = {
          ...segment,
          id: `${segment.id}-b`,
          timelineStart: relativeSplitTime,
          sourceStart: splitSourcePosition,
          sourceDuration: segment.sourceEnd - splitSourcePosition,
        };

        const updatedSegments = [...sectionSegments];
        updatedSegments.splice(segmentIndex, 1, segmentBefore, segmentAfter);
        updated.set(sectionId, updatedSegments);
        break;
      }

      return updated;
    });
  }, [getTimelineOffset]);

  // Update segment audio settings (volume, fadeIn, fadeOut)
  const updateSegmentSettings = useCallback((segmentId: string, updates: Partial<Pick<AudioSegment, 'volume' | 'fadeIn' | 'fadeOut'>>) => {
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);

      for (const [sectionId, segments] of updated) {
        const segmentIndex = segments.findIndex((s) => s.id === segmentId);
        if (segmentIndex === -1) continue;

        const updatedSegments = [...segments];
        updatedSegments[segmentIndex] = {
          ...segments[segmentIndex],
          ...updates,
        };

        updated.set(sectionId, updatedSegments);
        break;
      }

      return updated;
    });
  }, []);

  // Reset segments for a specific section
  const resetSectionSegments = useCallback((sectionId: string, segments: AudioSegment[]) => {
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);
      updated.set(sectionId, segments);
      return updated;
    });
  }, []);

  // Get audio edit data for a specific section
  const getAudioEditData = useCallback(
    (sectionId: string): AudioEditData | null => {
      const source = audioSources.find((s) => s.sectionId === sectionId);
      if (!source) return null;

      const segments = segmentsBySection.get(sectionId) || [];
      const totalDuration = segments.length > 0 ? Math.max(...segments.map((s) => s.timelineEnd)) : 0;

      return {
        // Persistence still carries the download-URL form (keeps the
        // existing Zod schema and DB rows compatible). In-memory, the
        // canonical shape is `audioMediaRef`.
        audioUrl: `https://drive.google.com/uc?id=${source.audioMediaRef.fileId}&export=download`,
        audioDuration: source.audioDuration,
        segments,
        totalDuration,
      };
    },
    [audioSources, segmentsBySection]
  );

  // Get segments for a specific section
  const getSectionSegments = useCallback(
    (sectionId: string): AudioSegment[] => {
      return segmentsBySection.get(sectionId) || [];
    },
    [segmentsBySection]
  );

  return {
    segments,
    totalDuration,
    moveSegment,
    setSegmentSpeed,
    updateSegmentSettings,
    trimSegment,
    removeGap,
    splitSegment,
    resetSectionSegments,
    getAudioEditData,
    getSectionSegments,
  };
}
