/**
 * Timeline Editor Constants
 *
 * Central configuration values for the Timeline Editor.
 * These values define the visual appearance and behavior limits.
 */

/** Debug flag - set to true to show colored borders for layout debugging */
export const DEBUG_TIMELINE_LAYOUT = false;

export const TIMELINE_CONSTANTS = {
  // ========================================
  // Zoom Configuration
  // ========================================
  /** Minimum zoom level (shows more time, less detail) */
  MIN_ZOOM: 0.1,
  /** Maximum zoom level (frame-level precision at 30fps) */
  MAX_ZOOM: 10,
  /** Default zoom level */
  DEFAULT_ZOOM: 1,
  /** Base pixels per second at zoom = 1 */
  BASE_PIXELS_PER_SECOND: 50,

  // ========================================
  // Track Dimensions
  // ========================================
  /** Default height for each track in pixels */
  DEFAULT_TRACK_HEIGHT: 80,
  /** Minimum height for each track in pixels */
  MIN_TRACK_HEIGHT: 50,
  /** Maximum height for each track in pixels */
  MAX_TRACK_HEIGHT: 200,
  /** Width of the track label column in pixels */
  TRACK_LABEL_WIDTH: 120,
  /** Height of the resize handle in pixels */
  RESIZE_HANDLE_HEIGHT: 6,

  // ========================================
  // Ruler Configuration
  // ========================================
  /** Height of the time ruler in pixels */
  RULER_HEIGHT: 30,
  /** Interval for major tick marks (seconds) */
  MAJOR_TICK_INTERVAL: 5,
  /** Interval for minor tick marks (seconds) */
  MINOR_TICK_INTERVAL: 1,

  // ========================================
  // Playhead Configuration
  // ========================================
  /** Width of the playhead line in pixels */
  PLAYHEAD_WIDTH: 2,
  /** Size of the playhead handle at the top in pixels */
  PLAYHEAD_HANDLE_SIZE: 12,

  // ========================================
  // Scrolling Configuration
  // ========================================
  /** Padding from edge before auto-scroll triggers (pixels) */
  SCROLL_PADDING: 50,
  /** Height reserved for horizontal scrollbar (pixels) */
  SCROLLBAR_HEIGHT: 17,

  // ========================================
  // Animation Configuration
  // ========================================
  /** Zoom factor when clicking zoom in/out buttons */
  ZOOM_STEP_FACTOR: 1.5,
} as const;

/**
 * Default track configuration for the timeline.
 * Story 1 only sets up empty tracks - content comes in Story 2 & 3.
 * Story 7: Added SFX track for sound effects.
 */
export const DEFAULT_TRACKS = [
  { id: 'tts', type: 'tts' as const, label: 'Audio' },
  { id: 'images', type: 'images' as const, label: 'Images' },
  { id: 'overlay', type: 'overlay' as const, label: 'Overlays' },
  { id: 'sfx', type: 'sfx' as const, label: 'SFX' },
  { id: 'music', type: 'music' as const, label: 'Music' },
] as const;
