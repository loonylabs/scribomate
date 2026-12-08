/**
 * useTimelineScenes Hook
 *
 * Transforms Timeline clips into Remotion StoryScenes.
 * This is the single source of truth for video scene generation.
 *
 * The hook groups clips by section and converts their absolute times
 * to relative fractions within each scene.
 *
 * @since Timeline Video Editor Feature v1.0 (Story 5 - Full Integration)
 * @updated Story 6: Now handles discriminated union for image/video clips.
 *          Full support for both image and video rendering in Remotion.
 */

import { useMemo } from 'react';
import type { TimelineClip, ClipAnimation } from '../TimelineEditor.types';
import { isImageClip, isVideoClip, isSFXClip, isMusicClip, isOverlayClip, isTextOverlayClip } from '../TimelineEditor.types';
import type { StoryScene, SceneImage, SceneItem, SceneImageAnimation, SceneSFX, SceneMusic, SceneOverlay, SceneTextOverlay, SectionAudioTrack } from '@/remotion/types';
import { SCENE_END_PAUSE_SECONDS } from '@/remotion/types';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { CACHE_POLICIES } from '@/lib/storage/cachePolicy.config';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

export interface UseTimelinescenesInput {
  /** Timeline clips from the editor */
  clips: TimelineClip[];
  /** Chapter/section data for audio references and names */
  chapters: Array<{
    id: string;
    name: string;
    hasAudio: boolean;
    audioMediaRef?: import('@/lib/storage/mediaRef.types').MediaRef | null;
    audioDurationMs?: number;
  }>;
  /** Audio segments per section (from Timeline Editor TTS track) */
  audioSegmentsBySection?: Map<string, Array<{
    id: string;
    sourceStart: number;
    sourceEnd: number;
    timelineStart: number;
    timelineEnd: number;
    playbackRate: number;
    volume?: number;
    fadeIn?: { duration: number };
    fadeOut?: { duration: number };
  }>>;
  /**
   * Resolved blob URLs for section audio, keyed by GDrive `fileId`.
   * Produced by `useGDriveMediaBatch` in the caller (VideoDetail). When a
   * chapter's fileId is missing from the map the section is skipped — this
   * gates Remotion rendering until every audio blob is in the cache so the
   * player never receives a raw `drive.google.com/uc` URL (CORS / 403).
   */
  audioBlobUrls?: Map<string, string>;
}

export interface UseTimelinescenesReturn {
  /** StoryScenes ready for Remotion Player */
  scenes: StoryScene[];
  /** Total duration in frames (at 30fps) */
  totalDurationFrames: number;
  /** Global SFX tracks (not tied to scenes) */
  sfxTracks: SceneSFX[];
  /** Global music tracks (not tied to scenes) */
  musicTracks: SceneMusic[];
  /** Global overlay tracks (not tied to scenes) */
  overlayTracks: SceneOverlay[];
  /** Global text overlay tracks (not tied to scenes) */
  textOverlayTracks: SceneTextOverlay[];
  /** Section audio tracks with absolute timeline positions */
  sectionAudioTracks: SectionAudioTrack[];
}

/**
 * Maps Timeline AnimationPreset to VideoAnimationType.
 * Some Timeline presets don't have direct VideoAnimationType equivalents,
 * so we map them to the closest match.
 */
function mapPresetToAnimationType(preset: string): 'ken-burns' | 'static' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'pan-up' | 'pan-down' {
  switch (preset) {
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
    // Combined presets map to ken-burns (which handles both zoom and pan)
    case 'zoom-in-pan-right':
    case 'zoom-out-pan-left':
    case 'ken-burns':
    case 'custom':
    default:
      return 'ken-burns';
  }
}

/**
 * Converts TimelineClip animation to SceneImageAnimation format.
 */
