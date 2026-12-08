/**
 * Audio Fade Utilities
 *
 * Shared linear fade math used by both the Timeline Editor preview
 * (Web Audio GainNode) and the Remotion export (<Audio volume={...} />).
 *
 * A single source of truth guarantees Preview = Export parity.
 */

export interface FadeClipInput {
  /** Clip duration in seconds (effective, i.e. already speed-adjusted for TTS segments) */
  duration: number;
  /** Base volume (peak level), 0..1 */
  volume: number;
  /** Optional fade in config */
  fadeIn?: { duration: number };
  /** Optional fade out config */
  fadeOut?: { duration: number };
}

/**
 * Compute the linear fade multiplier at a given local clip time.
 *
 * `localTime` is seconds elapsed inside the clip (0 = clip start, `duration` = clip end).
 * Returns a value in [0, 1] that represents ONLY the fade envelope — caller must
 * multiply with the clip's base volume to get the final gain.
 *
 * Safety: if fadeIn + fadeOut > duration, both fades are clamped proportionally so
 * they meet in the middle. The UI (AudioClipEditor) already prevents this case via
 * dynamic slider maxes, but the helper stays robust for edge cases like clip trimming.
 */
export function computeFadeMultiplier(
  localTime: number,
  duration: number,
  fadeInDuration: number,
  fadeOutDuration: number
): number {
  if (duration <= 0) return 0;
  if (localTime <= 0) return fadeInDuration > 0 ? 0 : 1;
  if (localTime >= duration) return fadeOutDuration > 0 ? 0 : 1;

  // Clamp fades so they never overlap beyond the clip length.
  let fIn = Math.max(0, fadeInDuration);
  let fOut = Math.max(0, fadeOutDuration);
  if (fIn + fOut > duration) {
    const scale = duration / (fIn + fOut);
    fIn *= scale;
    fOut *= scale;
  }

  let multiplier = 1;

  if (fIn > 0 && localTime < fIn) {
    multiplier = localTime / fIn;
  }

  if (fOut > 0) {
    const fadeOutStart = duration - fOut;
    if (localTime > fadeOutStart) {
      const outProgress = (localTime - fadeOutStart) / fOut;
      multiplier = Math.min(multiplier, 1 - outProgress);
    }
  }

  return Math.max(0, Math.min(1, multiplier));
}

/**
 * Compute the final audio gain at a given local clip time,
 * combining the base volume with the fade envelope.
 *
 * Used by both preview (Web Audio GainNode scheduling) and
 * Remotion export (<Audio volume={(f) => ...} />).
 */
export function computeClipGain(localTime: number, clip: FadeClipInput): number {
  const fadeInDuration = clip.fadeIn?.duration ?? 0;
  const fadeOutDuration = clip.fadeOut?.duration ?? 0;
  const envelope = computeFadeMultiplier(
    localTime,
    clip.duration,
    fadeInDuration,
    fadeOutDuration
  );
  return clip.volume * envelope;
}

export interface FadeEnvelopeInput {
  /** Effective wall-clock duration of the clip in seconds */
  effectiveDuration: number;
  /** Peak volume (0..1) */
  baseVolume: number;
  /** Fade in duration in seconds (applied to the clip start) */
  fadeInDuration: number;
  /** Fade out duration in seconds (applied to the clip end) */
  fadeOutDuration: number;
}

/**
 * Schedule a linear fade envelope on a Web Audio GainNode.
 *
 * Writes the full fade curve as AudioParam automation events relative to
 * `startAt` (a timestamp from `audioContext.currentTime`). Ramps are
 * sample-accurate because they run in the audio rendering thread.
 *
 * Mirrors `computeFadeMultiplier()` so that preview and Remotion export
 * produce identical gain curves.
 *
 * Safety: if fadeIn + fadeOut > effectiveDuration, both fades are clamped
 * proportionally so they meet in the middle (same rule as computeFadeMultiplier).
 */
export function scheduleFadeEnvelope(
  gainParam: AudioParam,
  startAt: number,
  input: FadeEnvelopeInput
): void {
  const { effectiveDuration } = input;
  const baseVolume = Math.max(0, Math.min(1, input.baseVolume));

  let fIn = Math.max(0, input.fadeInDuration);
  let fOut = Math.max(0, input.fadeOutDuration);
  if (fIn + fOut > effectiveDuration && effectiveDuration > 0) {
    const scale = effectiveDuration / (fIn + fOut);
    fIn *= scale;
    fOut *= scale;
  }

  const endAt = startAt + effectiveDuration;

  if (fIn > 0) {
    gainParam.setValueAtTime(0, startAt);
    gainParam.linearRampToValueAtTime(baseVolume, startAt + fIn);
  } else {
    gainParam.setValueAtTime(baseVolume, startAt);
  }

  if (fOut > 0) {
    // Hold base volume until fade-out begins, then ramp to 0 at the end.
    gainParam.setValueAtTime(baseVolume, Math.max(startAt + fIn, endAt - fOut));
    gainParam.linearRampToValueAtTime(0, endAt);
  }
}
