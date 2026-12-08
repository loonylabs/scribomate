/**
 * Remotion Video Types
 *
 * Core type definitions for the Scribomate video composition system.
 */

import type { VideoAnimationType, FadeEffect } from '@/shared/types/tti.animation.types';

// Re-export for convenience
export type { VideoAnimationType, FadeEffect };

/**
 * Animation settings for a single image in a scene.
 * Supports two modes:
 * 1. Legacy: Uses `type` for preset-based animation
 * 2. Timeline: Uses explicit start/end positions and scales from TimelineEditor
 */
export interface SceneImageAnimation {
  /** Animation type (default: 'ken-burns') - used for legacy/preset mode */
  type: VideoAnimationType;
  /** Fade in effect (optional) */
  fadeIn?: FadeEffect;
  /** Fade out effect (optional) */
  fadeOut?: FadeEffect;

  /**
   * Timeline Editor animation data (Story 5).
   * When present, uses explicit start/end positions instead of preset type.
   */
  timeline?: {
    startPosition: { x: number; y: number };
    startScale: number;
    endPosition: { x: number; y: number };
    endScale: number;
    easing: string;
    /** @deprecated Legacy fade — use entryTransition/exitTransition */
    fadeIn?: { duration: number };
    /** @deprecated Legacy fade — use entryTransition/exitTransition */
    fadeOut?: { duration: number };
    /** Generic entry transition */
    entryTransition?: { type: string; duration: number };
    /** Generic exit transition */
    exitTransition?: { type: string; duration: number };
  };

  /**
   * Emphasis effect overlaid on camera motion.
   * Adds periodic/one-shot effects like shake, pulse, drift.
   */
  emphasis?: {
    type: string;
    intensity: number;
    speed: number;
  };
}

/**
 * Default animation settings when none specified.
 */
export const DEFAULT_SCENE_ANIMATION: SceneImageAnimation = {
  type: 'ken-burns',
  fadeIn: { enabled: false, durationSeconds: 0.5 },
  fadeOut: { enabled: false, durationSeconds: 0.5 },
};

/**
 * A single image within a scene, with timing fractions relative to scene duration.
 */
export interface SceneImage {
  /** Optional type discriminator */
  type?: 'image';
  /** Resolved URL to the image (blob: in Preview, signed internal-proxy on Server). */
  url: string;
  /**
   * Source-of-truth media reference. The resolved `url` is always derived
   * from this; `url` is kept in the shape because Remotion's `<Img>` /
   * `<Video>` / `<Audio>` elements consume strings. When present, server-
   * side rendering uses `mediaRef.fileId` to build a signed internal-proxy
   * URL — no URL-string parsing needed.
   */
  mediaRef?: import('@/lib/storage/mediaRef.types').MediaRef;
  /** Moment ID this image belongs to */
  momentId: string;
  /** Fraction of scene duration where this image starts (0.0 - 1.0) */
  startFraction: number;
  /** Fraction of scene duration where this image ends (0.0 - 1.0) */
  endFraction: number;
  /** Animation settings for this image (optional, defaults to ken-burns) */
  animation?: SceneImageAnimation;
}

/**
 * A single video clip within a scene, with timing and playback settings.
 * @since Timeline Video Editor Feature v1.0 (Story 6)
 */
export interface SceneVideo {
  /** Type discriminator */
  type: 'video';
  /** Resolved URL to the video (blob: in Preview, signed internal-proxy on Server). */
  url: string;
  /** Source-of-truth media reference — see `SceneImage.mediaRef`. */
  mediaRef?: import('@/lib/storage/mediaRef.types').MediaRef;
  /** Moment ID this video belongs to */
  momentId: string;
  /** Fraction of scene duration where this video starts (0.0 - 1.0) */
  startFraction: number;
  /** Fraction of scene duration where this video ends (0.0 - 1.0) */
  endFraction: number;
  /** Trim start point within original video (seconds) */
  trimStart: number;
  /** Trim end point within original video (seconds) */
  trimEnd: number;
  /** Playback speed multiplier */
  playbackRate: number;
  /** Volume level (0.0 - 1.0) */
  volume: number;
  /** Whether to mute the video audio */
  muted: boolean;
  /** Optional entry transition */
  entryTransition?: { type: string; duration: number };
  /** Optional exit transition */
  exitTransition?: { type: string; duration: number };
}