function clipAnimationToSceneAnimation(
  animation: ClipAnimation | undefined
): SceneImageAnimation {
  if (!animation) {
    return { type: 'ken-burns' };
  }

  // Map new transition fields, with legacy fade as fallback for SceneImageAnimation.fadeIn/fadeOut
  const entryTransition = animation.entryTransition;
  const exitTransition = animation.exitTransition;

  return {
    type: mapPresetToAnimationType(animation.preset),
    // Legacy fade fields: derive from transition for backward compat with non-timeline render path
    fadeIn: entryTransition && entryTransition.type === 'fade-black'
      ? { enabled: true, durationSeconds: entryTransition.duration }
      : undefined,
    fadeOut: exitTransition && exitTransition.type === 'fade-black'
      ? { enabled: true, durationSeconds: exitTransition.duration }
      : undefined,
    // Timeline-specific animation data for direct use in Scene.tsx
    timeline: {
      startPosition: animation.startPosition,
      endPosition: animation.endPosition,
      startScale: animation.startScale,
      endScale: animation.endScale,
      easing: animation.easing,
      // Pass both new transition fields and legacy fades (for backward compat in renderer)
      entryTransition: entryTransition
        ? { type: entryTransition.type, duration: entryTransition.duration }
        : undefined,
      exitTransition: exitTransition
        ? { type: exitTransition.type, duration: exitTransition.duration }
        : undefined,
    },
    // Pass emphasis effect through to renderer
    emphasis: animation.emphasis
      ? { type: animation.emphasis.type, intensity: animation.emphasis.intensity, speed: animation.emphasis.speed }
      : undefined,
  };
}

/**
 * Transforms Timeline clips into a single unified Remotion StoryScene.
 *
 * Algorithm:
 * 1. Collect ALL visual clips (image/video) from all sections
 * 2. Create ONE scene with clips at their absolute timeline positions
 * 3. Build sectionAudioTracks with cumulative offsets for global audio rendering
 * 4. Return single-element scenes array + sectionAudioTracks
 */
