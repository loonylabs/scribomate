/**
 * Timeline Editor Types
 *
 * Core type definitions for the Timeline Video Editor.
 * Story 1: Foundation types for timeline state, tracks, and basic components.
 * Story 2: TimelineClip, ClipAnimation, ImageTrack types for image clips.
 */

// Re-export transition types from registry for convenience
export type { TransitionType, TransitionConfig, ImageTransitionType, ImageTransitionConfig } from './config/transitionRegistry';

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

export type TrackType = 'tts' | 'images' | 'sfx' | 'music' | 'overlay';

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
  /**
   * Current time position in seconds.
   * Used as initial position and for tooltip during drag/hover.
   * NOT updated on every frame during playback — Playhead reads `frameupdate`
   * directly from the player and animates via DOM.
   */
  currentTime: number;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Total height of the playhead line */
  height: number;
  /**
   * Reference to the Remotion Player. Used to poll `getCurrentFrame()` via
   * requestAnimationFrame for direct DOM-based animation (bypasses React re-renders during playback).
   */
  playerRef: React.RefObject<PlayerRef | null>;
  /** Frames per second of the composition (for frame → time conversion) */
  fps: number;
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
// Timeline Editor Main Props
// ============================================================================

/**
 * Handle exposed by TimelineEditor via forwardRef/useImperativeHandle.
 * Allows parent components to update clips externally.
 */
export interface TimelineEditorHandle {
  /** Update animation for a specific image clip */
  setClipAnimation: (clipId: string, animation: ClipAnimation) => void;
  /** Update settings for a specific video clip */
  setVideoSettings: (clipId: string, settings: VideoClipSettings) => void;
  /** Update audio settings for an SFX or Music clip */
  setAudioSettings: (clipId: string, settings: AudioSettings) => void;
  /** Update overlay settings for an overlay clip */
  setOverlaySettings: (clipId: string, settings: OverlaySettings) => void;
  /** Update animation for an overlay clip */
  setOverlayAnimation: (clipId: string, animation: ClipAnimation) => void;
  /** Update text overlay settings for a text overlay clip */
  setTextOverlaySettings: (clipId: string, settings: TextOverlaySettings) => void;
  /** Add a new clip to the timeline */
  addClip: (clip: TimelineClip) => void;
  /** Replace all clips (used for reset/redistribute) */
  setClips: (clips: TimelineClip[]) => void;
  /** Set link state for an image clip (pass target clip ID to link, null to unlink) */
  setClipLink: (clipId: string, linkedToClipId: string | null) => void;
  /** Snap a clip to its left or right neighbour (one-time, no auto-follow) */
  moveClipToNeighbour: (clipId: string, direction: 'left' | 'right') => void;
  /** Link all image clips to their right neighbour */
  linkAllClips: () => void;
  /** Toggle auto-link lock */
  setAutoLinkEnabled: (enabled: boolean) => void;
}

export interface TimelineEditorProps {
  /** Total duration of the video in seconds */
  duration: number;
  /** Reference to the Remotion Player for sync */
  playerRef: React.RefObject<PlayerRef>;
  /** Frames per second (default: 30) */
  fps?: number;
  /** Initial clips for the Image Track (Story 2) */
  initialClips?: TimelineClip[];
  /** Callback when clips change (for persistence in Story 5) */
  onClipsChange?: (clips: TimelineClip[]) => void;
  /** Callback when a clip is selected */
  onClipSelect?: (clip: TimelineClip | null) => void;
  /** Externally controlled selected clip ID (optional, for lifting state up) */
  externalSelectedClipId?: string | null;
  /** Callback when clip animation is updated (for external animation editor) */
  onClipAnimationUpdate?: (clipId: string, animation: ClipAnimation) => void;
  /** Callback when a TTS segment is selected (for external editor panel) */
  onTtsSegmentSelect?: (segment: AudioSegment | null) => void;
  /** Pending TTS segment settings update from external editor panel */
  pendingTtsSegmentUpdate?: { segmentId: string; updates: Partial<AudioSettings>; timestamp: number } | null;

  // Story 3: TTS Track props (Multi-Section Support)
  /** Audio sources from all sections (Story 3 - Multi-Section) */
  audioSources?: AudioSource[];
  /** Initial audio segments grouped by section (Story 3 - Multi-Section) */
  initialAudioSegmentsBySection?: Map<string, AudioSegment[]>;
  /** Callback when audio segments change for a specific section (Story 3 - Multi-Section) */
  onAudioSegmentsChange?: (sectionId: string, segments: AudioSegment[]) => void;
  /** Callback when audio edit data is ready for export for a specific section (Story 3 - Multi-Section) */
  onAudioEditDataChange?: (sectionId: string, data: AudioEditData) => void;

