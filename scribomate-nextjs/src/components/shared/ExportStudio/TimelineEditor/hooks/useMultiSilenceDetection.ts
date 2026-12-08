/**
 * useMultiSilenceDetection Hook
 *
 * Detects silence in multiple audio sources to generate initial segments.
 * Performs silence detection directly without violating Rules of Hooks.
 *
 * @since Multi-Section TTS Track (Story 3 Extension)
 */

import { useState, useEffect, useMemo } from 'react';
import type { AudioSegment, SilenceDetectionOptions } from '../TimelineEditor.types';

export interface LoadedSource {
  sectionId: string;
  audioBuffer: AudioBuffer | null;
}

// ---------------------------------------------------------------------------
// Default silence detection parameters
// Exported so callers (and tests) can reference or override individual values.
// ---------------------------------------------------------------------------

/**
 * RMS amplitude threshold – a 50 ms window whose RMS is below this value
 * counts as "silent".
 *
 * 0.01 is very strict: only near-digital-silence qualifies.
 * 0.015 is a good middle ground for clean TTS audio.
 * Raise to ~0.02–0.04 if TTS audio has noticeable background noise and
 * segments aren't splitting where expected.
 */
export const DEFAULT_SILENCE_THRESHOLD = 0.015;

/**
 * Minimum consecutive silence (seconds) required before the algorithm
 * considers it a valid split point.
 *
 * 0.3 s (300 ms) catches natural sentence pauses in TTS output.
 * Increase if you get too many splits; decrease if long pauses are missed.
 */
export const DEFAULT_MIN_SILENCE_DURATION = 0.4;

/**
 * Minimum resulting segment duration (seconds). Any segment shorter than
 * this is merged with its neighbours instead of kept standalone.
 *
 * 5.0 s prevents tiny "orphan" segments that are hard to work with in the
 * timeline. Lower to ~1–2 s if you need finer-grained control.
 */
export const DEFAULT_MIN_SEGMENT_DURATION = 5.0;

export const DEFAULT_SILENCE_DETECTION_OPTIONS: SilenceDetectionOptions = {
  threshold: DEFAULT_SILENCE_THRESHOLD,
  minSilenceDuration: DEFAULT_MIN_SILENCE_DURATION,
  minSegmentDuration: DEFAULT_MIN_SEGMENT_DURATION,
};

export interface UseMultiSilenceDetectionProps {
  /** Loaded audio sources with buffers */
  loadedSources: LoadedSource[];
  /** Optional overrides for silence detection parameters (defaults exported above) */
  options?: Partial<SilenceDetectionOptions>;
}

/**
 * Run silence detection for each loaded audio source.
 * Returns a Map of segments grouped by sectionId.
 *
 * @param props.options – partial overrides; unset keys fall back to defaults.
 */
export function useMultiSilenceDetection({
  loadedSources,
  options,
}: UseMultiSilenceDetectionProps): Map<string, AudioSegment[]> {
  // Merge caller overrides with defaults (stable ref via useMemo)
  const resolvedOptions = useMemo<SilenceDetectionOptions>(
    () => ({ ...DEFAULT_SILENCE_DETECTION_OPTIONS, ...options }),
    [options]
  );

  const [segmentsBySection, setSegmentsBySection] = useState<Map<string, AudioSegment[]>>(
    new Map()
  );

  useEffect(() => {
    // Process only NEW sources (that have audioBuffer but no segments yet)
    setSegmentsBySection((prev) => {
      const updated = new Map(prev);
      let hasChanges = false;

      for (const source of loadedSources) {
        // Skip if no audioBuffer
        if (!source.audioBuffer) continue;

        // Skip if already processed AND has segments (don't skip empty!)
        const existingSegments = updated.get(source.sectionId);
        if (existingSegments && existingSegments.length > 0) continue;

        // Perform silence detection manually (without calling useSilenceDetection hook)
        const segments = detectSilence(source.audioBuffer, source.sectionId, resolvedOptions);
        updated.set(source.sectionId, segments);
        hasChanges = true;
      }

      return hasChanges ? updated : prev;
    });
  }, [loadedSources, resolvedOptions]);

  return segmentsBySection;
}

/**
 * Detect silence in audio buffer and create segments.
 * Direct implementation to avoid Rules of Hooks violation.
 *
 * @param audioBuffer  – decoded audio data
 * @param sectionId    – section this audio belongs to
 * @param options      – silence detection tuning parameters (see exported defaults)
 */
