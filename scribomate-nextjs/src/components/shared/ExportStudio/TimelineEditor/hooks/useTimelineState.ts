/**
 * useTimelineState Hook
 *
 * Central state management for the Timeline Editor.
 * Manages current time, zoom level, scroll position, and playback state.
 */

import { useState, useCallback, useMemo } from 'react';
import { TIMELINE_CONSTANTS } from '../utils/constants';
import { clampTime, calculateTimelineWidth } from '../utils/timeUtils';

interface UseTimelineStateProps {
  /** Total duration of the timeline in seconds */
  duration: number;
  /** Initial playhead position (default: 0) */
  initialTime?: number;
}

interface UseTimelineStateReturn {
  // State
  currentTime: number;
  duration: number;
  zoom: number;
  pixelsPerSecond: number;
  scrollLeft: number;
  isPlaying: boolean;
  timelineWidth: number;

  // Actions
  seekTo: (time: number) => void;
  setCurrentTime: (time: number) => void;
  setScrollLeft: (scrollLeft: number) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  setZoomLevel: (zoom: number) => void;
}

/**
 * Hook for managing timeline state including time, zoom, and scroll.
 *
 * @param props - Configuration options
 * @returns Timeline state and action functions
 *
 * @example
 * const {
 *   currentTime,
 *   zoom,
 *   pixelsPerSecond,
 *   seekTo,
 *   zoomIn,
 *   zoomOut,
 * } = useTimelineState({ duration: 60 });
 */
export function useTimelineState({
  duration,
  initialTime = 0,
}: UseTimelineStateProps): UseTimelineStateReturn {
  const [currentTime, setCurrentTimeState] = useState<number>(initialTime);
  const [zoom, setZoom] = useState<number>(TIMELINE_CONSTANTS.DEFAULT_ZOOM);
  const [scrollLeft, setScrollLeft] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Calculate pixels per second based on zoom level
  const pixelsPerSecond = useMemo(
    () => TIMELINE_CONSTANTS.BASE_PIXELS_PER_SECOND * zoom,
    [zoom]
  );

  // Calculate total timeline width
  const timelineWidth = useMemo(
    () => calculateTimelineWidth(duration, pixelsPerSecond),
    [duration, pixelsPerSecond]
  );

  // Seek to a specific time (clamped to valid range)
  const seekTo = useCallback(
    (time: number) => {
      const clampedTime = clampTime(time, 0, duration);
      setCurrentTimeState(clampedTime);
    },
    [duration]
  );

  // Direct time setter (for sync with Remotion player)
  const setCurrentTime = useCallback(
    (time: number) => {
      const clampedTime = clampTime(time, 0, duration);
      setCurrentTimeState(clampedTime);
    },
    [duration]
  );

  // Zoom in (increase zoom level)
  const zoomIn = useCallback(() => {
    setZoom((prev) =>
      Math.min(prev * TIMELINE_CONSTANTS.ZOOM_STEP_FACTOR, TIMELINE_CONSTANTS.MAX_ZOOM)
    );
  }, []);

  // Zoom out (decrease zoom level)
  const zoomOut = useCallback(() => {
    setZoom((prev) =>
      Math.max(prev / TIMELINE_CONSTANTS.ZOOM_STEP_FACTOR, TIMELINE_CONSTANTS.MIN_ZOOM)
    );
  }, []);

  // Set specific zoom level
  const setZoomLevel = useCallback((newZoom: number) => {
    const clampedZoom = Math.max(
      TIMELINE_CONSTANTS.MIN_ZOOM,
      Math.min(newZoom, TIMELINE_CONSTANTS.MAX_ZOOM)
    );
    setZoom(clampedZoom);
  }, []);

  return {
    // State
    currentTime,
    duration,
    zoom,
    pixelsPerSecond,
    scrollLeft,
    isPlaying,
    timelineWidth,

    // Actions
    seekTo,
    setCurrentTime,
    setScrollLeft,
    setIsPlaying,
    zoomIn,
    zoomOut,
    setZoomLevel,
  };
}