  // Story 4: Animation System props
  /** Initial transitions between clips (Story 4) */
  initialTransitions?: ClipTransition[];
  /** Callback when transitions change (Story 4) */
  onTransitionsChange?: (transitions: ClipTransition[]) => void;
  /** Whether to show the Animation Editor panel (Story 4, default: true) */
  showAnimationEditor?: boolean;

  /** Whether auto-link lock is enabled (keeps all image clips linked after mutations) */
  autoLinkEnabled?: boolean;
  /** Callback when auto-link lock changes */
  onAutoLinkChange?: (enabled: boolean) => void;
  /** Callback when user clicks the image track reset button (redistribute images) */
  onResetImageClips?: () => void;
  /** Callback to replace the image of an image clip (opens gallery picker) */
  onClipReplaceImage?: (clipId: string) => void;
  /** Callback to toggle imageMode ('live'/'static') of an image clip */
  onClipToggleImageMode?: (clipId: string) => void;

  // Story 5: Layout enhancements
  /**
   * Auto-fill available vertical space by expanding track heights.
   * When true, tracks will expand to fill the container, with extra space
   * primarily allocated to the image track.
   * Default: false
   */
  autoFillHeight?: boolean;

  /** Callback when a track context menu action is triggered (e.g. "Add Image" at a position) */
  onTrackContextAction?: (action: string, insertTime: number) => void;
  /** Callback to seek playhead to a specific time */
  onSeekTo?: (time: number) => void;
}

// ============================================================================
// Remotion Player Types
// ============================================================================

/**
 * Minimal PlayerRef type for Remotion Player integration.
 * Full type comes from @remotion/player.
 *
 * NOTE: Remotion's `addEventListener` returns `void`, NOT a teardown function.
 * Always pair it with `removeEventListener` (passing the SAME callback ref) for cleanup.
 */
export interface PlayerRef {
  seekTo: (frame: number) => void;
  pause: () => void;
  play: () => void;
  getCurrentFrame: () => number;
  addEventListener: (
    event: string,
    callback: (e: { detail: { frame: number } }) => void
  ) => void;
  removeEventListener: (
    event: string,
    callback: (e: { detail: { frame: number } }) => void
  ) => void;
}

// ============================================================================
// Story 2: Timeline Clips & Animation
// ============================================================================

/**
 * Clip type discriminator for polymorphic clip handling.
 */
export type ClipType = 'image' | 'video' | 'sfx' | 'music' | 'overlay' | 'text-overlay';

/**
 * 2D position for animation start/end points.
 * Values range from -1 (left/top) to +1 (right/bottom).
 */
export interface Position2D {
  x: number;
  y: number;
}

/**
 * Easing function type for animations.
 */
export type EasingType = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

/**
 * Animation preset identifiers.
 */
export type AnimationPreset =
  | 'ken-burns'
  | 'static'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down'
  | 'zoom-in-pan-right'
  | 'zoom-out-pan-left'
  | 'custom';

/**
 * Emphasis animation types that overlay on top of camera motion.
 * These are periodic/one-shot effects that add life to still images.
 */
export type EmphasisType = 'shake' | 'pulse' | 'bounce-in' | 'drift' | 'wobble';

/**
 * Emphasis animation configuration.
 * Applied additively on top of the camera motion preset.
 */
