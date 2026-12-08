/**
 * useTimelineZoom Hook
 *
 * Adds zoom-to-point behavior on top of useTimelineState:
 * - Mouse wheel zoom: centers on cursor position
 * - Button zoom (+/-): centers on playhead position
 * - Only active when mouse is over the timeline scroll container
 *
 * Uses a deferred-scroll pattern: stores the desired scrollLeft in a ref,
 * then applies it in a useEffect after React has re-rendered the new
 * content width (caused by the zoom change).
 */

import { useRef, useEffect, useCallback } from 'react';
import { TIMELINE_CONSTANTS } from '../utils/constants';

/** Smoother factor for wheel zoom (vs 1.5 for buttons) */
const WHEEL_ZOOM_FACTOR = 1.2;

/** Minimal Player API needed for live current-frame reads. */
interface PlayerLike {
  getCurrentFrame: () => number;
}

interface UseTimelineZoomProps {
  /** Ref to the scrollable timeline container */
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  /** Current zoom level from useTimelineState */
  zoom: number;
  /** Current playhead time in seconds */
  currentTime: number;
  /** setZoomLevel from useTimelineState */
  setZoomLevel: (zoom: number) => void;
  /**
   * Optional: ref to the Remotion Player. When provided together with `fps`,
   * `zoomToPlayhead` reads the live frame directly from the Player instead of
   * `currentTime`. This matters when the Timeline no longer mirrors playback
   * into React state on every frame (i.e. the Playhead self-syncs via RAF) —
   * without this, zooming during playback would re-center on the last
   * Pause/Seek position instead of the live playhead.
   */
  playerRef?: React.RefObject<PlayerLike | null>;
  /** Optional: composition fps (required alongside `playerRef`) */
  fps?: number;
}

interface UseTimelineZoomReturn {
  /** Zoom in centered on playhead (for +button) */
  zoomIn: () => void;
  /** Zoom out centered on playhead (for -button) */
  zoomOut: () => void;
  /** For ZoomControls onZoomChange — centers on playhead */
  handleZoomChange: (newZoom: number) => void;
}