/**
 * A sound effect audio clip with absolute timeline positioning.
 */
export interface SceneSFX {
  /** Type discriminator */
  type: 'sfx';
  /** Signed URL to the SFX audio file */
  url: string;
  /** SFX category (e.g., impacts, transitions) */
  category: string;
  /** Start time in seconds (absolute timeline time) */
  startTime: number;
  /** End time in seconds (absolute timeline time) */
  endTime: number;
  /** Duration in seconds */
  duration: number;
  /** Volume level (0.0 - 1.0) */
  volume: number;
  /** Playback speed (0.5 - 2.0, default: 1.0) */
  playbackRate: number;
  /** Offset into source audio in seconds (start-trim from left handle, default: 0) */
  sourceOffset?: number;
  /**
   * GDrive media reference for user-uploaded SFX. Required so server-side
   * rendering can resolve a fetchable URL (`buildSignedInternalProxyUrl`)
   * when the client-side `url` is a session-scoped blob: URL.
   */
  mediaRef?: import('@/lib/storage/mediaRef.types').MediaRef;
  /** Linear audio fade in (seconds, applied to the clip start) */
  fadeIn?: { duration: number };
  /** Linear audio fade out (seconds, applied to the clip end) */
  fadeOut?: { duration: number };
}

/**
 * An overlay image with absolute timeline positioning.
 * Rendered on top of the video frame with position, scale, and opacity.
 */
export interface SceneOverlay {
  /** Type discriminator */
  type: 'overlay';
  /** Signed URL to the overlay image (PNG with transparency) */
  url: string;
  /** Overlay category (e.g., "sparkles", "frames") */
  category: string;
  /** Start time in seconds (absolute timeline time) */
  startTime: number;
  /** End time in seconds (absolute timeline time) */
  endTime: number;
  /** Duration in seconds */
  duration: number;
  /** Position X as fraction of frame width (0.0 = left, 1.0 = right) */
  positionX: number;
  /** Position Y as fraction of frame height (0.0 = top, 1.0 = bottom) */
  positionY: number;
  /** Scale factor (0.1 - 3.0) */
  scale: number;
  /** Opacity (0.0 - 1.0) */
  opacity: number;
  /** Optional animation data (camera motion, transitions, emphasis) */
  animation?: {
    startPosition: { x: number; y: number };
    startScale: number;
    endPosition: { x: number; y: number };
    endScale: number;
    preset: string;
    easing: string;
    entryTransition?: { type: string; duration: number };
    exitTransition?: { type: string; duration: number };
    emphasis?: { type: string; intensity: number; speed: number };
  };
}

/**
 * A text overlay with absolute timeline positioning and full styling.
 * Rendered on top of the video frame as styled text (intros, titles, captions).
 */
