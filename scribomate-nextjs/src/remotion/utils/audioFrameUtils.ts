/**
 * Audio Frame Utilities
 *
 * Centralized frame calculations for Remotion audio components.
 * Ensures Sequence durationInFrames is always derived from the actual
 * audio source range + playbackRate, preventing rounding mismatches
 * between independent seconds-to-frames conversions.
 *
 * Problem solved:
 * - Timeline positions (timelineStart/End) and source positions (sourceStart/End)
 *   are stored as floats in seconds. Converting them to frames independently
 *   via Math.round() can produce off-by-one differences, causing audio cutoff.
 * - This utility derives the Sequence duration FROM the source frame count,
 *   guaranteeing the Sequence is always long enough for the audio to play fully.
 *
 * @see https://www.remotion.dev/docs/audio/order-of-operations
 * Remotion order: 1) Trim (startFrom/endAt) → 2) Offset (Sequence) → 3) Stretch (playbackRate)
 */

export interface AudioSequenceFrameParams {
  /** Start time on the timeline (seconds) */
  timelineStart: number;
  /** Start time in the source audio file (seconds) */
  sourceStart: number;
  /** End time in the source audio file (seconds) */
  sourceEnd: number;
  /** Playback speed multiplier (e.g. 1.0 = normal, 2.0 = double speed) */
  playbackRate: number;
  /** Frames per second (typically 30) */
  fps: number;
}

export interface AudioSequenceFrameResult {
  /** Frame at which the Sequence starts (Sequence `from` prop) */
  sequenceFrom: number;
  /** Duration of the Sequence in frames (Sequence `durationInFrames` prop) */
  sequenceDuration: number;
  /** Frame offset into the source audio (Audio `startFrom` prop) */
  audioStartFrom: number;
  /** Frame at which source audio ends (Audio `endAt` prop) */
  audioEndAt: number;
}

/**
 * Computes Remotion-safe frame values for an audio clip with source trimming.
 *
 * The key insight: Sequence durationInFrames is derived from the source
 * frame count divided by playbackRate (using Math.ceil), rather than from
 * independently rounded timeline positions. This guarantees the Sequence
 * is always long enough for the full audio to play.
 */
export function computeAudioSequenceFrames(
  params: AudioSequenceFrameParams
): AudioSequenceFrameResult {
  const { timelineStart, sourceStart, sourceEnd, playbackRate, fps } = params;

  const audioStartFrom = Math.round(sourceStart * fps);
  const audioEndAt = Math.round(sourceEnd * fps);
  const sourceFrameCount = audioEndAt - audioStartFrom;

  return {
    sequenceFrom: Math.round(timelineStart * fps),
    // ceil ensures the Sequence is never shorter than the audio needs
    sequenceDuration: Math.max(1, Math.ceil(sourceFrameCount / playbackRate)),
    audioStartFrom,
    audioEndAt,
  };
}

export interface SimpleAudioSequenceFrameParams {
  /** Start time on the timeline (seconds) */
  timelineStart: number;
  /** Duration on the timeline (seconds) */
  duration: number;
  /** Frames per second (typically 30) */
  fps: number;
}

export interface SimpleAudioSequenceFrameResult {
  /** Frame at which the Sequence starts */
  sequenceFrom: number;
  /** Duration of the Sequence in frames */
  sequenceDuration: number;
}

/**
 * Computes Remotion-safe frame values for a simple audio clip (no source trimming).
 *
 * Used for SFX/Music tracks that play from the beginning of their audio file.
 * Uses Math.ceil for duration to prevent last-frame cutoff from rounding down.
 */
export function computeSimpleAudioSequenceFrames(
  params: SimpleAudioSequenceFrameParams
): SimpleAudioSequenceFrameResult {
  const { timelineStart, duration, fps } = params;

  return {
    sequenceFrom: Math.round(timelineStart * fps),
    sequenceDuration: Math.max(1, Math.ceil(duration * fps)),
  };
}