export function useTimelineZoom({
  scrollContainerRef,
  zoom,
  currentTime,
  setZoomLevel,
  playerRef,
  fps,
}: UseTimelineZoomProps): UseTimelineZoomReturn {
  // Refs for stable closure access (avoid recreating callbacks on every state change)
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  // Refs for live-Player fallback (kept in sync via render to avoid stale closures)
  const playerRefRef = useRef(playerRef);
  playerRefRef.current = playerRef;
  const fpsRef = useRef(fps);
  fpsRef.current = fps;

  /**
   * Read the current playhead time. Prefers a live read from the Player
   * (so zoom-to-playhead stays accurate during playback when state isn't
   * updated per frame); falls back to the React `currentTime` prop.
   */
  const readCurrentTime = useCallback((): number => {
    const player = playerRefRef.current?.current;
    const f = fpsRef.current;
    if (player && f) {
      try {
        return player.getCurrentFrame() / f;
      } catch {
        // Player not ready — fall through to state-based value
      }
    }
    return currentTimeRef.current;
  }, []);

  // Pending scroll position to apply after re-render
  const pendingScrollRef = useRef<number | null>(null);

  // Apply pending scroll after re-render (content width has updated)
  useEffect(() => {
    if (pendingScrollRef.current !== null && scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = Math.max(0, pendingScrollRef.current);
      pendingScrollRef.current = null;
    }
  });

  // Core: zoom and adjust scroll so anchorTimeSec stays at anchorViewportX
  const zoomToPoint = useCallback(
    (newZoom: number, anchorTimeSec: number, anchorViewportX: number) => {
      const clamped = Math.max(
        TIMELINE_CONSTANTS.MIN_ZOOM,
        Math.min(newZoom, TIMELINE_CONSTANTS.MAX_ZOOM),
      );
      if (clamped === zoomRef.current) return;

      const newPPS = TIMELINE_CONSTANTS.BASE_PIXELS_PER_SECOND * clamped;
      pendingScrollRef.current = anchorTimeSec * newPPS - anchorViewportX;
      setZoomLevel(clamped);
    },
    [setZoomLevel],
  );

  // Zoom centered on the playhead position
  const zoomToPlayhead = useCallback(
    (newZoom: number) => {
      const container = scrollContainerRef.current;
      if (!container) {
        setZoomLevel(newZoom);
        return;
      }

      const ct = readCurrentTime();
      const oldPPS = TIMELINE_CONSTANTS.BASE_PIXELS_PER_SECOND * zoomRef.current;
      const playheadPx = ct * oldPPS;
      const { scrollLeft, clientWidth } = container;

      // Playhead position relative to viewport
      let playheadViewportX = playheadPx - scrollLeft;

      // If playhead is outside viewport, center it
      if (playheadViewportX < 0 || playheadViewportX > clientWidth) {
        playheadViewportX = clientWidth / 2;
      }

      zoomToPoint(newZoom, ct, playheadViewportX);
    },
    [scrollContainerRef, zoomToPoint, setZoomLevel],
  );

  // Button: zoom in (centered on playhead)
  const zoomIn = useCallback(() => {
    const newZoom = Math.min(
      zoomRef.current * TIMELINE_CONSTANTS.ZOOM_STEP_FACTOR,
      TIMELINE_CONSTANTS.MAX_ZOOM,
    );
    zoomToPlayhead(newZoom);
  }, [zoomToPlayhead]);

  // Button: zoom out (centered on playhead)
  const zoomOut = useCallback(() => {
    const newZoom = Math.max(
      zoomRef.current / TIMELINE_CONSTANTS.ZOOM_STEP_FACTOR,
      TIMELINE_CONSTANTS.MIN_ZOOM,
    );
    zoomToPlayhead(newZoom);
  }, [zoomToPlayhead]);

  // For ZoomControls onZoomChange prop (slider, fit-to-view passthrough, etc.)
  const handleZoomChange = useCallback(
    (newZoom: number) => {
      zoomToPlayhead(newZoom);
    },
    [zoomToPlayhead],
  );

  // Mouse wheel zoom (centered on cursor)
  // Uses addEventListener with { passive: false } so we can preventDefault
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      // Don't intercept when modifier keys are held (Shift=horiz scroll, Ctrl/Meta=browser zoom)
      if (e.shiftKey || e.ctrlKey || e.metaKey) return;

      e.preventDefault();

      const curZoom = zoomRef.current;
      const direction = e.deltaY < 0 ? 1 : -1; // scroll up = zoom in
      const newZoom =
        direction > 0
          ? Math.min(curZoom * WHEEL_ZOOM_FACTOR, TIMELINE_CONSTANTS.MAX_ZOOM)
          : Math.max(curZoom / WHEEL_ZOOM_FACTOR, TIMELINE_CONSTANTS.MIN_ZOOM);

      if (newZoom === curZoom) return;

      // Cursor position relative to container viewport
      const rect = container.getBoundingClientRect();
      const cursorViewportX = e.clientX - rect.left;

      // Time at cursor position (cursor-anchored zoom doesn't depend on playhead time)
      const oldPPS = TIMELINE_CONSTANTS.BASE_PIXELS_PER_SECOND * curZoom;
      const cursorTime = (container.scrollLeft + cursorViewportX) / oldPPS;

      // Zoom keeping cursor position stable
      const newPPS = TIMELINE_CONSTANTS.BASE_PIXELS_PER_SECOND * newZoom;
      pendingScrollRef.current = cursorTime * newPPS - cursorViewportX;
      setZoomLevel(newZoom);
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [scrollContainerRef, setZoomLevel]);

  return { zoomIn, zoomOut, handleZoomChange };
}
