/**
 * Clip Registry Configuration
 *
 * Defines clip type configurations, renderers, and editors for the Timeline Editor.
 * Follows the Strategy Pattern for polymorphic clip handling.
 *
 * @since Timeline Video Editor Feature v2.0 (Video Clip Support)
 */

import type { ClipType, TimelineClip, ImageTimelineClip, VideoTimelineClip, SFXTimelineClip, MusicTimelineClip, OverlayTimelineClip, TextOverlayTimelineClip } from '../TimelineEditor.types';
import { isImageClip, isVideoClip, isSFXClip, isMusicClip, isOverlayClip, isTextOverlayClip } from '../TimelineEditor.types';

// ============================================================================
// Clip Type Configuration
// ============================================================================

/**
 * Configuration for a clip type.
 */
export interface ClipTypeConfig {
  /** Unique identifier for the clip type */
  type: ClipType;
  /** Display label */
  label: string;
  /** Short description */
  description: string;
  /** Icon name (Lucide icon) */
  icon: string;
  /** Accent color for UI elements */
  accentColor: string;
  /** Whether this clip type supports Ken-Burns animation */
  supportsKenBurns: boolean;
  /** Whether this clip type has its own audio */
  hasAudio: boolean;
  /** Whether this clip type can be trimmed */
  canTrim: boolean;
  /** Minimum duration in seconds */
  minDuration: number;
}

/**
 * Registry of all clip type configurations.
 */
export const CLIP_TYPE_CONFIG: Record<ClipType, ClipTypeConfig> = {
  image: {
    type: 'image',
    label: 'Image',
    description: 'Static image with Ken-Burns animation',
    icon: 'Image',
    accentColor: 'accent-violet',
    supportsKenBurns: true,
    hasAudio: false,
    canTrim: false,
    minDuration: 0.5,
  },
  video: {
    type: 'video',
    label: 'Video',
    description: 'AI-generated video clip',
    icon: 'Video',
    accentColor: 'accent-mint',
    supportsKenBurns: false,
    hasAudio: true,
    canTrim: true,
    minDuration: 1.0,
  },
  sfx: {
    type: 'sfx',
    label: 'Sound Effect',
    description: 'Audio clip for sound effects',
    icon: 'Volume2',
    accentColor: 'accent-mint',
    supportsKenBurns: false,
    hasAudio: true,
    canTrim: true,
    minDuration: 0.1,
  },
  music: {
    type: 'music',
    label: 'Background Music',
    description: 'Audio clip for background music',
    icon: 'Music',
    accentColor: 'accent-violet',
    supportsKenBurns: false,
    hasAudio: true,
    canTrim: true,
    minDuration: 0.5,
  },
  overlay: {
    type: 'overlay',
    label: 'Overlay',
    description: 'Transparent image overlay (sticker, effect)',
    icon: 'Layers',
    accentColor: 'accent-amber',
    supportsKenBurns: false,
    hasAudio: false,
    canTrim: false,
    minDuration: 0.5,
  },
  'text-overlay': {
    type: 'text-overlay',
    label: 'Text Overlay',
    description: 'Styled text overlay (title, intro, caption)',
    icon: 'Type',
    accentColor: 'accent-cyan',
    supportsKenBurns: false,
    hasAudio: false,
    canTrim: false,
    minDuration: 0.5,
  },
};

// ============================================================================
// Default Settings
// ============================================================================

/**
 * Default video clip settings.
 */
export const DEFAULT_VIDEO_SETTINGS = {
  trimStart: 0,
  trimEnd: 0, // Will be set to originalDuration when created
  volume: 1.0,
  muted: false,
  playbackRate: 1.0,
} as const;

/**
 * Get default video settings for a given original duration.
 */
export function getDefaultVideoSettings(originalDuration: number) {
  return {
    originalDuration,
    trimStart: 0,
    trimEnd: originalDuration,
    volume: 1.0,
    muted: false,
    playbackRate: 1.0,
  };
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get the configuration for a clip type.
 */
export function getClipTypeConfig(type: ClipType): ClipTypeConfig {
  return CLIP_TYPE_CONFIG[type];
}

/**
 * Get the configuration for a specific clip.
 */
export function getClipConfig(clip: TimelineClip): ClipTypeConfig {
  return CLIP_TYPE_CONFIG[clip.type];
}

/**
 * Get the minimum duration for a clip type.
 */
export function getMinDuration(clip: TimelineClip): number {
  return getClipConfig(clip).minDuration;
}

/**
 * Check if a clip supports Ken-Burns animation.
 */
export function supportsKenBurns(clip: TimelineClip): boolean {
  return getClipConfig(clip).supportsKenBurns;
}

/**
 * Check if a clip has audio.
 */
export function clipHasAudio(clip: TimelineClip): boolean {
  return getClipConfig(clip).hasAudio;
}

/**
 * Check if a clip can be trimmed.
 */
export function canTrimClip(clip: TimelineClip): boolean {
  return getClipConfig(clip).canTrim;
}

/**
 * Get the accent color class for a clip type.
 */
export function getClipAccentColor(clip: TimelineClip): string {
  return getClipConfig(clip).accentColor;
}

/**
 * Get the icon name for a clip type.
 */
export function getClipIcon(clip: TimelineClip): string {
  return getClipConfig(clip).icon;
}

// ============================================================================
// Editor Type Mapping
// ============================================================================

/**
 * Editor types corresponding to clip types.
 */
export type ClipEditorType = 'animation' | 'video' | 'audio' | 'overlay' | 'text-overlay';

/**
 * Get the editor type for a clip.
 */
export function getClipEditorType(clip: TimelineClip): ClipEditorType | null {
  if (isImageClip(clip)) {
    return 'animation';
  }
  if (isVideoClip(clip)) {
    return 'video';
  }
  if (isSFXClip(clip) || isMusicClip(clip)) {
    return 'audio';
  }
  if (isOverlayClip(clip)) {
    return 'overlay';
  }
  if (isTextOverlayClip(clip)) {
    return 'text-overlay';
  }
  // Fallback (should never happen with proper typing)
  return 'animation';
}

// ============================================================================
// Re-export type guards for convenience
// ============================================================================

export { isImageClip, isVideoClip, isSFXClip, isMusicClip, isOverlayClip, isTextOverlayClip };