function detectSilence(
  audioBuffer: AudioBuffer,
  sectionId: string,
  options: SilenceDetectionOptions,
): AudioSegment[] {
  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;

  const { threshold: silenceThreshold, minSilenceDuration, minSegmentDuration } = options;

  // Analyze in 50ms windows
  const windowSize = Math.floor(sampleRate * 0.05);
  const numWindows = Math.floor(channelData.length / windowSize);

  // Calculate RMS for each window
  const windowRMS: number[] = [];
  for (let i = 0; i < numWindows; i++) {
    const start = i * windowSize;
    const end = Math.min(start + windowSize, channelData.length);

    let sumSquares = 0;
    for (let j = start; j < end; j++) {
      sumSquares += channelData[j] * channelData[j];
    }

    const rms = Math.sqrt(sumSquares / (end - start));
    windowRMS.push(rms);
  }

  // Find silence regions
  const silenceRegions: Array<{ start: number; end: number }> = [];
  let silenceStart: number | null = null;

  for (let i = 0; i < windowRMS.length; i++) {
    const time = (i * windowSize) / sampleRate;
    const isSilent = windowRMS[i] < silenceThreshold;

    if (isSilent && silenceStart === null) {
      silenceStart = time;
    } else if (!isSilent && silenceStart !== null) {
      const silenceDuration = time - silenceStart;
      if (silenceDuration >= minSilenceDuration) {
        silenceRegions.push({ start: silenceStart, end: time });
      }
      silenceStart = null;
    }
  }

  // Close final silence region if needed
  if (silenceStart !== null) {
    silenceRegions.push({ start: silenceStart, end: duration });
  }

  // Create raw segments from non-silence regions (no minimum duration filter yet)
  const rawSegments: Array<{ start: number; end: number }> = [];
  let currentTime = 0;

  for (const silence of silenceRegions) {
    if (silence.start > currentTime) {
      rawSegments.push({ start: currentTime, end: silence.start });
    }
    currentTime = silence.end;
  }

  // Add final segment if there's audio after last silence
  if (currentTime < duration) {
    rawSegments.push({ start: currentTime, end: duration });
  }

  // Accumulate consecutive raw segments until their combined span (including
  // the silence gaps between them) reaches minSegmentDuration, then cut.
  // This avoids both dropping audio AND cascading everything into one segment.
  const mergedSegments: Array<{ start: number; end: number }> = [];
  let accumStart: number | null = null;
  let accumEnd: number | null = null;

  for (const raw of rawSegments) {
    if (accumStart === null) {
      // Start a new accumulated segment
      accumStart = raw.start;
      accumEnd = raw.end;
    } else {
      // Extend current accumulation to include this raw segment (+ gap)
      accumEnd = raw.end;
    }

    // If accumulated span is long enough, finalize it
    if (accumEnd! - accumStart >= minSegmentDuration) {
      mergedSegments.push({ start: accumStart, end: accumEnd! });
      accumStart = null;
      accumEnd = null;
    }
  }

  // Flush remaining accumulation
  if (accumStart !== null && accumEnd !== null) {
    if (mergedSegments.length > 0) {
      // Too short to stand alone — merge with previous segment
      mergedSegments[mergedSegments.length - 1].end = accumEnd;
    } else {
      // Only segment — keep it regardless of duration
      mergedSegments.push({ start: accumStart, end: accumEnd });
    }
  }

  // Convert to AudioSegment objects
  const segments: AudioSegment[] = mergedSegments.map((seg, i) => ({
    id: `${sectionId}-seg-${i}`,
    sectionId,
    sourceStart: seg.start,
    sourceEnd: seg.end,
    sourceDuration: seg.end - seg.start,
    timelineStart: seg.start,
    timelineEnd: seg.end,
    playbackRate: 1.0,
  }));

  // If no segments at all (entire audio is silence), create one segment for everything
  if (segments.length === 0) {
    segments.push({
      id: `${sectionId}-seg-0`,
      sectionId,
      sourceStart: 0,
      sourceEnd: duration,
      sourceDuration: duration,
      timelineStart: 0,
      timelineEnd: duration,
      playbackRate: 1.0,
    });
    return segments;
  }

  // Distribute silence between neighboring segments (half to left, half to right).
  // This keeps natural pauses within segments instead of creating hard gaps.
  for (let i = 0; i < segments.length - 1; i++) {
    const left = segments[i];
    const right = segments[i + 1];
    const gapStart = left.sourceEnd;
    const gapEnd = right.sourceStart;
    const gap = gapEnd - gapStart;

    if (gap > 0) {
      const midpoint = gapStart + gap / 2;
      left.sourceEnd = midpoint;
      right.sourceStart = midpoint;
    }
  }

  // Preserve leading/trailing silence by clamping to full audio duration
  segments[0].sourceStart = 0;
  segments[segments.length - 1].sourceEnd = duration;

  // Recompute durations and place segments back-to-back on timeline (no gaps)
  let timelineTime = 0;
  for (const segment of segments) {
    segment.sourceDuration = segment.sourceEnd - segment.sourceStart;
    segment.timelineStart = timelineTime;
    segment.timelineEnd = timelineTime + segment.sourceDuration;
    timelineTime = segment.timelineEnd;
  }

  return segments;
}
