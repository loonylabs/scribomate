/**
 * TTI Animation & Video Types
 *
 * Video animation, timeline editor, clip data, audio, and transition types.
 * No internal TTI domain dependencies.
 *
 * @see tti.types.ts for root container types (IllustrationData)
 */

// ============================================
// VIDEO ANIMATION TYPES
// ============================================

/**
 * Available animation types for video scenes.
 * Controls how images move/transform during playback.
 */
export type VideoAnimationType =
  | 'ken-burns' // Default: Slow zoom (1→1.15) with slight pan
  | 'static' // No movement, image stays fixed
  | 'zoom-in' // Zoom from 1.0 to 1.2 (more dramatic than ken-burns)
  | 'zoom-out' // Zoom from 1.2 to 1.0
  | 'pan-left' // Horizontal pan left to right
  | 'pan-right' // Horizontal pan right to left
  | 'pan-up' // Vertical pan bottom to top
  | 'pan-down'; // Vertical pan top to bottom

/**
 * Fade effect configuration for scene transitions.
 */
export interface FadeEffect {
  /** Whether fade is enabled */
  enabled: boolean;
  /** Duration in seconds (0.3 - 2.0) */
  durationSeconds: number;
}

/**
 * Visual effects applied to a moment/image in video export.
 * Stored in MomentPlacement.effects array.
 */
export interface MomentEffect {
  /** Animation type for this image (default: 'ken-burns') */
  animationType?: VideoAnimationType;
  /** Fade in effect at start of image display */
  fadeIn?: FadeEffect;
  /** Fade out effect at end of image display */
  fadeOut?: FadeEffect;
}

// ============================================
// TIMELINE VIDEO EDITOR TYPES (Story 5)
// ============================================

/**
 * Persisted animation data for a clip.
 */
export interface ClipAnimationData {
  startPosition: { x: number; y: number };
  startScale: number;
  endPosition: { x: number; y: number };
  endScale: number;
  preset: string;
  easing: string;
  /** @deprecated Legacy fade — kept for reading old data. Use entryTransition/exitTransition. */
  fadeIn?: { duration: number };
  /** @deprecated Legacy fade — kept for reading old data. Use entryTransition/exitTransition. */
  fadeOut?: { duration: number };
  /** Generic entry transition (replaces fadeIn for image clips) */
  entryTransition?: { type: string; duration: number };
  /** Generic exit transition (replaces fadeOut for image clips) */
  exitTransition?: { type: string; duration: number };
  /** Optional emphasis effect overlaid on camera motion */
  emphasis?: { type: string; intensity: number; speed: number };
  /** When true, start position/scale stay locked to previous clip's end values */
  matchPreviousLocked?: boolean;
}

/**
 * Persisted clip data (serializable version of TimelineClip).
 * `type` defaults to 'image' for backwards compatibility with existing saved data.
 */
export interface TimelineClipData {
  id: string;
  momentId: string;
  sectionId: string;
  startTime: number;
  endTime: number;
  animation: ClipAnimationData;
  /** Display title – persisted so clip labels survive save/load cycles */
  title?: string;
  /** Clip type – omitted on legacy image clips, always present on video/sfx/music/overlay/text-overlay clips */
  type?: 'image' | 'video' | 'sfx' | 'music' | 'overlay' | 'text-overlay';
  /** Image URL override – persisted for static-mode clips; absent for live-mode clips (derived from moment on load) */
  imageUrl?: string;
  /** Controls whether clip shows its own stored image ('static') or always the moment's active image ('live') */
  imageMode?: 'live' | 'static';
  /** Video URL – only present when type === 'video'. Not set for user-uploaded videos (use videoGdriveFileId). */
  videoUrl?: string;
  /** GDrive file ID for user-uploaded video clips — used to re-resolve blob URL on reload (zero Railway egress) */
  videoGdriveFileId?: string;
  /** Video playback settings – only present when type === 'video' */
  videoSettings?: {
    originalDuration: number;
    trimStart: number;
    trimEnd: number;
    volume: number;
    muted: boolean;
    playbackRate: number;
    entryTransition?: { type: string; duration: number };
    exitTransition?: { type: string; duration: number };
  };
  /** SFX URL – only present when type === 'sfx'. Not set for user-uploaded audio (use sfxGdriveFileId). */
  sfxUrl?: string;
  /** GDrive file ID for user-uploaded SFX clips — used for waveform analysis and to re-resolve blob URL on reload */
  sfxGdriveFileId?: string;
  /** SFX storage path within bucket (e.g., "impacts/boom.mp3") – used to re-sign URLs on restore */
  sfxPath?: string;
  /** SFX category – only present when type === 'sfx' or 'music' */
  category?: string;
  /** SFX volume – only present when type === 'sfx' (separate from videoSettings.volume) */
  sfxVolume?: number;
  /** SFX playback rate – only present when type === 'sfx' (0.5 - 2.0, default: 1.0) */
  sfxPlaybackRate?: number;
  /** SFX source-offset in seconds — start-trim from left handle / right half after split. Default 0. */
  sfxSourceOffset?: number;
  /** Music URL – only present when type === 'music'. Not set for user-uploaded audio (use musicGdriveFileId). */
  musicUrl?: string;
  /** GDrive file ID for user-uploaded music clips — used for waveform analysis and to re-resolve blob URL on reload */
  musicGdriveFileId?: string;
  /** Music storage path within bucket (e.g., "cinematic/gentle-piano.mp3") – used to re-sign URLs on restore */
  musicPath?: string;
  /** Music volume – only present when type === 'music' (0.0 - 1.0, default: 0.5) */
  musicVolume?: number;
  /** Music playback rate – only present when type === 'music' (0.5 - 2.0, default: 1.0) */
  musicPlaybackRate?: number;
  /** Music source-offset in seconds — start-trim from left handle / right half after split. Default 0. */
  musicSourceOffset?: number;
  /** Overlay image URL – only present when type === 'overlay' */
  overlayUrl?: string;
  /** Overlay storage path within bucket (e.g., "sparkles/sparkle-burst.png") – used to re-sign URLs on restore */
  overlayPath?: string;
  /** Overlay category – only present when type === 'overlay' */
  overlayCategory?: string;
  /** Overlay position X as fraction of frame width (0.0 = left, 1.0 = right, default: 0.5) */
  overlayPositionX?: number;
  /** Overlay position Y as fraction of frame height (0.0 = top, 1.0 = bottom, default: 0.5) */
  overlayPositionY?: number;
  /** Overlay scale (0.1 - 3.0, default: 1.0) */
  overlayScale?: number;
  /** Overlay opacity (0.0 - 1.0, default: 1.0) */
  overlayOpacity?: number;
  /** Overlay animation data – only present when type === 'overlay' and animation is configured */
  overlayAnimation?: ClipAnimationData;
  /** ID of the right neighbour clip this image clip is linked to – only present when type === 'image' */
  linkedToClipId?: string;
  /** Text overlay settings – only present when type === 'text-overlay' */
  textOverlaySettings?: {
    text: string;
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
    positionX: number;
    positionY: number;
    scale: number;
    opacity: number;
    entryTransition?: { type: string; duration: number };
    exitTransition?: { type: string; duration: number };
  };
}

