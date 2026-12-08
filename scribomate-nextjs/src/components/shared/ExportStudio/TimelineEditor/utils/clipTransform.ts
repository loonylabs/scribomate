/**
 * Clip Transformation Utilities
 *
 * Transforms MomentLayout data into Timeline Clips for the Clip Track.
 * Story 2: Image Track data transformation.
 * Story 6: Extended to support video clips via discriminated union.
 */

import type { MomentLayout } from '@/shared/types/tti.types';
import type { SectionMoment, SectionIllustration } from '@/shared/types/tti.moment.types';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type { VideoAnimationType } from '@/shared/types/tti.animation.types';
import type { MomentVideo } from '@/lib/ttv/types';
import type {
  TimelineClip,
  ImageTimelineClip,
  VideoTimelineClip,
  ClipAnimation,
  VideoClipSettings,
  AnimationPreset,
  EasingType,
} from '../TimelineEditor.types';
import { getDefaultVideoSettings } from '../config/clipRegistry';

// ============================================================================
// Types for transformation input
// ============================================================================

export interface TransformInput {
  /** The moment layout settings */
  momentLayout: MomentLayout;
  /** Section data keyed by sectionId */
  sections: Record<string, SectionIllustration>;
  /** TTS durations per section in seconds */
  ttsDurations: Record<string, number>;
  /** Order of sections (array of sectionIds in display order) */
  sectionOrder: string[];
}

// ============================================================================
// Animation Preset Mapping
// ============================================================================

/**
 * Map VideoAnimationType to Timeline AnimationPreset
 */
function mapAnimationType(type: VideoAnimationType | undefined): AnimationPreset {
  switch (type) {
    case 'ken-burns':
      return 'ken-burns';
    case 'static':
      return 'static';
    case 'zoom-in':
      return 'zoom-in';
    case 'zoom-out':
      return 'zoom-out';
    case 'pan-left':
      return 'pan-left';
    case 'pan-right':
      return 'pan-right';
    case 'pan-up':
      return 'pan-up';
    case 'pan-down':
      return 'pan-down';
    default:
      return 'ken-burns'; // Default fallback
  }
}

/**
 * Get default animation values for a preset
 */
function getDefaultAnimation(preset: AnimationPreset = 'ken-burns'): ClipAnimation {
  const defaults: Record<AnimationPreset, Omit<ClipAnimation, 'preset'>> = {
    'ken-burns': {
      startPosition: { x: -0.1, y: -0.1 },
      endPosition: { x: 0.1, y: 0.1 },
      startScale: 1.0,
      endScale: 1.3,
      easing: 'linear',
      entryTransition: { type: 'fade-black', duration: 0.5 },
      exitTransition: { type: 'fade-black', duration: 0.5 },
    },
    static: {
      startPosition: { x: 0, y: 0 },
      endPosition: { x: 0, y: 0 },
      startScale: 1.0,
      endScale: 1.0,
      easing: 'linear',
    },
    'zoom-in': {
      startPosition: { x: 0, y: 0 },
      endPosition: { x: 0, y: 0 },
      startScale: 1.0,
      endScale: 1.3,
      easing: 'ease-in',
    },
    'zoom-out': {
      startPosition: { x: 0, y: 0 },
      endPosition: { x: 0, y: 0 },
      startScale: 1.3,
      endScale: 1.0,
      easing: 'ease-out',
    },
    'pan-left': {
      startPosition: { x: 0.3, y: 0 },
      endPosition: { x: -0.3, y: 0 },
      startScale: 1.05,
      endScale: 1.05,
      easing: 'linear',
    },
    'pan-right': {
      startPosition: { x: -0.3, y: 0 },
      endPosition: { x: 0.3, y: 0 },
      startScale: 1.05,
      endScale: 1.05,
      easing: 'linear',
    },
    'pan-up': {
      startPosition: { x: 0, y: 0.3 },
      endPosition: { x: 0, y: -0.3 },
      startScale: 1.05,
      endScale: 1.05,
      easing: 'linear',
    },
    'pan-down': {
      startPosition: { x: 0, y: -0.3 },
      endPosition: { x: 0, y: 0.3 },
      startScale: 1.05,
      endScale: 1.05,
      easing: 'linear',
    },
    'zoom-in-pan-right': {
      startPosition: { x: -0.2, y: 0 },
      endPosition: { x: 0.2, y: 0 },
      startScale: 1.0,
      endScale: 1.2,
      easing: 'ease-in-out',
    },
    'zoom-out-pan-left': {
      startPosition: { x: 0.2, y: 0 },
      endPosition: { x: -0.2, y: 0 },
      startScale: 1.2,
      endScale: 1.0,
      easing: 'ease-in-out',
    },
    custom: {
      startPosition: { x: 0, y: 0 },
      endPosition: { x: 0, y: 0 },
      startScale: 1.0,
      endScale: 1.15,
      easing: 'ease-in-out',
    },
  };

  return {
    ...defaults[preset],
    preset,
  };
}

