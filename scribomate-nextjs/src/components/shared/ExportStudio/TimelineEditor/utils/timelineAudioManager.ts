/**
 * Timeline Audio Manager
 *
 * Module-level singleton that ensures only one audio source plays at a time
 * across all timeline tracks (TTS, SFX, Music).
 *
 * Each track calls playExclusive() before starting playback, which stops
 * any currently playing audio from other tracks.
 */

type StopFn = () => void;

let currentStop: StopFn | null = null;

/** Stop any currently playing audio and register the new stop function. */
export function playExclusive(stop: StopFn): void {
  if (currentStop) currentStop();
  currentStop = stop;
}

/** Stop all timeline audio playback. */
export function stopAll(): void {
  if (currentStop) {
    currentStop();
    currentStop = null;
  }
}