/**
 * Persisted audio edit data for a section.
 */
export interface AudioEditData {
  audioUrl: string;
  audioDuration: number;
  segments: AudioSegmentData[];
  totalDuration: number;
}

/**
 * Persisted audio segment data.
 */
export interface AudioSegmentData {
  id: string;
  sectionId: string;
  sourceStart: number;
  sourceEnd: number;
  sourceDuration: number;
  timelineStart: number;
  timelineEnd: number;
  playbackRate: number;
  /** Peak volume (0..1, default 1) */
  volume?: number;
  /** Linear audio fade in (seconds, applied to the clip start) */
  fadeIn?: { duration: number; type: 'opacity' };
  /** Linear audio fade out (seconds, applied to the clip end) */
  fadeOut?: { duration: number; type: 'opacity' };
  label?: string;
}

/**
 * Persisted transition data between clips.
 */
export interface ClipTransitionData {
  fromClipId: string;
  toClipId: string;
  type: 'none' | 'crossfade' | 'fade-to-black' | 'dip-to-white';
  duration: number;
}

/**
 * Persisted timeline data for video export.
 * Contains all Timeline Editor state that needs to survive page reloads.
 * @since Timeline Video Editor Feature v1.0
 */
export interface TimelineLayoutData {
  /** Image clips with timing and animation data */
  clips: TimelineClipData[];
  /** Audio edit instructions per section (sectionId → edits) */
  audioEdits: Record<string, AudioEditData>;
  /** Transitions between clips */
  transitions: ClipTransitionData[];
  /** Watermark settings (persisted as-is) */
  watermark?: {
    enabled: boolean;
    mode: 'text' | 'logo';
    startOffsetSeconds: number;
    endOffsetSeconds: number;
    position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    offsetX: number;
    offsetY: number;
    textSettings: {
      text: string;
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
      opacity: number;
      scale: number;
    };
    logoSettings: {
      dataUrl: string;
      scale: number;
      opacity: number;
    };
  };
  /** Whether auto-link lock is enabled (keeps all image clips linked after mutations) */
  autoLinkEnabled?: boolean;
  /** Karaoke subtitle settings (persisted as-is) */
  karaoke?: {
    enabled: boolean;
    highlightColor: string;
    textColor: string;
    fontFamily: string;
    fontSize: number;
    fontWeight: 'normal' | 'bold';
    fontStyle: 'normal' | 'italic';
    textAlign: 'left' | 'center' | 'right';
    lineHeight: number;
    letterSpacing: number;
    backgroundColor: string;
    backgroundEnabled: boolean;
    backgroundPadding: number;
    backgroundBorderRadius: number;
    textShadowEnabled: boolean;
    textShadowColor: string;
    textShadowBlur: number;
    textShadowOffsetX: number;
    textShadowOffsetY: number;
    opacity: number;
    positionY: number;
    scale: number;
    sectionTimestamps?: Record<string, Array<{ word: string; start: number; end: number }>>;
  };
  /** Schema version for future migrations */
  version: number;
  /** ISO timestamp of last update */
  updatedAt: string;
}