export interface SceneTextOverlay {
  /** Type discriminator */
  type: 'text-overlay';
  /** Text content (supports multiline via \n) */
  text: string;
  /** Start time in seconds (absolute timeline time) */
  startTime: number;
  /** End time in seconds (absolute timeline time) */
  endTime: number;
  /** Duration in seconds */
  duration: number;
  /** Font family name */
  fontFamily: string;
  /** Font size in pixels */
  fontSize: number;
  /** Font weight */
  fontWeight: 'normal' | 'bold';
  /** Font style */
  fontStyle: 'normal' | 'italic';
  /** Text alignment */
  textAlign: 'left' | 'center' | 'right';
  /** Line height multiplier */
  lineHeight: number;
  /** Letter spacing in pixels */
  letterSpacing: number;
  /** Text color (hex) */
  textColor: string;
  /** Background color (hex) */
  backgroundColor: string;
  /** Whether background is enabled */
  backgroundEnabled: boolean;
  /** Background padding in pixels */
  backgroundPadding: number;
  /** Background border radius in pixels */
  backgroundBorderRadius: number;
  /** Whether text shadow is enabled */
  textShadowEnabled: boolean;
  /** Text shadow color */
  textShadowColor: string;
  /** Text shadow blur */
  textShadowBlur: number;
  /** Text shadow X offset */
  textShadowOffsetX: number;
  /** Text shadow Y offset */
  textShadowOffsetY: number;
  /** Position X as fraction (0.0-1.0) */
  positionX: number;
  /** Position Y as fraction (0.0-1.0) */
  positionY: number;
  /** Scale factor */
  scale: number;
  /** Opacity (0.0-1.0) */
  opacity: number;
  /** Optional entry transition */
  entryTransition?: { type: string; duration: number };
  /** Optional exit transition */
  exitTransition?: { type: string; duration: number };
}

/**
 * A background music audio clip with absolute timeline positioning.
 */
export interface SceneMusic {
  /** Type discriminator */
  type: 'music';
  /** Signed URL to the music audio file */
  url: string;
  /** Music category (e.g., cinematic, ambient) */
  category: string;
  /** Start time in seconds (absolute timeline time) */
  startTime: number;
  /** End time in seconds (absolute timeline time) */
  endTime: number;
  /** Duration in seconds */
  duration: number;
  /** Volume level (0.0 - 1.0) */
  volume: number;
  /** Playback speed (0.5 - 2.0, default: 1.0) */
  playbackRate: number;
  /** Offset into source audio in seconds (start-trim from left handle, default: 0) */
  sourceOffset?: number;
  /**
   * GDrive media reference for user-uploaded music. Required so server-side
   * rendering can resolve a fetchable URL (`buildSignedInternalProxyUrl`)
   * when the client-side `url` is a session-scoped blob: URL.
   */
  mediaRef?: import('@/lib/storage/mediaRef.types').MediaRef;
  /** Linear audio fade in (seconds, applied to the clip start) */
  fadeIn?: { duration: number };
  /** Linear audio fade out (seconds, applied to the clip end) */
  fadeOut?: { duration: number };
}

/**
 * Union type for items that can be rendered in a scene.
 */
export type SceneItem = SceneImage | SceneVideo;

export interface StoryScene {
  id: string;
  /** Resolved image URL (blob: in Preview, signed internal-proxy on Server). */
  imageUrl: string;
  /** Source-of-truth for the scene-level image — see `SceneImage.mediaRef`. */
  imageMediaRef?: import('@/lib/storage/mediaRef.types').MediaRef;
  /** Resolved audio URL (blob: in Preview, signed internal-proxy on Server). */
  audioUrl: string;
  /** Source-of-truth for the scene-level audio. */
  audioMediaRef?: import('@/lib/storage/mediaRef.types').MediaRef;
  text: string;
  durationInSeconds: number;
  /** Multiple items (images or videos) with timing for this scene (if available) */
  images?: SceneImage[]; // Kept for backward compatibility
  /** All items (images and videos) in chronological order */
  items?: SceneItem[];
  /** Audio segments for this scene (if edited in Timeline Editor) */
  audioSegments?: Array<{
    id: string;
    sourceStart: number;
    sourceEnd: number;
    timelineStart: number;
    timelineEnd: number;
    playbackRate: number;
  }>;
}

export type VideoFormat = '16:9' | '9:16';

export interface VideoFormatConfig {
  width: number;
  height: number;
  label: string;
}

export const VIDEO_FORMATS: Record<VideoFormat, VideoFormatConfig> = {
  '16:9': { width: 1920, height: 1080, label: 'Landscape (16:9)' },
  '9:16': { width: 1080, height: 1920, label: 'Vertical (9:16)' },
};

