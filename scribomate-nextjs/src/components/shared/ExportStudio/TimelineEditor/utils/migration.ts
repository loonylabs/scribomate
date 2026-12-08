/**
 * Migration Utility for Timeline Data
 *
 * Handles conversion from old MomentLayout format to new TimelineLayoutData.
 * Also provides conversion between runtime types and persistence types.
 *
 * @since Timeline Video Editor Feature v1.0 (Story 5)
 */

import type { MomentLayout } from '@/shared/types/tti.types';
import type {
  TimelineLayoutData,
  TimelineClipData,
  ClipAnimationData,
} from '@/shared/types/tti.animation.types';
import type { SectionIllustration, SectionMoment } from '@/shared/types/tti.moment.types';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type {
  TimelineClip,
  ImageTimelineClip,
  VideoTimelineClip,
  SFXTimelineClip,
  MusicTimelineClip,
  OverlayTimelineClip,
  TextOverlayTimelineClip,
  ClipAnimation,
  EmphasisType,
  ClipTransition,
  AudioSegment,
  AudioEditData,
} from '../TimelineEditor.types';
import { isImageClip, isVideoClip, isSFXClip, isMusicClip, isOverlayClip, isTextOverlayClip } from '../TimelineEditor.types';
import type { ImageTransitionType } from '../config/transitionRegistry';

/** Current schema version for timeline data */
export const TIMELINE_SCHEMA_VERSION = 1;

/** Default animation when no animation is specified */
const DEFAULT_ANIMATION: ClipAnimationData = {
  startPosition: { x: -0.1, y: -0.1 },
  endPosition: { x: 0.1, y: 0.1 },
  startScale: 1.0,
  endScale: 1.3,
  preset: 'ken-burns',
  easing: 'linear',
  entryTransition: { type: 'fade-black', duration: 0.5 },
  exitTransition: { type: 'fade-black', duration: 0.5 },
};

// ============================================================================
// Migration: Old Format → New Timeline Format
// ============================================================================

interface MigrationInput {
  /** Existing moment layout (may or may not have timeline data) */
  momentLayout: MomentLayout;
  /** Section illustrations keyed by sectionId */
  sections: Record<string, SectionIllustration | { moments?: SectionMoment[] }>;
  /** TTS durations per section in seconds */
  ttsDurations: Record<string, number>;
}

/**
 * Migrates old MomentLayout data to the new TimelineLayoutData format.
 * If timeline data already exists and is current version, returns it as-is.
 *
 * @param input Migration input data
 * @returns TimelineLayoutData ready for use
 */
