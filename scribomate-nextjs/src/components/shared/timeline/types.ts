/**
 * Shared Timeline Types
 *
 * Generic type definitions reusable across timeline components
 * (TimelineEditor, AudioTimeline, etc.)
 *
 * Extracted from TimelineEditor.types.ts to avoid circular dependencies
 * and allow independent timeline implementations to share core types.
 */

// ============================================================================
// Timeline State
// ============================================================================

export interface TimelineState {
  /** Current playhead position in seconds */
  currentTime: number;
  /** Total duration of the timeline in seconds */
  duration: number;
  /** Zoom level (1 = 100%, 2 = 200%, etc.) */
  zoom: number;
  /** Calculated pixels per second based on zoom */
  pixelsPerSecond: number;
  /** Horizontal scroll offset in pixels */
  scrollLeft: number;
  /** Whether playback is active */
  isPlaying: boolean;
}

// ============================================================================
// Tracks
// ============================================================================

export type TrackType = 'tts' | 'images' | 'sfx' | 'music' | 'overlay' | 'voice-audio';

export interface TimelineTrack {
  id: string;
  type: TrackType;
  label: string;
  height: number;
}

// ============================================================================
// TimeRuler
// ============================================================================

export interface TimeRulerProps {
  /** Total duration in seconds */
  duration: number;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Click handler for seeking */
  onTimeClick: (time: number) => void;
}

export interface RulerTick {
  time: number;
  x: number;
  isMajor: boolean;
}

// ============================================================================
// Playhead
// ============================================================================

export interface PlayheadProps {
  /** Current time position in seconds */
  currentTime: number;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Total height of the playhead line */
  height: number;
  /** Called when drag starts */
  onDragStart: () => void;
  /** Called during drag with new time */
  onDrag: (newTime: number) => void;
  /** Called when drag ends */
  onDragEnd: () => void;
}

// ============================================================================
// Zoom Controls
// ============================================================================

export interface ZoomControlsProps {
  /** Current zoom level */
  zoom: number;
  /** Minimum zoom level */
  minZoom: number;
  /** Maximum zoom level */
  maxZoom: number;
  /** Callback when zoom changes */
  onZoomChange: (zoom: number) => void;
  /** Compact mode: buttons + percentage only, no slider */
  compact?: boolean;
  /** Callback to fit the entire timeline into the visible viewport */
  onFitToView?: () => void;
}

// ============================================================================
// Track Components
// ============================================================================

export interface TrackProps {
  /** Track type identifier */
  type: TrackType;
  /** Height of the track in pixels */
  height: number;
  /** Width of the track content area in pixels */
  width: number;
}

export interface TrackLabelProps {
  /** Display label for the track */
  label: string;
  /** Height of the label area in pixels */
  height: number;
  /** Optional action element (e.g., reset button) */
  action?: React.ReactNode;
}

// ============================================================================
// Audio: Waveform & Segments
// ============================================================================

/**
 * Waveform data extracted from audio for visualization.
 */
export interface WaveformData {
  /** Normalized peak values (-1 to 1) */
  peaks: Float32Array;
  /** Audio duration in seconds */
  duration: number;
  /** Original sample rate */
  sampleRate: number;
}

/**
 * An audio segment on the TTS track.
 * Represents a portion of the original audio that can be repositioned.
 */
export interface AudioSegment {
  /** Unique segment ID */
  id: string;
  /** Reference to the section this audio belongs to */
  sectionId: string;

  // Position in original audio
  /** Start time in the original audio file (seconds) */
  sourceStart: number;
  /** End time in the original audio file (seconds) */
  sourceEnd: number;
  /** Duration of this segment in the source (seconds) */
  sourceDuration: number;

  // Position on timeline (can differ from source due to gaps/speed)
  /** Start time on the timeline (seconds) */
  timelineStart: number;
  /** End time on the timeline after speed adjustment (seconds) */
  timelineEnd: number;

  /** Playback speed multiplier (0.5 - 2.0, default 1.0) */
  playbackRate: number;

  /** Volume level (0.0 - 1.0, default: 1.0) */
  volume?: number;
  /** Optional fade in effect */
  fadeIn?: FadeConfig;
  /** Optional fade out effect */
  fadeOut?: FadeConfig;

  /** Optional label for this segment */
  label?: string;
}

/**
 * Fade configuration for clip transitions.
 */
export interface FadeConfig {
  /** Duration in seconds */
  duration: number;
  /** Fade type (currently only opacity supported) */
  type: 'opacity';
}

/**
 * Complete audio edit instructions for export.
 * Contains all information needed to reconstruct edited audio.
 */
export interface AudioEditData {
  /** URL of the original audio file */
  audioUrl: string;
  /** Original audio duration in seconds */
  audioDuration: number;
  /** Edit instructions as segment list */
  segments: AudioSegment[];
  /** Total timeline duration after all edits (seconds) */
  totalDuration: number;
}

/**
 * Audio source for a single section.
 * Used in multi-section TTS track to load and concatenate multiple audios.
 */
export interface AudioSource {
  /** Section ID */
  sectionId: string;
  /** Section label for display (e.g., "S1", "S2", "S3") */
  sectionLabel: string;
  /** Audio URL to load */
  audioUrl: string;
  /** Audio duration in seconds */
  audioDuration: number;
}

// ============================================================================
// Audio Component Props
// ============================================================================

export interface AudioWaveformProps {
  /** Waveform data to render */
  waveformData: WaveformData | null;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Pixels per second for scaling */
  pixelsPerSecond: number;
  /** Waveform color (CSS color or design token variable) */
  color?: string;
  /** Background color */
  backgroundColor?: string;
}

export interface AudioSegmentProps {
  /** The segment data */
  segment: AudioSegment;
  /** Section label for display (e.g., "S1", "S2", "S3") - Multi-Section Support */
  sectionLabel?: string;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Whether this segment is selected (for editor panel) */
  isSelected?: boolean;
  /** Callback when segment is clicked/selected */
  onSelect?: () => void;
  /** Callback when segment is moved */
  onMove: (newTimelineStart: number) => void;
  /** Callback when playback speed changes */
  onSpeedChange: (playbackRate: number) => void;
  /** Callback to play this segment */
  onPlay?: () => void;
  /** Callback to reset speed to 1.0x */
  onResetSpeed?: () => void;
  /** Callback to remove this segment */
  onRemove?: () => void;
  /** Callback when segment edge is trimmed (resize source boundaries) */
  onTrim?: (edge: 'start' | 'end', deltaSeconds: number) => void;
  /** Callback to download this segment as MP3 */
  onDownload?: () => void;
}

export interface SegmentSpeedControlProps {
  /** Current playback speed */
  currentSpeed: number;
  /** Callback when speed changes */
  onSpeedChange: (speed: number) => void;
}

export interface GapIndicatorProps {
  /** Start time of the gap */
  startTime: number;
  /** End time of the gap */
  endTime: number;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Callback to remove the gap (snap segments together) */
  onRemoveGap: () => void;
}
