/**
 * Timeline Time Utilities
 *
 * Helper functions for time formatting, conversion, and calculations.
 */

import type { RulerTick } from '../TimelineEditor.types';

/**
 * Formats time in seconds to MM:SS or MM:SS.ms format.
 *
 * @param seconds - Time in seconds
 * @param showMs - Whether to show milliseconds (default: false)
 * @returns Formatted time string
 *
 * @example
 * formatTime(0) // "0:00"
 * formatTime(65) // "1:05"
 * formatTime(125.5) // "2:05"
 * formatTime(1.5, true) // "0:01.50"
 */
export function formatTime(seconds: number, showMs = false): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100);

  const base = `${mins}:${secs.toString().padStart(2, '0')}`;
  return showMs ? `${base}.${ms.toString().padStart(2, '0')}` : base;
}

/**
 * Converts time in seconds to pixel position.
 *
 * @param time - Time in seconds
 * @param pixelsPerSecond - Pixels per second ratio
 * @returns Position in pixels
 *
 * @example
 * timeToPixels(2, 50) // 100
 * timeToPixels(0.5, 100) // 50
 */
export function timeToPixels(time: number, pixelsPerSecond: number): number {
  return time * pixelsPerSecond;
}

/**
 * Converts pixel position to time in seconds.
 *
 * @param pixels - Position in pixels
 * @param pixelsPerSecond - Pixels per second ratio
 * @returns Time in seconds
 *
 * @example
 * pixelsToTime(100, 50) // 2
 * pixelsToTime(50, 100) // 0.5
 */
export function pixelsToTime(pixels: number, pixelsPerSecond: number): number {
  return pixels / pixelsPerSecond;
}

/**
 * Returns adaptive tick intervals based on the current pixels-per-second ratio.
 * Ensures minor ticks are always ~40-60px apart for readability at any zoom level.
 */
export function getAdaptiveIntervals(pixelsPerSecond: number): {
  majorInterval: number;
  minorInterval: number;
} {
  if (pixelsPerSecond >= 100) return { majorInterval: 1, minorInterval: 0.5 };
  if (pixelsPerSecond >= 50) return { majorInterval: 5, minorInterval: 1 };
  if (pixelsPerSecond >= 25) return { majorInterval: 10, minorInterval: 2 };
  if (pixelsPerSecond >= 10) return { majorInterval: 30, minorInterval: 5 };
  return { majorInterval: 60, minorInterval: 10 };
}

/**
 * Generates tick marks for the time ruler.
 *
 * @param duration - Total duration in seconds
 * @param pixelsPerSecond - Pixels per second ratio
 * @param majorInterval - Interval for major ticks (seconds)
 * @param minorInterval - Interval for minor ticks (seconds)
 * @returns Array of tick mark definitions
 *
 * @example
 * const ticks = generateRulerTicks(10, 50, 5, 1);
 * // Returns 11 ticks: 0, 1, 2, 3, 4, 5 (major), 6, 7, 8, 9, 10 (major)
 */
export function generateRulerTicks(
  duration: number,
  pixelsPerSecond: number,
  majorInterval: number,
  minorInterval: number
): RulerTick[] {
  const ticks: RulerTick[] = [];

  // Ensure we don't create too many ticks for very long durations
  const effectiveMinorInterval = Math.max(
    minorInterval,
    Math.ceil(duration / 1000) * minorInterval
  );

  for (let time = 0; time <= duration; time += effectiveMinorInterval) {
    ticks.push({
      time,
      x: timeToPixels(time, pixelsPerSecond),
      isMajor: time % majorInterval === 0,
    });
  }

  return ticks;
}

/**
 * Snaps time to the nearest frame boundary.
 *
 * @param time - Time in seconds
 * @param fps - Frames per second
 * @returns Time snapped to nearest frame
 *
 * @example
 * snapToFrame(1.016, 30) // ~1.0 (frame 30)
 * snapToFrame(1.034, 30) // ~1.033 (frame 31)
 */
export function snapToFrame(time: number, fps: number): number {
  return Math.round(time * fps) / fps;
}

/**
 * Clamps a time value to valid range.
 *
 * @param time - Time in seconds
 * @param min - Minimum time (default: 0)
 * @param max - Maximum time (duration)
 * @returns Clamped time value
 */
export function clampTime(time: number, min: number, max: number): number {
  return Math.max(min, Math.min(time, max));
}

/**
 * Calculates the timeline width based on duration and zoom.
 *
 * @param duration - Total duration in seconds
 * @param pixelsPerSecond - Pixels per second ratio
 * @returns Width in pixels
 */
export function calculateTimelineWidth(
  duration: number,
  pixelsPerSecond: number
): number {
  return duration * pixelsPerSecond;
}