export function migrateToTimelineFormat(input: MigrationInput): TimelineLayoutData {
  const { momentLayout, sections, ttsDurations } = input;

  // If already has current version timeline data, return it
  if (momentLayout.timeline && momentLayout.timeline.version >= TIMELINE_SCHEMA_VERSION) {
    return momentLayout.timeline;
  }

  // Generate clips from existing moment data
  const clips = generateClipsFromMoments(momentLayout, sections, ttsDurations);

  return {
    clips,
    audioEdits: {},
    transitions: [],
    version: TIMELINE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Generates timeline clips from existing moment layout data.
 */
function generateClipsFromMoments(
  momentLayout: MomentLayout,
  sections: Record<string, SectionIllustration | { moments?: SectionMoment[] }>,
  ttsDurations: Record<string, number>
): TimelineClipData[] {
  const clips: TimelineClipData[] = [];
  let currentTime = 0;

  // Process sections in order
  const sectionIds = Object.keys(momentLayout.selectedMoments || {});

  for (const sectionId of sectionIds) {
    const selectedMomentIds = momentLayout.selectedMoments[sectionId] || [];
    const sectionData = sections[sectionId];
    const sectionDuration = ttsDurations[sectionId] || 10; // Fallback to 10 seconds

    // Get moments array (handle both new and legacy formats)
    let moments: SectionMoment[] = [];
    if (sectionData) {
      // Type guard check for SectionIllustration
      if (isSectionIllustration(sectionData as Parameters<typeof isSectionIllustration>[0])) {
        moments = (sectionData as SectionIllustration).moments;
      } else if ('moments' in sectionData && Array.isArray(sectionData.moments)) {
        moments = sectionData.moments as SectionMoment[];
      }
    }

    if (selectedMomentIds.length === 0 || moments.length === 0) {
      currentTime += sectionDuration;
      continue;
    }

    // Calculate duration per moment
    const durationPerMoment = sectionDuration / selectedMomentIds.length;

    for (let i = 0; i < selectedMomentIds.length; i++) {
      const momentId = selectedMomentIds[i];
      const moment = moments.find((m) => m.id === momentId);

      if (!moment || !moment.image?.imageUrl) continue;

      // Check for existing animation settings from MomentPlacement
      const placement = momentLayout.momentPlacements?.[momentId];
      const existingEffect = placement?.effects?.[0];

      // Build animation from existing effect or use default
      const animation: ClipAnimationData = existingEffect
        ? {
            startPosition: DEFAULT_ANIMATION.startPosition,
            endPosition: DEFAULT_ANIMATION.endPosition,
            startScale: DEFAULT_ANIMATION.startScale,
            endScale: DEFAULT_ANIMATION.endScale,
            preset: existingEffect.animationType || 'ken-burns',
            easing: 'ease-in-out',
            fadeIn: existingEffect.fadeIn?.enabled
              ? { duration: existingEffect.fadeIn.durationSeconds }
              : undefined,
            fadeOut: existingEffect.fadeOut?.enabled
              ? { duration: existingEffect.fadeOut.durationSeconds }
              : undefined,
          }
        : { ...DEFAULT_ANIMATION };

      const startTime = currentTime + i * durationPerMoment;
      const endTime = currentTime + (i + 1) * durationPerMoment;

      clips.push({
        id: `${sectionId}-${momentId}`,
        momentId,
        sectionId,
        startTime,
        endTime,
        animation,
      });
    }

    currentTime += sectionDuration;
  }

  return clips;
}

// ============================================================================
// Storage Path Extraction (for signed/public URL → path)
// ============================================================================

/**
 * Extracts storage bucket and path from a Supabase storage URL.
 * Handles both signed URLs and legacy public URLs.
 *
 * Signed:  /storage/v1/object/sign/{bucket}/{path}?token=...
 * Public:  /storage/v1/object/public/{bucket}/{path}
 */
export function extractStoragePath(url: string | undefined): { bucket: string; path: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'https://placeholder.local');
    // Signed URL pattern
    const signedMatch = parsed.pathname.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
    if (signedMatch) return { bucket: decodeURIComponent(signedMatch[1]), path: decodeURIComponent(signedMatch[2]) };
    // Public URL pattern
    const publicMatch = parsed.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    if (publicMatch) return { bucket: decodeURIComponent(publicMatch[1]), path: decodeURIComponent(publicMatch[2]) };
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// Runtime ↔ Persistence Type Conversion
// ============================================================================

/**
 * Converts runtime TimelineClip to persistence format.
 * Handles image, video, and SFX clips.
 */
export function clipToData(clip: TimelineClip): TimelineClipData {
  // Handle SFX clips
  if (isSFXClip(clip)) {
    const sfxClip = clip as SFXTimelineClip;
    const sfxPath = extractStoragePath(sfxClip.sfxUrl)?.path;
    return {
      id: clip.id,
      momentId: '',
      sectionId: '',
      startTime: clip.startTime,
      endTime: clip.endTime,
      animation: {
        ...DEFAULT_ANIMATION,
        // Persist fade settings so they survive save/load cycles.
        // dataToSFXClip reads these back from animation.fadeIn/fadeOut.
        fadeIn: sfxClip.fadeIn ? { duration: sfxClip.fadeIn.duration } : undefined,
        fadeOut: sfxClip.fadeOut ? { duration: sfxClip.fadeOut.duration } : undefined,
      },
      type: 'sfx' as const,
      title: sfxClip.title,
      // For user-uploaded SFX (blob: URL), suppress sfxUrl and persist
      // gdriveFileId only — the blob URL is session-scoped and dead on reload.
      // Stock SFX from Supabase public buckets persist as before.
      sfxUrl: sfxClip.gdriveFileId ? undefined : sfxClip.sfxUrl,
      sfxGdriveFileId: sfxClip.gdriveFileId,
      sfxPath,
      category: sfxClip.category,
      sfxVolume: sfxClip.volume,
      sfxPlaybackRate: sfxClip.playbackRate,
      sfxSourceOffset: sfxClip.sourceOffset,
    };
  }

  // Handle Music clips
  if (isMusicClip(clip)) {
    const musicClip = clip as MusicTimelineClip;
    const musicPath = extractStoragePath(musicClip.musicUrl)?.path;
    return {
      id: clip.id,
      momentId: '',
      sectionId: '',
      startTime: clip.startTime,
      endTime: clip.endTime,
      animation: {
        ...DEFAULT_ANIMATION,
        // Persist fade settings so they survive save/load cycles.
        // dataToMusicClip reads these back from animation.fadeIn/fadeOut.
        fadeIn: musicClip.fadeIn ? { duration: musicClip.fadeIn.duration } : undefined,
        fadeOut: musicClip.fadeOut ? { duration: musicClip.fadeOut.duration } : undefined,
      },
      type: 'music' as const,
      title: musicClip.title,
      // For user-uploaded music (blob: URL), suppress musicUrl and persist
      // gdriveFileId only — the blob URL is session-scoped and dead on reload.
      // Stock music from Supabase public buckets persists as before.
      musicUrl: musicClip.gdriveFileId ? undefined : musicClip.musicUrl,
      musicGdriveFileId: musicClip.gdriveFileId,
      musicPath,
      category: musicClip.category,
      musicVolume: musicClip.volume,
      musicPlaybackRate: musicClip.playbackRate,
      musicSourceOffset: musicClip.sourceOffset,
    };
  }

  // Handle Overlay clips
  if (isOverlayClip(clip)) {
    const overlayClip = clip as OverlayTimelineClip;
    const overlayPath = extractStoragePath(overlayClip.overlayUrl)?.path;
    return {
      id: clip.id,
      momentId: '',
      sectionId: '',
      startTime: clip.startTime,
      endTime: clip.endTime,
      animation: DEFAULT_ANIMATION,
      type: 'overlay' as const,
      overlayUrl: overlayClip.overlayUrl,
      overlayPath,
      overlayCategory: overlayClip.category,
      overlayPositionX: overlayClip.positionX,
      overlayPositionY: overlayClip.positionY,
      overlayScale: overlayClip.scale,
      overlayOpacity: overlayClip.opacity,
      overlayAnimation: overlayClip.animation
        ? {
            startPosition: overlayClip.animation.startPosition,
            startScale: overlayClip.animation.startScale,
            endPosition: overlayClip.animation.endPosition,
            endScale: overlayClip.animation.endScale,
            preset: overlayClip.animation.preset,
            easing: overlayClip.animation.easing,
            entryTransition: overlayClip.animation.entryTransition
              ? { type: overlayClip.animation.entryTransition.type, duration: overlayClip.animation.entryTransition.duration }
              : undefined,
            exitTransition: overlayClip.animation.exitTransition
              ? { type: overlayClip.animation.exitTransition.type, duration: overlayClip.animation.exitTransition.duration }
              : undefined,
            emphasis: overlayClip.animation.emphasis
              ? { type: overlayClip.animation.emphasis.type, intensity: overlayClip.animation.emphasis.intensity, speed: overlayClip.animation.emphasis.speed }
              : undefined,
          }
        : undefined,
    };
  }

  // Handle Text Overlay clips
  if (isTextOverlayClip(clip)) {
    const textClip = clip as TextOverlayTimelineClip;
    return {
      id: clip.id,
      momentId: '',
      sectionId: '',
      startTime: clip.startTime,
      endTime: clip.endTime,
      animation: DEFAULT_ANIMATION,
      type: 'text-overlay' as const,
      textOverlaySettings: {
        text: textClip.text,
        fontFamily: textClip.fontFamily,
        fontSize: textClip.fontSize,
        fontWeight: textClip.fontWeight,
        fontStyle: textClip.fontStyle,
        textAlign: textClip.textAlign,
        lineHeight: textClip.lineHeight,
        letterSpacing: textClip.letterSpacing,
        textColor: textClip.textColor,
        backgroundColor: textClip.backgroundColor,
        backgroundEnabled: textClip.backgroundEnabled,
        backgroundPadding: textClip.backgroundPadding,
        backgroundBorderRadius: textClip.backgroundBorderRadius,
        textShadowEnabled: textClip.textShadowEnabled,
        textShadowColor: textClip.textShadowColor,
        textShadowBlur: textClip.textShadowBlur,
        textShadowOffsetX: textClip.textShadowOffsetX,
        textShadowOffsetY: textClip.textShadowOffsetY,
        positionX: textClip.positionX,
        positionY: textClip.positionY,
        scale: textClip.scale,
        opacity: textClip.opacity,
        entryTransition: textClip.entryTransition
          ? { type: textClip.entryTransition.type, duration: textClip.entryTransition.duration }
          : undefined,
        exitTransition: textClip.exitTransition
          ? { type: textClip.exitTransition.type, duration: textClip.exitTransition.duration }
          : undefined,
      },
    };
  }

  // Handle video clips (check explicit type OR URL pattern in imageUrl/videoUrl)
  const isVideo = isVideoClip(clip) ||
                  (clip as any).imageUrl?.toLowerCase().endsWith('.mp4') || (clip as any).imageUrl?.toLowerCase().endsWith('.webm') ||
                  (clip as any).videoUrl?.toLowerCase().endsWith('.mp4') || (clip as any).videoUrl?.toLowerCase().endsWith('.webm');

  if (isVideo) {
    const videoClip = clip as VideoTimelineClip;
    // When gdriveFileId is present, it is the canonical source of truth.
    // The proxy URL is rebuildable from the fileId on restore, so we skip
    // persisting `videoUrl` entirely. This keeps the DB row stable across
    // domain changes (NEXT_PUBLIC_APP_URL) and avoids stale URL strings.
    // For legacy clips without gdriveFileId, persist the URL as before
    // (excluding session-scoped blob URLs).
    let persistedVideoUrl: string | undefined;
    if (!videoClip.gdriveFileId) {
      persistedVideoUrl = videoClip.videoUrl?.startsWith('blob:')
        ? undefined
        : (videoClip.videoUrl || (clip as any).imageUrl);
    }
    return {
      id: clip.id,
      momentId: 'momentId' in clip ? clip.momentId : '',
      sectionId: 'sectionId' in clip ? clip.sectionId : '',
      startTime: clip.startTime,
      endTime: clip.endTime,
      animation: DEFAULT_ANIMATION, // Placeholder for schema compatibility
      type: 'video' as const,
      title: clip.title,
      videoUrl: persistedVideoUrl,
      videoGdriveFileId: videoClip.gdriveFileId,
      videoSettings: videoClip.videoSettings
        ? {
            originalDuration: videoClip.videoSettings.originalDuration,
            trimStart: videoClip.videoSettings.trimStart,
            trimEnd: videoClip.videoSettings.trimEnd,
            volume: videoClip.videoSettings.volume,
            muted: videoClip.videoSettings.muted,
            playbackRate: videoClip.videoSettings.playbackRate,
            entryTransition: videoClip.videoSettings.entryTransition
              ? { type: videoClip.videoSettings.entryTransition.type, duration: videoClip.videoSettings.entryTransition.duration }
              : undefined,
            exitTransition: videoClip.videoSettings.exitTransition
              ? { type: videoClip.videoSettings.exitTransition.type, duration: videoClip.videoSettings.exitTransition.duration }
              : undefined,
          }
        : undefined,
    };
  }

  // Handle image clips
  const imageClip = clip as ImageTimelineClip;
  const imageMode = imageClip.imageMode ?? 'live';
  return {
    id: clip.id,
    momentId: 'momentId' in clip ? clip.momentId : '',
    sectionId: 'sectionId' in clip ? clip.sectionId : '',
    startTime: clip.startTime,
    endTime: clip.endTime,
    imageMode,
    // Only persist imageUrl for static clips — live clips derive it from the moment on load
    ...(imageMode === 'static' && imageClip.imageUrl ? { imageUrl: imageClip.imageUrl } : {}),
    linkedToClipId: imageClip.linkedToClipId,
    animation: imageClip.animation
      ? {
          startPosition: imageClip.animation.startPosition,
          startScale: imageClip.animation.startScale,
          endPosition: imageClip.animation.endPosition,
          endScale: imageClip.animation.endScale,
          preset: imageClip.animation.preset,
          easing: imageClip.animation.easing,
          // Write new transition fields (no legacy fadeIn/fadeOut for image clips)
          entryTransition: imageClip.animation.entryTransition
            ? { type: imageClip.animation.entryTransition.type, duration: imageClip.animation.entryTransition.duration }
            : undefined,
          exitTransition: imageClip.animation.exitTransition
            ? { type: imageClip.animation.exitTransition.type, duration: imageClip.animation.exitTransition.duration }
            : undefined,
          emphasis: imageClip.animation.emphasis
            ? { type: imageClip.animation.emphasis.type, intensity: imageClip.animation.emphasis.intensity, speed: imageClip.animation.emphasis.speed }
            : undefined,
          matchPreviousLocked: imageClip.animation.matchPreviousLocked || undefined,
        }
      : DEFAULT_ANIMATION,
  };
}

/**
 * Converts persistence TimelineClipData back to runtime ImageTimelineClip format.
 * imageMode='live' → uses moment-derived imageUrl (follows active moment image).
 * imageMode='static' → uses stored imageUrl (stable, independent of moment changes).
 * Backward compat: old clips with imageUrl but no imageMode are treated as 'static'.
 *
 * For video clips, use dataToVideoClip instead.
 */
export function dataToClip(
  data: TimelineClipData,
  imageUrl: string,
  title: string,
  thumbnailUrl?: string
): ImageTimelineClip {
  // Resolve imageMode: explicit field wins; fall back to legacy behaviour (imageUrl present = static)
  const imageMode: 'live' | 'static' = data.imageMode ?? (data.imageUrl ? 'static' : 'live');

  // Resolve entryTransition: prefer new field, fall back to legacy fadeIn
  const entryTransition = data.animation.entryTransition
    ? { type: data.animation.entryTransition.type as ImageTransitionType, duration: data.animation.entryTransition.duration }
    : data.animation.fadeIn
      ? { type: 'fade-black' as ImageTransitionType, duration: data.animation.fadeIn.duration }
      : undefined;

  // Resolve exitTransition: prefer new field, fall back to legacy fadeOut
  const exitTransition = data.animation.exitTransition
    ? { type: data.animation.exitTransition.type as ImageTransitionType, duration: data.animation.exitTransition.duration }
    : data.animation.fadeOut
      ? { type: 'fade-black' as ImageTransitionType, duration: data.animation.fadeOut.duration }
      : undefined;

  return {
    type: 'image',
    id: data.id,
    momentId: data.momentId,
    sectionId: data.sectionId,
    startTime: data.startTime,
    endTime: data.endTime,
    duration: data.endTime - data.startTime,
    imageMode,
    // Static clips use their own stored URL; live clips always use the current moment-derived URL
    imageUrl: imageMode === 'static' ? (data.imageUrl || imageUrl) : imageUrl,
    thumbnailUrl,
    title,
    linkedToClipId: data.linkedToClipId ?? (data as unknown as Record<string, unknown>).dockedToClipId as string | undefined,
    animation: {
      startPosition: data.animation.startPosition,
      startScale: data.animation.startScale,
      endPosition: data.animation.endPosition,
      endScale: data.animation.endScale,
      preset: data.animation.preset as ClipAnimation['preset'],
      easing: data.animation.easing as ClipAnimation['easing'],
      entryTransition,
      exitTransition,
      emphasis: data.animation.emphasis
        ? { type: data.animation.emphasis.type as EmphasisType, intensity: data.animation.emphasis.intensity, speed: data.animation.emphasis.speed }
        : undefined,
      matchPreviousLocked: data.animation.matchPreviousLocked || undefined,
    },
  };
}

/**
 * Builds a relative proxy URL from a GDrive file ID. The URL is canonical
 * across the app — `useGDriveMediaBatch` resolves it to a blob URL in the
 * browser (zero Railway egress), and `resolveRenderUrl` resolves it to a
 * signed internal-proxy URL on the server (Remotion render).
 */
function buildProxyUrlFromFileId(fileId: string): string {
  return `/api/storage/proxy?id=${fileId}&provider=google_drive`;
}

/**
 * Converts persistence TimelineClipData to runtime VideoTimelineClip format.
 * Note: title and originalDuration must be populated from video data.
 *
 * The `videoUrl` parameter is the caller-provided fallback (e.g. from the
 * moment's imageUrl for legacy clips). When the persisted record carries a
 * `videoGdriveFileId` (user-uploaded videos), the proxy URL is rebuilt from
 * the fileId here — this is the single source of truth for video URL
 * restoration.
 */
export function dataToVideoClip(
  data: TimelineClipData,
  videoUrl: string,
  title: string,
  originalDuration: number,
  thumbnailUrl?: string
): VideoTimelineClip {
  // Resolve runtime URL: existing videoUrl wins (legacy persisted Proxy/Supabase URLs),
  // then rebuild from gdriveFileId (canonical for user-uploads), finally fall through
  // to the caller-provided fallback (typically empty string).
  const resolvedVideoUrl = data.videoUrl
    || (data.videoGdriveFileId ? buildProxyUrlFromFileId(data.videoGdriveFileId) : '')
    || videoUrl;

  return {
    type: 'video',
    id: data.id,
    momentId: data.momentId,
    sectionId: data.sectionId,
    startTime: data.startTime,
    endTime: data.endTime,
    duration: data.endTime - data.startTime,
    videoUrl: resolvedVideoUrl,
    thumbnailUrl,
    title,
    ...(data.videoGdriveFileId ? { gdriveFileId: data.videoGdriveFileId } : {}),
    videoSettings: data.videoSettings ? {
      originalDuration: data.videoSettings.originalDuration,
      trimStart: data.videoSettings.trimStart,
      trimEnd: data.videoSettings.trimEnd,
      volume: data.videoSettings.volume,
      muted: data.videoSettings.muted,
      playbackRate: data.videoSettings.playbackRate,
      entryTransition: (data.videoSettings as any).entryTransition
        ? { type: (data.videoSettings as any).entryTransition.type as import('../config/transitionRegistry').ImageTransitionType, duration: (data.videoSettings as any).entryTransition.duration }
        : undefined,
      exitTransition: (data.videoSettings as any).exitTransition
        ? { type: (data.videoSettings as any).exitTransition.type as import('../config/transitionRegistry').ImageTransitionType, duration: (data.videoSettings as any).exitTransition.duration }
        : undefined,
    } : {
      originalDuration,
      trimStart: 0,
      trimEnd: originalDuration,
      volume: 1.0,
      muted: false,
      playbackRate: 1.0,
    },
  };
}

/**
 * Converts persistence TimelineClipData to runtime SFXTimelineClip format.
 * Note: sfxUrl, title, and category must be populated from the clip data.
 */
export function dataToSFXClip(
  data: TimelineClipData,
  sfxUrl: string,
  title: string,
  category: string
): SFXTimelineClip {
  return {
    type: 'sfx',
    id: data.id,
    startTime: data.startTime,
    endTime: data.endTime,
    duration: data.endTime - data.startTime,
    sfxUrl,
    ...(data.sfxGdriveFileId ? { gdriveFileId: data.sfxGdriveFileId } : {}),
    title,
    category,
    volume: data.sfxVolume ?? 1.0,
    playbackRate: data.sfxPlaybackRate ?? 1.0,
    ...(data.sfxSourceOffset !== undefined ? { sourceOffset: data.sfxSourceOffset } : {}),
    fadeIn: data.animation.fadeIn
      ? { duration: data.animation.fadeIn.duration, type: 'opacity' as const }
      : undefined,
    fadeOut: data.animation.fadeOut
      ? { duration: data.animation.fadeOut.duration, type: 'opacity' as const }
      : undefined,
  };
}

/**
 * Converts persistence TimelineClipData to runtime MusicTimelineClip format.
 */
export function dataToMusicClip(
  data: TimelineClipData,
  musicUrl: string,
  title: string,
  category: string
): MusicTimelineClip {
  return {
    type: 'music',
    id: data.id,
    startTime: data.startTime,
    endTime: data.endTime,
    duration: data.endTime - data.startTime,
    musicUrl,
    ...(data.musicGdriveFileId ? { gdriveFileId: data.musicGdriveFileId } : {}),
    title,
    category,
    volume: (data as any).musicVolume ?? 0.5,
    playbackRate: (data as any).musicPlaybackRate ?? 1.0,
    ...(data.musicSourceOffset !== undefined ? { sourceOffset: data.musicSourceOffset } : {}),
    fadeIn: data.animation.fadeIn
      ? { duration: data.animation.fadeIn.duration, type: 'opacity' as const }
      : undefined,
    fadeOut: data.animation.fadeOut
      ? { duration: data.animation.fadeOut.duration, type: 'opacity' as const }
      : undefined,
  };
}

/**
 * Converts persistence TimelineClipData to runtime OverlayTimelineClip format.
 */
export function dataToOverlayClip(
  data: TimelineClipData,
  overlayUrl: string,
  title: string,
  category: string
): OverlayTimelineClip {
  // Restore overlay animation from persisted data (if present)
  const overlayAnim = data.overlayAnimation;
  const animation: ClipAnimation | undefined = overlayAnim
    ? {
        startPosition: overlayAnim.startPosition,
        startScale: overlayAnim.startScale,
        endPosition: overlayAnim.endPosition,
        endScale: overlayAnim.endScale,
        preset: overlayAnim.preset as ClipAnimation['preset'],
        easing: overlayAnim.easing as ClipAnimation['easing'],
        entryTransition: overlayAnim.entryTransition
          ? { type: overlayAnim.entryTransition.type as ImageTransitionType, duration: overlayAnim.entryTransition.duration }
          : undefined,
        exitTransition: overlayAnim.exitTransition
          ? { type: overlayAnim.exitTransition.type as ImageTransitionType, duration: overlayAnim.exitTransition.duration }
          : undefined,
        emphasis: overlayAnim.emphasis
          ? { type: overlayAnim.emphasis.type as EmphasisType, intensity: overlayAnim.emphasis.intensity, speed: overlayAnim.emphasis.speed }
          : undefined,
      }
    : undefined;

  return {
    type: 'overlay',
    id: data.id,
    startTime: data.startTime,
    endTime: data.endTime,
    duration: data.endTime - data.startTime,
    overlayUrl,
    title,
    category,
    positionX: data.overlayPositionX ?? 0.5,
    positionY: data.overlayPositionY ?? 0.5,
    scale: data.overlayScale ?? 1.0,
    opacity: data.overlayOpacity ?? 1.0,
    animation,
  };
}

/**
 * Converts persistence TimelineClipData to runtime TextOverlayTimelineClip format.
 */
export function dataToTextOverlayClip(
  data: TimelineClipData,
  title: string
): TextOverlayTimelineClip {
  const s = data.textOverlaySettings;
  return {
    type: 'text-overlay',
    id: data.id,
    startTime: data.startTime,
    endTime: data.endTime,
    duration: data.endTime - data.startTime,
    title,
    text: s?.text ?? 'Text',
    fontFamily: s?.fontFamily ?? 'Inter',
    fontSize: s?.fontSize ?? 48,
    fontWeight: s?.fontWeight ?? 'bold',
    fontStyle: s?.fontStyle ?? 'normal',
    textAlign: s?.textAlign ?? 'center',
    lineHeight: s?.lineHeight ?? 1.4,
    letterSpacing: s?.letterSpacing ?? 0,
    textColor: s?.textColor ?? '#ffffff',
    backgroundColor: s?.backgroundColor ?? '#000000',
    backgroundEnabled: s?.backgroundEnabled ?? true,
    backgroundPadding: s?.backgroundPadding ?? 16,
    backgroundBorderRadius: s?.backgroundBorderRadius ?? 8,
    textShadowEnabled: s?.textShadowEnabled ?? true,
    textShadowColor: s?.textShadowColor ?? '#000000',
    textShadowBlur: s?.textShadowBlur ?? 4,
    textShadowOffsetX: s?.textShadowOffsetX ?? 0,
    textShadowOffsetY: s?.textShadowOffsetY ?? 2,
    positionX: s?.positionX ?? 0.5,
    positionY: s?.positionY ?? 0.5,
    scale: s?.scale ?? 1.0,
    opacity: s?.opacity ?? 1.0,
    entryTransition: s?.entryTransition
      ? { type: s.entryTransition.type as import('../config/transitionRegistry').TransitionType, duration: s.entryTransition.duration }
      : undefined,
    exitTransition: s?.exitTransition
      ? { type: s.exitTransition.type as import('../config/transitionRegistry').TransitionType, duration: s.exitTransition.duration }
      : undefined,
  };
}

/**
 * Converts runtime ClipTransition to persistence format.
 */
export function transitionToData(transition: ClipTransition): {
  fromClipId: string;
  toClipId: string;
  type: 'none' | 'crossfade' | 'fade-to-black' | 'dip-to-white';
  duration: number;
} {
  return {
    fromClipId: transition.fromClipId,
    toClipId: transition.toClipId,
    type: transition.type,
    duration: transition.duration,
  };
}

/**
 * Converts runtime AudioSegment array to persistence AudioEditData format.
 */
export function segmentsToAudioEditData(
  segments: AudioSegment[],
  audioUrl: string,
  audioDuration: number
): AudioEditData {
  const sortedSegments = [...segments].sort((a, b) => a.timelineStart - b.timelineStart);
  const lastSegment = sortedSegments[sortedSegments.length - 1];
  const totalDuration = lastSegment ? lastSegment.timelineEnd : audioDuration;

  return {
    audioUrl,
    audioDuration,
    segments: segments.map((s) => ({
      id: s.id,
      sectionId: s.sectionId,
      sourceStart: s.sourceStart,
      sourceEnd: s.sourceEnd,
      sourceDuration: s.sourceDuration,
      timelineStart: s.timelineStart,
      timelineEnd: s.timelineEnd,
      playbackRate: s.playbackRate,
      volume: s.volume,
      // Persist fade settings so they survive save/load cycles.
      // Without this mapping the Audio-Fade feature would silently drop
      // fadeIn/fadeOut whenever the Timeline auto-saves.
      fadeIn: s.fadeIn,
      fadeOut: s.fadeOut,
      label: s.label,
    })),
    totalDuration,
  };
}

// ============================================================================
// Create Full TimelineLayoutData from Runtime State
// ============================================================================

interface CreateTimelineDataInput {
  clips: TimelineClip[];
  audioEdits: Record<string, { segments: AudioSegment[]; audioUrl: string; audioDuration: number }>;
  transitions: ClipTransition[];
  /** Optional watermark config to persist alongside timeline data */
  watermark?: TimelineLayoutData['watermark'];
  /** Optional karaoke config to persist alongside timeline data */
  karaoke?: TimelineLayoutData['karaoke'];
  /** Whether auto-link lock is enabled */
  autoLinkEnabled?: boolean;
}

/**
 * Creates TimelineLayoutData from runtime state for persistence.
 */
export function createTimelineLayoutData(input: CreateTimelineDataInput): TimelineLayoutData {
  const { clips, audioEdits, transitions, watermark, karaoke, autoLinkEnabled } = input;

  const audioEditData: Record<string, AudioEditData> = {};
  for (const [sectionId, data] of Object.entries(audioEdits)) {
    audioEditData[sectionId] = segmentsToAudioEditData(
      data.segments,
      data.audioUrl,
      data.audioDuration
    );
  }

  return {
    clips: clips.map(clipToData),
    audioEdits: audioEditData,
    transitions: transitions.map(transitionToData),
    watermark,
    karaoke,
    autoLinkEnabled,
    version: TIMELINE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
}