export function useTimelineScenes({
  clips,
  chapters,
  audioSegmentsBySection,
  audioBlobUrls,
}: UseTimelinescenesInput): UseTimelinescenesReturn {
  const { scenes, sectionAudioTracks } = useMemo(() => {
    if (!clips.length || !chapters.length) {
      return { scenes: [] as StoryScene[], sectionAudioTracks: [] as SectionAudioTrack[] };
    }

    // ── Collect ALL visual clips (image/video) across all sections ──
    const allVisualClips: TimelineClip[] = [];
    for (const clip of clips) {
      if (!('sectionId' in clip)) continue; // Skip SFX/Music/Overlay/TextOverlay
      if (isImageClip(clip) || isVideoClip(clip)) {
        allVisualClips.push(clip);
      }
    }

    if (allVisualClips.length === 0) {
      return { scenes: [] as StoryScene[], sectionAudioTracks: [] as SectionAudioTrack[] };
    }

    // Sort all visual clips by absolute startTime
    const sortedClips = [...allVisualClips].sort((a, b) => a.startTime - b.startTime);

    // ── Calculate section audio offsets (cumulative) ──
    // Sections with audio are laid out sequentially; sections without audio contribute 0.
    const sectionOffsets = new Map<string, number>();
    let cumulativeOffset = 0;
    for (const chapter of chapters) {
      if (!chapter.hasAudio || !chapter.audioMediaRef) continue;
      sectionOffsets.set(chapter.id, cumulativeOffset);
      // Prefer audioDurationMs from chapter metadata; fall back to max timelineEnd of
      // audio segments if metadata hasn't loaded yet (race condition on initial render).
      const audioDuration = chapter.audioDurationMs
        ? chapter.audioDurationMs / 1000
        : audioSegmentsBySection?.get(chapter.id)?.reduce((max, seg) => Math.max(max, seg.timelineEnd), 0) ?? 0;
      cumulativeOffset += audioDuration;
    }

    // ── Build sectionAudioTracks with absolute timeline positions ──
    // SectionAudioTrack carries a URL because Remotion's `<Audio>` element
    // consumes one. We resolve the GDrive fileId to a local blob URL via
    // the shared blob-cache (pre-loaded by `useGDriveMediaBatch` in the
    // caller). If the blob isn't ready yet we skip this chapter — the
    // consumer gates rendering until `allReady`, so this branch only fires
    // transiently during the initial load.
    const audioTracks: SectionAudioTrack[] = [];
    for (const chapter of chapters) {
      if (!chapter.hasAudio || !chapter.audioMediaRef) continue;

      const audioUrl = audioBlobUrls?.get(chapter.audioMediaRef.fileId);
      if (!audioUrl) continue;
      const offset = sectionOffsets.get(chapter.id) ?? 0;
      const sectionSegments = audioSegmentsBySection?.get(chapter.id);

      if (sectionSegments && sectionSegments.length > 0) {
        // Edited audio: apply offset to each segment's timeline positions
        audioTracks.push({
          sectionId: chapter.id,
          audioUrl,
          audioMediaRef: chapter.audioMediaRef,
          segments: sectionSegments.map((seg) => ({
            id: seg.id,
            sourceStart: seg.sourceStart,
            sourceEnd: seg.sourceEnd,
            timelineStart: seg.timelineStart + offset,
            timelineEnd: seg.timelineEnd + offset,
            playbackRate: seg.playbackRate,
            volume: seg.volume,
            fadeIn: seg.fadeIn ? { duration: seg.fadeIn.duration } : undefined,
            fadeOut: seg.fadeOut ? { duration: seg.fadeOut.duration } : undefined,
          })),
        });
      } else {
        // Unedited audio: single segment spanning the full audio duration
        const audioDuration = chapter.audioDurationMs
          ? chapter.audioDurationMs / 1000
          : audioSegmentsBySection?.get(chapter.id)?.reduce((max, seg) => Math.max(max, seg.timelineEnd), 0) ?? 5;
        audioTracks.push({
          sectionId: chapter.id,
          audioUrl,
          audioMediaRef: chapter.audioMediaRef,
          segments: [{
            id: `${chapter.id}-full`,
            sourceStart: 0,
            sourceEnd: audioDuration,
            timelineStart: offset,
            timelineEnd: offset + audioDuration,
            playbackRate: 1,
          }],
        });
      }
    }

    // ── Calculate total duration ──
    const lastClipEnd = sortedClips[sortedClips.length - 1].endTime;
    const lastAudioEnd = audioTracks.reduce((max, track) => {
      const trackEnd = track.segments.reduce((m, seg) => Math.max(m, seg.timelineEnd), 0);
      return Math.max(max, trackEnd);
    }, 0);
    const totalDuration = Math.max(lastClipEnd, lastAudioEnd) + SCENE_END_PAUSE_SECONDS;

    // ── Build SceneItem array with absolute fractions ──
    // Each item carries both the resolved `url` (for Remotion's <Img>/<Video>
    // elements) and the source-of-truth `mediaRef`. Server-side rendering
    // uses `mediaRef.fileId` to build a signed internal-proxy URL; the
    // Preview Player uses the pre-resolved blob `url`.
    const items: SceneItem[] = sortedClips.map((clip) => {
      const startFraction = Math.max(0, Math.min(1, clip.startTime / totalDuration));
      const endFraction = Math.max(0, Math.min(1, clip.endTime / totalDuration));

      if (isImageClip(clip)) {
        const mediaRef = mediaRefFromProxyUrl(clip.imageUrl, 'section-image') ?? undefined;
        return {
          type: 'image',
          url: clip.imageUrl,
          mediaRef,
          momentId: clip.momentId,
          startFraction,
          endFraction,
          animation: clipAnimationToSceneAnimation(clip.animation),
        };
      } else if (isVideoClip(clip)) {
        // gdriveFileId is canonical for user-uploaded videos. Prefer it over
        // URL parsing so the mediaRef stays correct even when videoUrl is a
        // session-scoped blob: URL (fresh upload, before reload).
        const mediaRef: MediaRef | undefined = clip.gdriveFileId
          ? { kind: 'gdrive', fileId: clip.gdriveFileId, cachePolicy: CACHE_POLICIES['moment-video'] }
          : (mediaRefFromProxyUrl(clip.videoUrl, 'moment-video') ?? undefined);
        return {
          type: 'video',
          url: clip.videoUrl,
          mediaRef,
          momentId: clip.momentId,
          startFraction,
          endFraction,
          trimStart: clip.videoSettings?.trimStart ?? 0,
          trimEnd:
            clip.videoSettings?.trimEnd ??
            clip.videoSettings?.originalDuration ??
            clip.duration,
          playbackRate: clip.videoSettings?.playbackRate ?? 1,
          volume: clip.videoSettings?.volume ?? 1,
          muted: clip.videoSettings?.muted ?? false,
          entryTransition: clip.videoSettings?.entryTransition
            ? { type: clip.videoSettings.entryTransition.type, duration: clip.videoSettings.entryTransition.duration }
            : undefined,
          exitTransition: clip.videoSettings?.exitTransition
            ? { type: clip.videoSettings.exitTransition.type, duration: clip.videoSettings.exitTransition.duration }
            : undefined,
        };
      } else {
        return {
          type: 'image' as const,
          url: '',
          momentId: '',
          startFraction: 0,
          endFraction: 1,
          animation: { type: 'static' as const },
        };
      }
    });

    // Backward compatibility: extract only images for the 'images' array
    const images: SceneImage[] = items
      .filter((item): item is SceneImage => item.type === 'image')
      .map((img) => ({ ...img }));

    // Use first clip's media as fallback imageUrl + mediaRef
    const firstClip = sortedClips[0];
    const fallbackImageUrl = isImageClip(firstClip)
      ? firstClip.imageUrl
      : isVideoClip(firstClip)
      ? firstClip.thumbnailUrl || ''
      : '';
    const fallbackImageMediaRef = fallbackImageUrl
      ? mediaRefFromProxyUrl(fallbackImageUrl, 'section-image') ?? undefined
      : undefined;

    const unifiedScene: StoryScene = {
      id: 'unified-timeline',
      imageUrl: fallbackImageUrl,
      imageMediaRef: fallbackImageMediaRef,
      audioUrl: '', // Audio handled globally via sectionAudioTracks
      text: chapters[0]?.name || '',
      durationInSeconds: totalDuration,
      images: images.length > 0 ? images : undefined,
      items,
    };

    return { scenes: [unifiedScene], sectionAudioTracks: audioTracks };
  }, [clips, chapters, audioSegmentsBySection, audioBlobUrls]);

  // Extract SFX tracks (global, not tied to scenes)
  const sfxTracks = useMemo(() => {
    return clips
      .filter(isSFXClip)
      .map((clip): SceneSFX => {
        // For user-uploaded SFX, prefer the resolved blob URL so the Remotion
        // <Audio> element never sees a raw `drive.google.com/uc?…` URL or an
        // empty string (which throws "No 'src' was passed to <Html5Audio>").
        // Falls back to the persisted sfxUrl for stock SFX (Supabase public URL).
        const url = clip.gdriveFileId
          ? audioBlobUrls?.get(clip.gdriveFileId) ?? clip.sfxUrl ?? ''
          : clip.sfxUrl;
        // Pass mediaRef so server-side render can resolve a fetchable URL —
        // browser blob: URLs are not reachable from the Remotion server.
        const mediaRef: MediaRef | undefined = clip.gdriveFileId
          ? { kind: 'gdrive', fileId: clip.gdriveFileId, cachePolicy: CACHE_POLICIES['audio-asset-sfx'] }
          : undefined;
        return {
          type: 'sfx',
          url,
          mediaRef,
          category: clip.category,
          startTime: clip.startTime,
          endTime: clip.endTime,
          duration: clip.duration,
          volume: clip.volume,
          playbackRate: clip.playbackRate,
          sourceOffset: clip.sourceOffset,
          fadeIn: clip.fadeIn ? { duration: clip.fadeIn.duration } : undefined,
          fadeOut: clip.fadeOut ? { duration: clip.fadeOut.duration } : undefined,
        };
      })
      // Drop clips that don't have a resolvable URL (user-uploaded clip whose
      // blob hasn't been resolved yet). Otherwise Remotion's <Audio src=""/>
      // throws "No 'src' was passed to <Html5Audio>" and re-renders in a loop.
      .filter((track) => !!track.url);
  }, [clips, audioBlobUrls]);

  // Extract Music tracks (global, not tied to scenes)
  const musicTracks = useMemo(() => {
    return clips
      .filter(isMusicClip)
      .map((clip): SceneMusic => {
        const url = clip.gdriveFileId
          ? audioBlobUrls?.get(clip.gdriveFileId) ?? clip.musicUrl ?? ''
          : clip.musicUrl;
        const mediaRef: MediaRef | undefined = clip.gdriveFileId
          ? { kind: 'gdrive', fileId: clip.gdriveFileId, cachePolicy: CACHE_POLICIES['audio-asset-music'] }
          : undefined;
        return {
          type: 'music',
          url,
          mediaRef,
          category: clip.category,
          startTime: clip.startTime,
          endTime: clip.endTime,
          duration: clip.duration,
          volume: clip.volume,
          playbackRate: clip.playbackRate,
          sourceOffset: clip.sourceOffset,
          fadeIn: clip.fadeIn ? { duration: clip.fadeIn.duration } : undefined,
          fadeOut: clip.fadeOut ? { duration: clip.fadeOut.duration } : undefined,
        };
      })
      // Drop clips without a resolvable URL — see SFX track above for why.
      .filter((track) => !!track.url);
  }, [clips, audioBlobUrls]);

  // Extract Overlay tracks (global, not tied to scenes)
  const overlayTracks = useMemo(() => {
    return clips
      .filter(isOverlayClip)
      .map((clip): SceneOverlay => ({
        type: 'overlay',
        url: clip.overlayUrl,
        category: clip.category,
        startTime: clip.startTime,
        endTime: clip.endTime,
        duration: clip.duration,
        positionX: clip.positionX,
        positionY: clip.positionY,
        scale: clip.scale,
        opacity: clip.opacity,
        animation: clip.animation
          ? {
              startPosition: clip.animation.startPosition,
              startScale: clip.animation.startScale,
              endPosition: clip.animation.endPosition,
              endScale: clip.animation.endScale,
              preset: clip.animation.preset,
              easing: clip.animation.easing,
              entryTransition: clip.animation.entryTransition
                ? { type: clip.animation.entryTransition.type, duration: clip.animation.entryTransition.duration }
                : undefined,
              exitTransition: clip.animation.exitTransition
                ? { type: clip.animation.exitTransition.type, duration: clip.animation.exitTransition.duration }
                : undefined,
              emphasis: clip.animation.emphasis
                ? { type: clip.animation.emphasis.type, intensity: clip.animation.emphasis.intensity, speed: clip.animation.emphasis.speed }
                : undefined,
            }
          : undefined,
      }));
  }, [clips]);

  // Extract Text Overlay tracks (global, not tied to scenes)
  const textOverlayTracks = useMemo(() => {
    return clips
      .filter(isTextOverlayClip)
      .map((clip): SceneTextOverlay => ({
        type: 'text-overlay',
        text: clip.text,
        startTime: clip.startTime,
        endTime: clip.endTime,
        duration: clip.duration,
        fontFamily: clip.fontFamily,
        fontSize: clip.fontSize,
        fontWeight: clip.fontWeight,
        fontStyle: clip.fontStyle,
        textAlign: clip.textAlign,
        lineHeight: clip.lineHeight,
        letterSpacing: clip.letterSpacing,
        textColor: clip.textColor,
        backgroundColor: clip.backgroundColor,
        backgroundEnabled: clip.backgroundEnabled,
        backgroundPadding: clip.backgroundPadding,
        backgroundBorderRadius: clip.backgroundBorderRadius,
        textShadowEnabled: clip.textShadowEnabled,
        textShadowColor: clip.textShadowColor,
        textShadowBlur: clip.textShadowBlur,
        textShadowOffsetX: clip.textShadowOffsetX,
        textShadowOffsetY: clip.textShadowOffsetY,
        positionX: clip.positionX,
        positionY: clip.positionY,
        scale: clip.scale,
        opacity: clip.opacity,
        entryTransition: clip.entryTransition
          ? { type: clip.entryTransition.type, duration: clip.entryTransition.duration }
          : undefined,
        exitTransition: clip.exitTransition
          ? { type: clip.exitTransition.type, duration: clip.exitTransition.duration }
          : undefined,
      }));
  }, [clips]);

  // Calculate total duration in frames (30fps)
  const totalDurationFrames = useMemo(() => {
    const FPS = 30;
    return scenes.reduce((total, scene) => {
      return total + Math.round(scene.durationInSeconds * FPS);
    }, 0);
  }, [scenes]);

  return {
    scenes,
    totalDurationFrames,
    sfxTracks,
    musicTracks,
    overlayTracks,
    textOverlayTracks,
    sectionAudioTracks,
  };
}