// ============================================================================
// Main Transformation Function
// ============================================================================

/**
 * Transforms MomentLayout data into Timeline Clips (image clips).
 *
 * Logic:
 * - For each section with TTS: Images are distributed proportionally across the duration
 * - If MomentPlacement.effects exists: Animation is applied from existing settings
 * - Otherwise: Default animation (ken-burns) is used
 *
 * @param input - Transformation input containing layout, sections, and durations
 * @returns Array of ImageTimelineClips sorted by startTime
 */
export function momentLayoutToClips(input: TransformInput): ImageTimelineClip[] {
  const { momentLayout, sections, ttsDurations, sectionOrder } = input;
  const clips: ImageTimelineClip[] = [];
  let currentTime = 0;

  // Process sections in order
  for (const sectionId of sectionOrder) {
    let selectedMomentIds = momentLayout.selectedMoments[sectionId] || [];
    const sectionData = sections[sectionId];
    const sectionDuration = ttsDurations[sectionId] || 10; // Fallback to 10 seconds

    // AUTO-INITIALIZE FALLBACK: If no moments selected but moments exist, auto-select all with images
    // This ensures clips are generated even if selectedMoments is empty (which should be the default)
    if (selectedMomentIds.length === 0 && sectionData?.moments) {
      selectedMomentIds = sectionData.moments
        .filter(m => m.image?.imageUrl)
        .map(m => m.id);
    }

    // Skip if no section data or still no moments after auto-selection
    if (!sectionData?.moments || selectedMomentIds.length === 0) {
      currentTime += sectionDuration;
      continue;
    }

    // Calculate duration per moment
    const durationPerMoment = sectionDuration / selectedMomentIds.length;

    // Create clips for each selected moment
    for (let i = 0; i < selectedMomentIds.length; i++) {
      const momentId = selectedMomentIds[i];
      const moment = sectionData.moments.find((m) => m.id === momentId);

      // Skip if moment not found or has no image
      if (!moment || !moment.image) {
        continue;
      }

      // Get existing placement/effects if any
      const placement = momentLayout.momentPlacements?.[momentId];
      const effects = placement?.effects?.[0];

      // Build animation from effects or use default
      const animationPreset = mapAnimationType(effects?.animationType);
      const baseAnimation = getDefaultAnimation(animationPreset);

      // Apply fade effects if present (mapped to new transition system)
      const animation: ClipAnimation = {
        ...baseAnimation,
        entryTransition: effects?.fadeIn?.enabled
          ? { type: 'fade-black', duration: effects.fadeIn.durationSeconds }
          : undefined,
        exitTransition: effects?.fadeOut?.enabled
          ? { type: 'fade-black', duration: effects.fadeOut.durationSeconds }
          : undefined,
      };

      const startTime = currentTime + i * durationPerMoment;
      const endTime = startTime + durationPerMoment;

      const clip: ImageTimelineClip = {
        type: 'image',
        id: `${sectionId}-${momentId}`,
        momentId,
        sectionId,
        startTime,
        endTime,
        duration: durationPerMoment,
        imageUrl: moment.image.imageUrl,
        title: moment.title,
        animation,
      };

      clips.push(clip);
    }

    currentTime += sectionDuration;
  }

  return clips;
}

/**
 * Creates a new image clip from a moment without existing timeline data.
 * Used when adding a new moment to the timeline.
 *
 * @param moment - The section moment to create a clip from
 * @param sectionId - The section ID
 * @param startTime - Start time on the timeline
 * @param duration - Duration of the clip
 * @returns A new ImageTimelineClip or null if moment has no image
 */