export interface EmphasisConfig {
  /** Type of emphasis effect */
  type: EmphasisType;
  /** Effect intensity (0.0 = subtle, 1.0 = strong) */
  intensity: number;
  /** Speed multiplier (0.5 = half speed, 2.0 = double speed) */
  speed: number;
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
 * Animation settings for an image clip.
 * Defines how the camera moves over the image during playback (Ken-Burns style).
 */
export interface ClipAnimation {
  /** Start position (frame 0) */
  startPosition: Position2D;
  /** Start zoom scale (0.8 - 1.5) */
  startScale: number;
  /** End position (last frame) */
  endPosition: Position2D;
  /** End zoom scale (0.8 - 1.5) */
  endScale: number;
  /** Preset used, or 'custom' if manually edited */
  preset: AnimationPreset;
  /** Easing function for the animation */
  easing: EasingType;
  /** Optional entry transition (replaces legacy fadeIn for image clips) */
  entryTransition?: import('./config/transitionRegistry').ImageTransitionConfig;
  /** Optional exit transition (replaces legacy fadeOut for image clips) */
  exitTransition?: import('./config/transitionRegistry').ImageTransitionConfig;
  /** Optional emphasis effect overlaid on camera motion */
  emphasis?: EmphasisConfig;
  /** When true, start position/scale stay locked to previous clip's end values */
  matchPreviousLocked?: boolean;
}

/**
 * Video-specific settings for a video clip.
 * Defines trimming and playback options.
 */
export interface VideoClipSettings {
  /** Original video duration in seconds (from source) */
  originalDuration: number;
  /** Trim start point within original video (seconds, default: 0) */
  trimStart: number;
  /** Trim end point within original video (seconds, default: originalDuration) */
  trimEnd: number;
  /** Volume level (0.0 - 1.0, default: 1.0) */
  volume: number;
  /** Whether to mute the video audio (default: false) */
  muted: boolean;
  /** Playback speed (0.5 - 2.0, default: 1.0) */
  playbackRate: number;
  /** Optional entry transition (same system as image clips) */
  entryTransition?: import('./config/transitionRegistry').ImageTransitionConfig;
  /** Optional exit transition (same system as image clips) */
  exitTransition?: import('./config/transitionRegistry').ImageTransitionConfig;
}

// ============================================================================
// Base Clip Interface (shared properties)
// ============================================================================

/**
 * Base properties shared by all clip types.
 */
interface BaseTimelineClip {
  /** Unique clip ID */
  id: string;
  /** Reference to the SectionMoment */
  momentId: string;
  /** Reference to the section containing this moment */
  sectionId: string;
  /** Start time on the timeline in seconds */
  startTime: number;
  /** End time on the timeline in seconds */
  endTime: number;
  /** Duration in seconds (computed: endTime - startTime) */
  duration: number;
  /** Smaller thumbnail URL for performance (optional) */
  thumbnailUrl?: string;
  /** Display title (moment title) */
  title: string;
}

// ============================================================================
// Discriminated Union: TimelineClip
// ============================================================================

/**
 * An image clip on the timeline representing a moment/image.
 */
export interface ImageTimelineClip extends BaseTimelineClip {
  /** Clip type discriminator */
  type: 'image';
  /** Full image URL */
  imageUrl: string;
  /** Animation settings for this clip (optional, defaults applied if missing) */
  animation?: ClipAnimation;
  /** ID of the right neighbour clip this clip is linked to (auto-follows when neighbour moves) */
  linkedToClipId?: string;
  /**
   * 'live' = clip always shows the moment's currently active image (default for new clips).
   * 'static' = clip shows its own stored imageUrl, independent of what the moment's active image is.
   * Set to 'static' automatically after split or explicit Replace Image.
   */
  imageMode?: 'live' | 'static';
  /** @deprecated Use imageMode instead. Kept for backward compat with old persisted data. */
  imageReplaced?: boolean;
}

/**
 * A video clip on the timeline representing an AI-generated video.
 */
export interface VideoTimelineClip extends BaseTimelineClip {
  /** Clip type discriminator */
  type: 'video';
  /** Full video URL (signed URL or blob URL for current session display) */
  videoUrl: string;
  /** GDrive file ID for user-uploaded videos — used to re-resolve blob URL after reload */
  gdriveFileId?: string;
  /** Video-specific settings (trim, volume, etc.) */
  videoSettings?: VideoClipSettings;
}

/**
 * A sound effect clip on the timeline.
 * Represents a short audio clip (impact, transition, ambient).
 */
export interface SFXTimelineClip extends Omit<BaseTimelineClip, 'momentId' | 'sectionId' | 'thumbnailUrl'> {
  /** Clip type discriminator */
  type: 'sfx';
  /** Full SFX audio URL (public URL from sound-effects bucket, or session blob: URL for user uploads) */
  sfxUrl: string;
  /** GDrive file ID for user-uploaded audio — used for waveform analysis and to re-resolve blob URL after reload */
  gdriveFileId?: string;
  /** SFX category (extracted from folder path) */
  category: string;
  /** Volume level (0.0 - 1.0, default: 1.0) */
  volume: number;
  /** Playback speed (0.5 - 2.0, default: 1.0) */
  playbackRate: number;
  /** Offset into source audio in seconds (for start-trimming, default: 0) */
  sourceOffset?: number;
  /** Optional fade in effect */
  fadeIn?: FadeConfig;
  /** Optional fade out effect */
  fadeOut?: FadeConfig;
}

/**
 * A background music clip on the timeline.
 * Represents a longer audio clip used for background music.
 */
export interface MusicTimelineClip extends Omit<BaseTimelineClip, 'momentId' | 'sectionId' | 'thumbnailUrl'> {
  /** Clip type discriminator */
  type: 'music';
  /** Full music audio URL (public URL from background-music bucket, or session blob: URL for user uploads) */
  musicUrl: string;
  /** GDrive file ID for user-uploaded audio — used for waveform analysis and to re-resolve blob URL after reload */
  gdriveFileId?: string;
  /** Music category (extracted from folder path) */
  category: string;
  /** Volume level (0.0 - 1.0, default: 1.0) */
  volume: number;
  /** Playback speed (0.5 - 2.0, default: 1.0) */
  playbackRate: number;
  /** Offset into source audio in seconds (for start-trimming, default: 0) */
  sourceOffset?: number;
  /** Optional fade in effect */
  fadeIn?: FadeConfig;
  /** Optional fade out effect */
  fadeOut?: FadeConfig;
}

/**
 * An overlay image clip on the timeline.
 * Represents a transparent PNG overlay (sticker, effect, decoration) positioned on the video frame.
 */
export interface OverlayTimelineClip extends Omit<BaseTimelineClip, 'momentId' | 'sectionId' | 'thumbnailUrl'> {
  /** Clip type discriminator */
  type: 'overlay';
  /** Public URL to the overlay image (PNG with transparency) */
  overlayUrl: string;
  /** Overlay category (extracted from folder path, e.g., "sparkles", "frames") */
  category: string;
  /** Position X as fraction of frame width (0.0 = left, 1.0 = right, default: 0.5) */
  positionX: number;
  /** Position Y as fraction of frame height (0.0 = top, 1.0 = bottom, default: 0.5) */
  positionY: number;
  /** Scale factor (0.1 - 3.0, default: 1.0) */
  scale: number;
  /** Opacity (0.0 - 1.0, default: 1.0) */
  opacity: number;
  /** Animation settings (camera motion, transitions, emphasis) — same data shape as image clip animation */
  animation?: ClipAnimation;
}

// ============================================================================
// Text Overlay Clip
// ============================================================================

/**
 * Available font families for text overlays.
 * These fonts are loaded both in the browser preview and in Remotion server-side rendering.
 */
export const TEXT_OVERLAY_FONTS = [
  { value: 'Inter', label: 'Inter', category: 'sans-serif' },
  { value: 'Lora', label: 'Lora', category: 'serif' },
  { value: 'Roboto', label: 'Roboto', category: 'sans-serif' },
  { value: 'Montserrat', label: 'Montserrat', category: 'sans-serif' },
  { value: 'Playfair Display', label: 'Playfair Display', category: 'serif' },
  { value: 'Oswald', label: 'Oswald', category: 'sans-serif' },
  { value: 'Merriweather', label: 'Merriweather', category: 'serif' },
  { value: 'Open Sans', label: 'Open Sans', category: 'sans-serif' },
] as const;

/**
 * A text overlay clip on the timeline.
 * Represents styled text positioned on the video frame (intros, titles, captions).
 */
export interface TextOverlayTimelineClip extends Omit<BaseTimelineClip, 'momentId' | 'sectionId' | 'thumbnailUrl'> {
  /** Clip type discriminator */
  type: 'text-overlay';
  /** Text content (supports multiline via \n) */
  text: string;
  /** Font family name */
  fontFamily: string;
  /** Font size in pixels (16-120) */
  fontSize: number;
  /** Font weight */
  fontWeight: 'normal' | 'bold';
  /** Font style */
  fontStyle: 'normal' | 'italic';
  /** Text alignment */
  textAlign: 'left' | 'center' | 'right';
  /** Line height multiplier (1.0-2.5) */
  lineHeight: number;
  /** Letter spacing in pixels (-2 to 10) */
  letterSpacing: number;
  /** Text color (hex, e.g. '#ffffff') */
  textColor: string;
  /** Background color (hex with alpha, e.g. '#000000') */
  backgroundColor: string;
  /** Whether background is enabled */
  backgroundEnabled: boolean;
  /** Background padding in pixels (0-40) */
  backgroundPadding: number;
  /** Background border radius in pixels (0-30) */
  backgroundBorderRadius: number;
  /** Whether text shadow is enabled */
  textShadowEnabled: boolean;
  /** Text shadow color (hex) */
  textShadowColor: string;
  /** Text shadow blur radius (0-20) */
  textShadowBlur: number;
  /** Text shadow X offset (-10 to 10) */
  textShadowOffsetX: number;
  /** Text shadow Y offset (-10 to 10) */
  textShadowOffsetY: number;
  /** Position X as fraction of frame width (0.0 = left, 1.0 = right, default: 0.5) */
  positionX: number;
  /** Position Y as fraction of frame height (0.0 = top, 1.0 = bottom, default: 0.5) */
  positionY: number;
  /** Scale factor (0.1 - 3.0, default: 1.0) */
  scale: number;
  /** Opacity (0.0 - 1.0, default: 1.0) */
  opacity: number;
  /** Optional entry transition */
  entryTransition?: import('./config/transitionRegistry').TransitionConfig;
  /** Optional exit transition */
  exitTransition?: import('./config/transitionRegistry').TransitionConfig;
}

/**
 * Union type for all timeline clip types.
 * Use type guards (isImageClip, isVideoClip, isSFXClip, isMusicClip, isOverlayClip, isTextOverlayClip) to narrow the type.
 */
export type TimelineClip = ImageTimelineClip | VideoTimelineClip | SFXTimelineClip | MusicTimelineClip | OverlayTimelineClip | TextOverlayTimelineClip;

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Type guard to check if a clip is an image clip.
 */
export function isImageClip(clip: TimelineClip): clip is ImageTimelineClip {
  return clip.type === 'image';
}

/**
 * Type guard to check if a clip is a video clip.
 */
export function isVideoClip(clip: TimelineClip): clip is VideoTimelineClip {
  return clip.type === 'video';
}

/**
 * Type guard to check if a clip is an SFX clip.
 */
export function isSFXClip(clip: TimelineClip): clip is SFXTimelineClip {
  return clip.type === 'sfx';
}

/**
 * Type guard to check if a clip is a music clip.
 */
export function isMusicClip(clip: TimelineClip): clip is MusicTimelineClip {
  return clip.type === 'music';
}

/**
 * Type guard to check if a clip is an overlay clip.
 */
export function isOverlayClip(clip: TimelineClip): clip is OverlayTimelineClip {
  return clip.type === 'overlay';
}

/**
 * Type guard to check if a clip is a text overlay clip.
 */
export function isTextOverlayClip(clip: TimelineClip): clip is TextOverlayTimelineClip {
  return clip.type === 'text-overlay';
}

/**
 * Type guard to check if a clip is an audio clip (SFX or Music).
 */
export function isAudioClip(clip: TimelineClip): clip is SFXTimelineClip | MusicTimelineClip {
  return clip.type === 'sfx' || clip.type === 'music';
}

/**
 * Get the audio URL from an SFX or Music clip.
 */
export function getAudioClipUrl(clip: SFXTimelineClip | MusicTimelineClip): string {
  return clip.type === 'sfx' ? clip.sfxUrl : clip.musicUrl;
}

/**
 * Shared audio settings for the AudioClipEditor.
 * Common denominator across SFX, Music, and TTS audio types.
 */
export interface AudioSettings {
  volume: number;
  playbackRate: number;
  fadeIn?: FadeConfig;
  fadeOut?: FadeConfig;
}

/**
 * Props for the AudioClipEditor component (sidepanel for audio clips).
 */
export interface AudioClipEditorProps {
  /** Type of audio clip being edited */
  clipType: 'sfx' | 'music' | 'tts';
  /** Display title */
  title: string;
  /** Duration of the clip on timeline (seconds) */
  duration: number;
  /** Current audio settings */
  settings: AudioSettings;
  /** Callback when settings change */
  onUpdate: (settings: AudioSettings) => void;
  /** Callback to close the editor */
  onClose: () => void;
}

/**
 * Get the media URL from a clip (imageUrl, videoUrl, sfxUrl, or musicUrl depending on type).
 */
export function getClipMediaUrl(clip: TimelineClip): string {
  if (isImageClip(clip)) return clip.imageUrl;
  if (isVideoClip(clip)) return clip.videoUrl;
  if (isSFXClip(clip)) return clip.sfxUrl;
  if (isMusicClip(clip)) return clip.musicUrl;
  if (isOverlayClip(clip)) return clip.overlayUrl;
  if (isTextOverlayClip(clip)) return ''; // No media URL for text overlays
  return '';
}

// ============================================================================
// Legacy Support: TimelineClip without explicit type (defaults to image)
// ============================================================================

/**
 * @deprecated Use ImageTimelineClip or VideoTimelineClip instead.
 * Legacy interface kept for backwards compatibility during migration.
 * New code should always use the discriminated union with explicit type.
 */
export interface LegacyTimelineClip {
  id: string;
  momentId: string;
  sectionId: string;
  startTime: number;
  endTime: number;
  duration: number;
  imageUrl: string;
  thumbnailUrl?: string;
  title: string;
  animation?: ClipAnimation;
}

/**
 * Convert a legacy clip (without type) to the new discriminated union format.
 */
export function migrateLegacyClip(clip: LegacyTimelineClip): ImageTimelineClip {
  return {
    ...clip,
    type: 'image',
  };
}

/**
 * Result of splitting a clip into two parts.
 */
export interface SplitClipResult {
  /** First half of the split clip */
  clipBefore: TimelineClip;
  /** Second half of the split clip */
  clipAfter: TimelineClip;
}

/**
 * State for the clip track (supports both image and video clips).
 */
export interface ClipTrackState {
  /** All clips on the track */
  clips: TimelineClip[];
  /** Currently selected clip ID, or null if none */
  selectedClipId: string | null;
}

/**
 * @deprecated Use ClipTrackState instead.
 */
export type ImageTrackState = ClipTrackState;

// ============================================================================
// Clip Track Props (Generic for all clip types)
// ============================================================================

/**
 * Props for the ClipTrack container (handles both image and video clips).
 */
export interface ClipTrackProps {
  /** Clips to render on the track */
  clips: TimelineClip[];
  /** Pixels per second for positioning and sizing */
  pixelsPerSecond: number;
  /** Currently selected clip ID */
  selectedClipId: string | null;
  /** Current playhead time (for split functionality) */
  currentTime: number;
  /** Height of the track in pixels */
  height: number;
  /** Width of the track in pixels */
  width: number;
  /** Callback when a clip is selected */
  onClipSelect: (clipId: string | null) => void;
  /** Callback when a clip is moved */
  onClipMove: (clipId: string, newStartTime: number) => void;
  /** Callback when a clip is resized */
  onClipResize: (clipId: string, edge: 'start' | 'end', newTime: number) => void;
  /** Callback when a clip is split */
  onClipSplit: (clipId: string, splitTime: number) => void;
  /** Callback when a clip is removed */
  onClipRemove: (clipId: string) => void;
  /** Callback to seek playhead to a specific time */
  onSeek: (time: number) => void;
  /** Callback to snap a clip to its left or right neighbour */
  onClipMoveToNeighbour?: (clipId: string, direction: 'left' | 'right') => void;
  /** Callback to replace the image of an image clip (opens gallery) */
  onClipReplaceImage?: (clipId: string) => void;
  /** Callback to toggle imageMode ('live'/'static') of an image clip */
  onClipToggleImageMode?: (clipId: string) => void;
  /** Callback for shift+click split: splits clip at time and auto-links to neighbours */
  onShiftClickSplit?: (clipId: string, splitTime: number) => void;
  /** Callback when a track context menu action is triggered */
  onTrackContextAction?: (action: string, insertTime: number) => void;
}

/**
 * @deprecated Use ClipTrackProps instead.
 */
export type ImageTrackProps = ClipTrackProps;

/**
 * Base props shared by all clip components (ImageClip, VideoClip).
 */
export interface BaseClipProps {
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Whether this clip is selected */
  isSelected: boolean;
  /** Current playhead time (for split positioning) */
  currentTime: number;
  /** Callback when clip is clicked/selected */
  onSelect: () => void;
  /** Callback when clip is moved */
  onMove: (newStartTime: number) => void;
  /** Callback when clip is resized */
  onResize: (edge: 'start' | 'end', newTime: number) => void;
  /** Callback when clip is split */
  onSplit: (splitTime: number) => void;
  /** Callback when clip is removed */
  onRemove: () => void;
  /** Callback to move playhead to a specific time */
  onSeek: (time: number) => void;
  /** Callback to snap clip to a neighbour */
  onMoveToNeighbour?: (direction: 'left' | 'right') => void;
  /** Whether clip has a left neighbour */
  hasLeftNeighbour?: boolean;
  /** Whether clip has a right neighbour */
  hasRightNeighbour?: boolean;
  /** Callback to replace the image of this clip (opens gallery) */
  onReplaceImage?: () => void;
  /** Callback to toggle imageMode between 'live' and 'static' */
  onToggleImageMode?: () => void;
  /** Callback for shift+click split at a specific time */
  onShiftClickSplit?: (splitTime: number) => void;
}

/**
 * Props for the ImageClip component.
 */
export interface ImageClipProps extends BaseClipProps {
  /** The image clip data */
  clip: ImageTimelineClip;
}

/**
 * Props for the VideoClip component.
 */
export interface VideoClipProps extends BaseClipProps {
  /** The video clip data */
  clip: VideoTimelineClip;
}

export interface ClipResizeHandleProps {
  /** Which edge of the clip this handle is on */
  edge: 'start' | 'end';
  /** Callback with pixel delta during resize */
  onResize: (deltaPixels: number) => void;
}

export interface ClipContextMenuProps {
  /** Position of the context menu */
  position: { x: number; y: number };
  /** Callback to close the menu */
  onClose: () => void;
  /** Callback when "Split here" is selected — moves playhead and splits at click position */
  onSplitHere: () => void;
  /** Callback when remove is selected */
  onRemove: () => void;
  /** Time position where user clicked (for display) */
  clickTime?: number;
  /** Callback to move clip to left neighbour */
  onMoveToLeftNeighbour?: () => void;
  /** Callback to move clip to right neighbour */
  onMoveToRightNeighbour?: () => void;
  /** Whether clip has a left neighbour */
  hasLeftNeighbour?: boolean;
  /** Whether clip has a right neighbour */
  hasRightNeighbour?: boolean;
  /** Callback to replace the image of this clip (opens gallery) */
  onReplaceImage?: () => void;
  /** Callback to toggle imageMode between 'live' and 'static' */
  onToggleImageMode?: () => void;
  /** Current imageMode of the clip (for label in menu) */
  imageMode?: 'live' | 'static';
}

export interface ClipThumbnailProps {
  /** Image URL to display */
  imageUrl: string;
  /** Alt text for accessibility */
  alt: string;
}

// ============================================================================
// Story 3: TTS Track & Audio Segments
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
 * Options for silence detection algorithm.
 */
export interface SilenceDetectionOptions {
  /** Amplitude threshold below which audio is considered silence (0.01 - 0.1) */
  threshold: number;
  /** Minimum silence duration to count as a pause in seconds */
  minSilenceDuration: number;
  /** Minimum segment duration in seconds */
  minSegmentDuration: number;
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
 * State for the TTS track.
 */
export interface TTSTrackState {
  /** All audio segments */
  segments: AudioSegment[];
  /** Waveform data for visualization */
  waveformData: WaveformData | null;
  /** Whether audio is loading */
  isLoading: boolean;
  /** Error message if audio loading failed */
  error: string | null;
}

// ============================================================================
// TTS Track Component Props
// ============================================================================

/**
 * Audio source for a single section.
 * Used in multi-section TTS track to load and concatenate multiple audios.
 */
export interface AudioSource {
  /** Section ID */
  sectionId: string;
  /** Section label for display (e.g., "S1", "S2", "S3") */
  sectionLabel: string;
  /** Typed media reference — drives both playback and waveform analysis. */
  audioMediaRef: import('@/lib/storage/mediaRef.types').MediaRef;
  /** Audio duration in seconds */
  audioDuration: number;
}

export interface TTSTrackProps {
  /** Audio sources from all sections (multi-section support) */
  audioSources: AudioSource[];
  /** Initial segments grouped by sectionId (from saved edits) */
  initialSegmentsBySection?: Map<string, AudioSegment[]>;
  /** External trigger to reset segments from silence detection */
  resetSignal?: number;
  /** Optional overrides for silence detection (threshold, minSilenceDuration, minSegmentDuration) */
  silenceDetectionOptions?: Partial<SilenceDetectionOptions>;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Current playhead time */
  currentTime: number;
  /** Height of the track in pixels */
  height: number;
  /** Width of the track in pixels */
  width: number;
  /** Currently selected segment ID (for editor panel) */
  selectedSegmentId?: string | null;
  /** Callback when a segment is selected */
  onSegmentSelect?: (segment: AudioSegment | null) => void;
  /** Pending segment settings update from editor panel (TTSTrack applies via useEffect) */
  pendingSegmentUpdate?: { segmentId: string; updates: Partial<AudioSettings>; timestamp: number } | null;
  /** Callback when segments change for a specific section */
  onSegmentsChange?: (sectionId: string, segments: AudioSegment[]) => void;
  /** Callback when audio edit data is ready for a specific section */
  onAudioEditDataChange?: (sectionId: string, data: AudioEditData) => void;
  /** Callback to seek playhead to a specific time */
  onSeek?: (time: number) => void;
}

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
  /** Callback to split this segment at a specific global timeline time */
  onSplit?: (splitTime: number) => void;
  /** Callback to download this segment as MP3 */
  onDownload?: () => void;
  /** Callback to move the playhead to a specific time */
  onSeek?: (time: number) => void;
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

export interface SegmentSpeedControlProps {
  /** Current playback speed */
  currentSpeed: number;
  /** Callback when speed changes */
  onSpeedChange: (speed: number) => void;
}

// ============================================================================
// Story 4: Animation System - Presets & Transitions
// ============================================================================

/**
 * Configuration for an animation preset.
 * Defines the default values when a preset is selected.
 */
export interface AnimationPresetConfig {
  /** Unique identifier for the preset */
  id: AnimationPreset;
  /** Display label */
  label: string;
  /** Description of the animation effect */
  description: string;
  /** Default start position */
  startPosition: Position2D;
  /** Default end position */
  endPosition: Position2D;
  /** Default start scale */
  startScale: number;
  /** Default end scale */
  endScale: number;
  /** Recommended easing for this preset */
  defaultEasing: EasingType;
}

/**
 * Transition types between clips (inter-clip transitions).
 */
export type InterClipTransitionType = 'none' | 'crossfade' | 'fade-to-black' | 'dip-to-white';

/**
 * Transition configuration between two clips.
 */
export interface ClipTransition {
  /** Unique transition ID */
  id: string;
  /** ID of the clip this transition starts from */
  fromClipId: string;
  /** ID of the clip this transition goes to */
  toClipId: string;
  /** Type of transition effect */
  type: InterClipTransitionType;
  /** Duration of the transition in seconds */
  duration: number;
}

// ============================================================================
// Story 4: Animation Editor Props
// ============================================================================

export interface ClipAnimationEditorProps {
  /** The image clip being edited */
  clip: ImageTimelineClip;
  /** Previous clip for Auto-Link feature (if available) */
  previousClip?: ImageTimelineClip | null;
  /** Callback when animation is updated */
  onUpdate: (clipId: string, animation: ClipAnimation) => void;
  /** Callback to close the editor */
  onClose: () => void;
  /** Right neighbour clip for link feature (if available) */
  rightNeighbourClip?: ImageTimelineClip | null;
  /** Callback when link state changes (pass clip ID to link, null to unlink) */
  onLinkChange?: (linkedToClipId: string | null) => void;
}

/**
 * Props for the VideoClipEditor component (sidepanel for video clips).
 */
export interface VideoClipEditorProps {
  /** The video clip being edited */
  clip: VideoTimelineClip;
  /** Callback when video settings are updated */
  onUpdate: (clipId: string, settings: VideoClipSettings) => void;
  /** Callback to close the editor */
  onClose: () => void;
}

export interface PositionPickerProps {
  /** Current position value */
  position: Position2D;
  /** Callback when position changes */
  onChange: (position: Position2D) => void;
  /** Background image URL */
  imageUrl: string;
  /** Whether the picker is disabled (e.g., when auto-linked) */
  disabled?: boolean;
}

export interface ScaleSliderProps {
  /** Current scale value (0.8 - 1.5) */
  value: number;
  /** Callback when scale changes */
  onChange: (scale: number) => void;
  /** Whether the slider is disabled */
  disabled?: boolean;
  /** Minimum scale value */
  min?: number;
  /** Maximum scale value */
  max?: number;
}

export interface PresetSelectorProps {
  /** Available presets */
  presets: AnimationPresetConfig[];
  /** Currently selected preset */
  selectedPreset: AnimationPreset | 'custom';
  /** Callback when preset is selected */
  onSelect: (presetId: AnimationPreset) => void;
}

/**
 * Overlay settings for the OverlayClipEditor.
 * Common settings for position, scale, and opacity.
 */
export interface OverlaySettings {
  /** Position X as fraction of frame width (0.0 - 1.0, default: 0.5) */
  positionX: number;
  /** Position Y as fraction of frame height (0.0 - 1.0, default: 0.5) */
  positionY: number;
  /** Scale factor (0.1 - 3.0, default: 1.0) */
  scale: number;
  /** Opacity (0.0 - 1.0, default: 1.0) */
  opacity: number;
}

/**
 * Props for the OverlayClipEditor component (sidepanel for overlay clips).
 */
export interface OverlayClipEditorProps {
  /** The overlay clip being edited */
  clip: OverlayTimelineClip;
  /** Current overlay settings */
  settings: OverlaySettings;
  /** Callback when settings change */
  onUpdate: (settings: OverlaySettings) => void;
  /** Callback when animation is updated */
  onAnimationUpdate: (clipId: string, animation: ClipAnimation) => void;
  /** Callback to close the editor */
  onClose: () => void;
}

/**
 * Shared text styling properties used by both TextOverlayClipEditor and WatermarkSettingsPanel.
 * Extracted for DRY reuse via TextStyleControls component.
 */
export interface TextStyleSettings {
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  textAlign: 'left' | 'center' | 'right';
  lineHeight: number;
  letterSpacing: number;
  textColor: string;
  backgroundColor: string;
  backgroundEnabled: boolean;
  backgroundPadding: number;
  backgroundBorderRadius: number;
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowBlur: number;
  textShadowOffsetX: number;
  textShadowOffsetY: number;
}

/**
 * Text overlay settings for the TextOverlayClipEditor.
 * Extends TextStyleSettings with overlay-specific properties.
 */
export interface TextOverlaySettings extends TextStyleSettings {
  text: string;
  positionX: number;
  positionY: number;
  scale: number;
  opacity: number;
  entryTransition?: import('./config/transitionRegistry').TransitionConfig;
  exitTransition?: import('./config/transitionRegistry').TransitionConfig;
}

/**
 * Props for the TextOverlayClipEditor component.
 */
export interface TextOverlayClipEditorProps {
  /** The text overlay clip being edited */
  clip: TextOverlayTimelineClip;
  /** Current settings */
  settings: TextOverlaySettings;
  /** Callback when settings change */
  onUpdate: (settings: TextOverlaySettings) => void;
  /** Callback to close the editor */
  onClose: () => void;
}

export interface EasingSelectorProps {
  /** Current easing value */
  value: EasingType;
  /** Callback when easing changes */
  onChange: (easing: EasingType) => void;
}

export interface AutoLinkToggleProps {
  /** Whether the clip is currently linked */
  isLinked: boolean;
  /** Callback to enable auto-link */
  onLink: () => void;
  /** Title of the previous clip (for display) */
  previousClipTitle?: string;
}

export interface TransitionEditorProps {
  /** Current transition configuration (if any) */
  transition?: ClipTransition;
  /** Title of the source clip */
  fromClipTitle: string;
  /** Title of the target clip */
  toClipTitle: string;
  /** Callback when transition is updated */
  onUpdate: (type: InterClipTransitionType, duration: number) => void;
}

export interface TransitionIndicatorProps {
  /** The transition configuration */
  transition: ClipTransition;
  /** Pixels per second for positioning */
  pixelsPerSecond: number;
  /** Start time of the transition (end of fromClip) */
  startTime: number;
  /** Callback when clicked to edit */
  onClick: () => void;
}