export const FPS = 30;
export const TRANSITION_DURATION_FRAMES = 15; // 0.5s at 30fps
/** Silent pause after each scene's audio ends (seconds) */
export const SCENE_END_PAUSE_SECONDS = 0;

// ============================================================================
// Watermark Types
// ============================================================================

export type WatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface WatermarkTextSettings {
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
}

export interface WatermarkLogoSettings {
  dataUrl: string;
  scale: number;
  opacity: number;
}

export interface WatermarkConfig {
  enabled: boolean;
  mode: 'text' | 'logo';
  startOffsetSeconds: number;
  endOffsetSeconds: number;
  position: WatermarkPosition;
  offsetX: number;
  offsetY: number;
  textSettings: WatermarkTextSettings;
  logoSettings: WatermarkLogoSettings;
}

// ============================================================================
// Karaoke Subtitles Types
// ============================================================================

export interface KaraokeConfig {
  enabled: boolean;
  /** Active word highlight color (e.g. '#FFFF00') */
  highlightColor: string;
  /** Inactive word text color */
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
  /** Vertical position (0.0 = top, 1.0 = bottom) */
  positionY: number;
  scale: number;
  /**
   * Word timestamps per section (sectionId → timestamps).
   * Never persisted to book_data — injected at runtime from cnt_book_sections (KAR02).
   * Optional: absent when styling-only config is loaded from book_data.
   */
  sectionTimestamps?: Record<string, Array<{ word: string; start: number; end: number }>>;
}

// ============================================================================
// Section Audio Track (unified timeline)
// ============================================================================

/**
 * Audio track for a single section, with segments positioned at absolute timeline times.
 * Used by the unified-scene approach: section audio is rendered globally (like SFX/Music)
 * rather than per-scene, because sections no longer map 1:1 to scenes.
 */
export interface SectionAudioTrack {
  sectionId: string;
  /** Resolved audio URL (blob: in Preview, signed internal-proxy on Server). */
  audioUrl: string;
  /**
   * Source-of-truth media reference. Server rendering resolves `audioUrl`
   * from `audioMediaRef.fileId` → signed internal-proxy URL. Client
   * Preview resolves to a blob URL via the shared blob cache.
   */
  audioMediaRef?: import('@/lib/storage/mediaRef.types').MediaRef;
  segments: Array<{
    id: string;
    sourceStart: number;
    sourceEnd: number;
    /** Absolute timeline position (section offset applied) */
    timelineStart: number;
    /** Absolute timeline position (section offset applied) */
    timelineEnd: number;
    playbackRate: number;
    volume?: number;
    /** Linear audio fade in (seconds, applied to the clip start) */
    fadeIn?: { duration: number };
    /** Linear audio fade out (seconds, applied to the clip end) */
    fadeOut?: { duration: number };
  }>;
}

// ============================================================================
// Story Video Props
// ============================================================================

export interface StoryVideoProps {
  scenes: StoryScene[];
  /** Global SFX tracks (not tied to specific scenes) */
  sfxTracks?: SceneSFX[];
  /** Global background music tracks (not tied to specific scenes) */
  musicTracks?: SceneMusic[];
  /** Global overlay image tracks (not tied to specific scenes) */
  overlayTracks?: SceneOverlay[];
  /** Global text overlay tracks (not tied to specific scenes) */
  textOverlayTracks?: SceneTextOverlay[];
  /** Section audio tracks — audio rendered globally with absolute timeline positions */
  sectionAudioTracks?: SectionAudioTrack[];
  /** Global watermark (rendered on top of everything for the entire duration minus offsets) */
  watermark?: WatermarkConfig;
  /** Karaoke subtitle config (word-by-word highlighting synced to audio) */
  karaokeConfig?: KaraokeConfig;
}