export function createClipFromMoment(
  moment: SectionMoment,
  sectionId: string,
  startTime: number,
  duration: number
): ImageTimelineClip | null {
  if (!moment.image) {
    return null;
  }

  return {
    type: 'image',
    id: `${sectionId}-${moment.id}`,
    momentId: moment.id,
    sectionId,
    startTime,
    endTime: startTime + duration,
    duration,
    imageUrl: moment.image.imageUrl,
    title: moment.title,
    animation: getDefaultAnimation('ken-burns'),
  };
}

/**
 * Creates a new video clip from a moment video.
 * Used when adding a video to the timeline.
 *
 * @param momentVideo - The moment video data
 * @param momentId - The moment ID
 * @param sectionId - The section ID
 * @param title - Display title
 * @param startTime - Start time on the timeline
 * @param thumbnailUrl - Optional thumbnail URL (e.g., first frame)
 * @returns A new VideoTimelineClip
 */
export function createVideoClipFromMoment(
  momentVideo: MomentVideo,
  momentId: string,
  sectionId: string,
  title: string,
  startTime: number,
  thumbnailUrl?: string
): VideoTimelineClip {
  const originalDuration = momentVideo.durationSeconds;
  const duration = originalDuration; // Video plays at original speed by default

  return {
    type: 'video',
    id: `${sectionId}-${momentId}-video`,
    momentId,
    sectionId,
    startTime,
    endTime: startTime + duration,
    duration,
    videoUrl: momentVideo.videoUrl,
    thumbnailUrl,
    title,
    videoSettings: getDefaultVideoSettings(originalDuration),
  };
}

/**
 * Creates a video clip with custom settings.
 * Used for more control over video clip creation.
 *
 * @param options - Video clip creation options
 * @returns A new VideoTimelineClip
 */
export function createVideoClip(options: {
  videoUrl: string;
  momentId: string;
  sectionId: string;
  title: string;
  startTime: number;
  originalDuration: number;
  thumbnailUrl?: string;
  trimStart?: number;
  trimEnd?: number;
  gdriveFileId?: string;
}): VideoTimelineClip {
  const {
    videoUrl,
    momentId,
    sectionId,
    title,
    startTime,
    originalDuration,
    thumbnailUrl,
    trimStart = 0,
    trimEnd = originalDuration,
    gdriveFileId,
  } = options;

  // Calculate timeline duration based on trim settings
  const effectiveDuration = trimEnd - trimStart;

  const videoSettings: VideoClipSettings = {
    originalDuration,
    trimStart,
    trimEnd,
    volume: 1.0,
    muted: false,
    playbackRate: 1.0,
  };

  return {
    type: 'video',
    id: `${sectionId}-${momentId}-video-${Date.now()}`,
    momentId,
    sectionId,
    startTime,
    endTime: startTime + effectiveDuration,
    duration: effectiveDuration,
    videoUrl,
    thumbnailUrl,
    title,
    videoSettings,
    ...(gdriveFileId ? { gdriveFileId } : {}),
  };
}

/**
 * Calculates the total duration of all clips.
 *
 * @param clips - Array of timeline clips
 * @returns Total duration in seconds
 */
export function calculateTotalDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0;

  const lastClip = clips.reduce((latest, clip) =>
    clip.endTime > latest.endTime ? clip : latest
  );

  return lastClip.endTime;
}

/**
 * Validates that clips don't have gaps (used for debugging/testing).
 *
 * @param clips - Array of timeline clips (must be sorted by startTime)
 * @returns Array of gap descriptions, empty if no gaps
 */
export function findClipGaps(clips: TimelineClip[]): Array<{ start: number; end: number }> {
  const gaps: Array<{ start: number; end: number }> = [];
  const sorted = [...clips].sort((a, b) => a.startTime - b.startTime);

  for (let i = 0; i < sorted.length - 1; i++) {
    const currentEnd = sorted[i].endTime;
    const nextStart = sorted[i + 1].startTime;

    // Allow small gaps due to floating point precision (< 0.01s)
    if (nextStart - currentEnd > 0.01) {
      gaps.push({ start: currentEnd, end: nextStart });
    }
  }

  return gaps;
}
