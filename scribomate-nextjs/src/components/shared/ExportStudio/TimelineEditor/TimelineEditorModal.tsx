/**
 * TimelineEditorModal Component
 *
 * Fullscreen modal wrapper for the TimelineEditor.
 * Used from VideoDetail to edit video timeline.
 *
 * Layout: Horizontal flex with main content (preview + timeline) on left,
 * animation sidepanel on right (full height).
 *
 * @since Timeline Video Editor Feature v1.0 (Story 5)
 * @updated v1.1 - Full height sidepanel, resizable preview/timeline split
 */

'use client';

import React, { useMemo, useRef, useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Film, ImageIcon, Volume2, Music, Layers, Type, Shield, MessageSquareText, Globe, Wand2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Player, type PlayerRef as RemotionPlayerRef } from '@remotion/player';
import { TimelineEditor } from './TimelineEditor';
import { ClipAnimationEditor } from './components/ClipAnimationEditor';
import { VideoClipEditor } from './components/VideoClipEditor';
import { AudioClipEditor } from './components/AudioClipEditor';
import { VideoPickerModal, type AvailableVideo } from './components/VideoPickerModal';
import { ImagePickerModal, type AvailableMoment } from './components/ImagePickerModal';
import type { MomentImageOption } from '@/components/shared/ImagePicker';
import { SFXPickerModal } from './components/SFXPickerModal';
import { MusicPickerModal } from './components/MusicPickerModal';
import { OverlayPickerModal } from './components/OverlayPickerModal';
import { OverlayClipEditor } from './components/OverlayClipEditor';
import { TextOverlayCreatorModal, type TextOverlayCreatorResult } from './components/TextOverlayCreatorModal';
import { TextOverlayClipEditor } from './components/TextOverlayClipEditor';
import { WatermarkSettingsPanel, DEFAULT_WATERMARK_CONFIG } from './components/WatermarkSettingsPanel';
import { KaraokeSubtitlesPanel, DEFAULT_KARAOKE_CONFIG } from './components/KaraokeSubtitlesPanel';
import { LanguageDropdown } from './components/LanguageDropdown';
import type { AvailableLocale } from '@/lib/utils/translationTimeline.utils';
import { VerticalResizeHandle } from './components/VerticalResizeHandle';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { StoryVideo, calculateTotalDuration } from '@/remotion/compositions/StoryVideo';
import { momentLayoutToClips, createVideoClip } from './utils/clipTransform';
import { DEFAULT_ANIMATION } from './config/animationPresets';
import { dataToClip, dataToVideoClip, dataToSFXClip, dataToMusicClip, dataToOverlayClip, dataToTextOverlayClip, extractStoragePath } from './utils/migration';
import { createClient as createBrowserClient } from '@/lib/supabase/client';
import { useTimelineScenes } from './hooks/useTimelineScenes';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type {
  TimelineClip,
  ClipAnimation,
  VideoClipSettings,
  PlayerRef,
  TimelineEditorHandle,
  ImageTimelineClip,
} from './TimelineEditor.types';
import { isImageClip, isVideoClip, isAudioClip, isOverlayClip, isTextOverlayClip } from './TimelineEditor.types';
import type { AudioSettings, OverlaySettings, TextOverlaySettings, AudioSegment, OverlayTimelineClip, TextOverlayTimelineClip } from './TimelineEditor.types';
import type { IllustrationData, MomentLayout } from '@/shared/types/tti.types';
import type { SectionIllustration } from '@/shared/types/tti.moment.types';
import type { StoryVideoProps, WatermarkConfig, KaraokeConfig } from '@/remotion/types';
import type { SectionTimestampResult } from '@/lib/hooks/exports/useKaraokeTimestamps';
import { FPS, VIDEO_FORMATS } from '@/remotion/types';
import { buildUnifiedKaraokeTimestamps } from '@/remotion/utils';
import { detectAspectRatioFromImage } from '@/lib/utils/detectAspectRatio';
import { useImageElement } from '@/lib/hooks/media/useImageElement';
import { useImageHistoryBatch } from '@/lib/hooks/illustration/useImageHistoryBatch';
import { useRemotionAssetResolution } from '@/lib/hooks/media/useRemotionAssetResolution';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { isFeatureEnabled } from '@/lib/config/featureFlags';

import { apiFetch } from '@/lib/api/apiFetch';
const KARAOKE_ENABLED = isFeatureEnabled('karaokeEnabled');
import { ReconnectGDriveBanner } from '@/components/shared/ReconnectGDriveBanner';
import { useGDriveToken } from '@/lib/hooks/useGDriveToken';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { CreateVariantModal, type CreateVariantData, type CreateAnimationVariantData } from '@/components/shared/sidepanel/IllustrationExport/CreateVariantModal';
import { useExportStudio } from '@/components/shared/ExportStudio/ExportStudioContext';
import { toast } from 'sonner';

/** Minimum/maximum preview height constraints */
const MIN_PREVIEW_HEIGHT = 150;
const MAX_PREVIEW_HEIGHT = 600;
const DEFAULT_PREVIEW_HEIGHT = 380;

export interface TimelineEditorModalProps {
  /** Whether the modal is visible */
  visible: boolean;
  /** Close the modal */
  onClose: () => void;
  /** Book ID */
  bookId: string;
  /** Chapters/sections data */
  chapters: Array<{
    id: string;
    name: string;
    hasAudio: boolean;
    audioMediaRef?: import('@/lib/storage/mediaRef.types').MediaRef | null;
    audioDurationMs?: number;
    characterCount?: number;
    /** Original section text for karaoke forced alignment */
    sectionText?: string;
  }>;
  /** Illustration data */
  illustrationData: IllustrationData | null;
  /** Moment layout data */
  momentLayout: MomentLayout;
  /** Callback when clips change (for persistence) */
  onClipsChange?: (clips: TimelineClip[]) => void;
  /** Callback when audio edit data changes (for persistence) */
  onAudioEditDataChange?: (sectionId: string, data: { segments: any[]; audioUrl: string; audioDuration: number }) => void;
  /** Callback when moment aspect ratio changes */
  onMomentAspectRatioChange?: (sectionId: string, momentId: string, aspectRatio: string) => void;
  /** Available videos that can be added to the timeline */
  availableVideos?: AvailableVideo[];
  /** Watermark config (persisted, loaded from book_data) */
  initialWatermarkConfig?: WatermarkConfig;
  /** Callback when watermark config changes (for persistence) */
  onWatermarkChange?: (config: WatermarkConfig) => void;
  /** Karaoke config (persisted, loaded from book_data) */
  initialKaraokeConfig?: KaraokeConfig;
  /** Callback when karaoke config changes (for persistence) */
  onKaraokeChange?: (config: KaraokeConfig) => void;
  /** Karaoke timestamp generation status */
  karaokeTimestampStatus?: 'idle' | 'pending' | 'processing' | 'completed' | 'error';
  /** Total karaoke words extracted */
  karaokeTotalWords?: number;
  /** Callback to trigger karaoke timestamp generation */
  onGenerateKaraokeTimestamps?: (sections: Array<{ sectionId: string; audioUrl: string; language: 'de' | 'en'; sectionText: string }>) => void;
  /** Callback to reset karaoke timestamps */
  onResetKaraokeTimestamps?: () => void;
  /** Word timestamps per section (from cnt_book_sections via useKaraokeTimestamps) */
  karaokeTimestamps?: SectionTimestampResult[] | null;
  /** Currently active locale for language switching (TR04) */
  activeLocale?: string;
  /** Native language of the book (TR04) */
  nativeLocale?: string;
  /** Available locales for Timeline language dropdown (TR04) */
  availableLocales?: AvailableLocale[];
  /** Callback when locale changes in the Timeline Editor (TR04) */
  onLocaleChange?: (locale: string) => void;
  /** Whether auto-link lock is enabled */
  initialAutoLinkEnabled?: boolean;
  /** Callback when auto-link lock changes */
  onAutoLinkChange?: (enabled: boolean) => void;
  /**
   * Opaque key that changes when VideoDetail finishes loading locale-specific
   * timeline data (set at end of init effect). Triggers a full reset of all
   * locale-specific internal state (clips, audioEdits, watermark, karaoke).
   */
  localeReadyKey?: string;
  /**
   * Called when the auto-arrange pipeline STARTS (user clicks the button).
   * VideoDetail uses this to block autosaves so the pipeline always writes last.
   */
  onAutoArrangeStart?: () => void;
  /**
   * Called when the auto-arrange pipeline completes. VideoDetail uses this to
   * reset its initialization state so it re-reads the fresh server timeline.
   */
  onAutoArrangeComplete?: () => void;
}

export function TimelineEditorModal({
  visible,
  onClose,
  bookId,
  chapters,
  illustrationData,
  momentLayout,
  onClipsChange,
  onAudioEditDataChange,
  onMomentAspectRatioChange,
  availableVideos = [],
  initialWatermarkConfig,
  onWatermarkChange,
  initialKaraokeConfig,
  onKaraokeChange,
  karaokeTimestampStatus = 'idle',
  karaokeTotalWords = 0,
  onGenerateKaraokeTimestamps,
  onResetKaraokeTimestamps,
  karaokeTimestamps,
  activeLocale,
  nativeLocale,
  availableLocales,
  onLocaleChange,
  initialAutoLinkEnabled,
  onAutoLinkChange,
  localeReadyKey,
  onAutoArrangeStart,
  onAutoArrangeComplete,
}: TimelineEditorModalProps) {
  const { t } = useTranslation();
  const { sectionImages, illustration, characterIllustrations } = useExportStudio();
  const playerRef = useRef<RemotionPlayerRef>(null);
  const timelineEditorRef = useRef<TimelineEditorHandle>(null);
  const illustrationDataRef = useRef(illustrationData);
  const [isClient, setIsClient] = useState(false);

  // SSR safety
  useEffect(() => {
    setIsClient(true);
  }, []);

  // Keep illustrationDataRef in sync so handleToggleImageMode always reads fresh data
  useEffect(() => {
    illustrationDataRef.current = illustrationData;
  }, [illustrationData]);

  // Preview height state (resizable)
  const [previewHeight, setPreviewHeight] = useState(DEFAULT_PREVIEW_HEIGHT);

  // Lifted state: selected clip for animation editor (full height sidepanel)
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedTtsSegment, setSelectedTtsSegment] = useState<AudioSegment | null>(null);

  // Delayed reset key: changes one render after locale data is ready (ensures remount with correct data)
  const [timelineResetKey, setTimelineResetKey] = useState(localeReadyKey ?? '');

  // Video picker modal state
  const [showVideoPickerModal, setShowVideoPickerModal] = useState(false);

  // Image picker modal state (Story 2: Multi-Section Image Support)
  const [showImagePickerModal, setShowImagePickerModal] = useState(false);
  // Replace image mode: when set, ImagePickerModal swaps image on existing clip instead of adding new
  const [replaceTargetClipId, setReplaceTargetClipId] = useState<string | null>(null);
  // The imageUrl of the clip being replaced (to mark it as active in the picker instead of the moment's active image)
  const [replaceTargetClipImageUrl, setReplaceTargetClipImageUrl] = useState<string | null>(null);

  // Reactive aspect-ratio detection for newly added/replaced moment images.
  // Set synchronously by handleAddImage / handleReplaceImage; cleared by the
  // effect below once the HTMLImageElement decodes. Decoupling detection from
  // the click handler avoids the async-await spaghetti and lets the GDrive
  // blob cache resolve the bare fileId properly.
  const [pendingAspectDetect, setPendingAspectDetect] = useState<{
    sectionId: string;
    momentId: string;
    imageUrl: string;
  } | null>(null);
  const { image: aspectDetectImage } = useImageElement(pendingAspectDetect?.imageUrl);
  useEffect(() => {
    if (!pendingAspectDetect || !aspectDetectImage) return;
    const ratio = detectAspectRatioFromImage(aspectDetectImage);
    onMomentAspectRatioChange?.(pendingAspectDetect.sectionId, pendingAspectDetect.momentId, ratio);
    setPendingAspectDetect(null);
  }, [aspectDetectImage, pendingAspectDetect, onMomentAspectRatioChange]);

  // Create variant modal state (opened from ImagePickerModal)
  const [variantTarget, setVariantTarget] = useState<AvailableMoment | null>(null);
  const [isPromoting, setIsPromoting] = useState(false);

  // SFX picker modal state (Story 7: SFX Track)
  const [showSFXPickerModal, setShowSFXPickerModal] = useState(false);

  // Music picker modal state
  const [showMusicPickerModal, setShowMusicPickerModal] = useState(false);

  // Overlay picker modal state
  const [showOverlayPickerModal, setShowOverlayPickerModal] = useState(false);

  // Text overlay creator modal state
  const [showTextOverlayCreatorModal, setShowTextOverlayCreatorModal] = useState(false);

  // Watermark settings panel state
  const [showWatermarkPanel, setShowWatermarkPanel] = useState(false);
  const [watermarkConfig, setWatermarkConfig] = useState<WatermarkConfig>(
    initialWatermarkConfig ?? DEFAULT_WATERMARK_CONFIG
  );

  // Karaoke subtitles panel state
  const [showKaraokePanel, setShowKaraokePanel] = useState(false);
  const [karaokeConfig, setKaraokeConfig] = useState<KaraokeConfig>(
    initialKaraokeConfig ?? DEFAULT_KARAOKE_CONFIG
  );

  // Note: sectionTimestamps are no longer synced here — they are loaded from
  // cnt_book_sections at runtime and injected on-the-fly (KAR02).

  // Build initial clips from momentLayout.timeline (with animations) or generate from moments
  const initialClips = useMemo(() => {
    if (!illustrationData?.sections) return [];

    // Build sections map for clipTransform
    const sectionsMap: Record<string, SectionIllustration> = {};
    for (const [sectionId, sectionData] of Object.entries(illustrationData.sections)) {
      if (isSectionIllustration(sectionData)) {
        sectionsMap[sectionId] = sectionData;
      }
    }

    // Build TTS durations map
    const ttsDurations: Record<string, number> = {};
    for (const ch of chapters) {
      if (ch.audioDurationMs) {
        ttsDurations[ch.id] = ch.audioDurationMs / 1000;
      }
    }

    // Build section order from chapters
    const sectionOrder = chapters.map((ch) => ch.id);

    // Check if we have saved timeline data with clips (includes animations)
    const savedTimeline = momentLayout.timeline;
    if (savedTimeline?.clips && savedTimeline.clips.length > 0) {
      // Restore clips from saved timeline data (preserves animations)
      // SFX/Music/Overlay URLs will be re-signed asynchronously after mount
      const restoredClips: TimelineClip[] = [];

      for (const clipData of savedTimeline.clips) {
        // Handle SFX clips (no momentId/sectionId required)
        if (clipData.type === 'sfx') {
          const clip = dataToSFXClip(
            clipData,
            clipData.sfxUrl || '',
            clipData.title || clipData.id,
            clipData.category || 'uncategorized'
          );
          restoredClips.push(clip);
          continue;
        }

        // Handle Music clips (no momentId/sectionId required)
        if (clipData.type === 'music') {
          const clip = dataToMusicClip(
            clipData,
            clipData.musicUrl || '',
            clipData.title || clipData.id,
            clipData.category || 'uncategorized'
          );
          restoredClips.push(clip);
          continue;
        }

        // Handle Overlay clips (no momentId/sectionId required)
        if (clipData.type === 'overlay') {
          const clip = dataToOverlayClip(
            clipData,
            clipData.overlayUrl || '',
            clipData.id,
            clipData.overlayCategory || 'uncategorized'
          );
          restoredClips.push(clip);
          continue;
        }

        // Handle Text Overlay clips (no momentId/sectionId required)
        if (clipData.type === 'text-overlay') {
          const clip = dataToTextOverlayClip(
            clipData,
            clipData.textOverlaySettings?.text?.slice(0, 30) || 'Text'
          );
          restoredClips.push(clip);
          continue;
        }

        const section = sectionsMap[clipData.sectionId];
        const moment = section?.moments?.find((m) => m.id === clipData.momentId);

        // Detection: Is this a video clip? Check type field OR videoUrl field OR gdriveFileId OR the actual URL content
        const isVideo =
          clipData.type === 'video' ||
          !!clipData.videoUrl ||
          !!clipData.videoGdriveFileId ||
          (moment?.image?.imageUrl?.toLowerCase().endsWith('.mp4') || moment?.image?.imageUrl?.toLowerCase().endsWith('.webm'));

        if (isVideo) {
          // User-uploaded video clips have no videoUrl (blob URLs are not persisted).
          // The gdriveFileId re-hydration useEffect resolves the blob URL after mount.
          const videoUrl = clipData.videoUrl || moment?.image?.imageUrl || '';
          const title = moment?.title || clipData.title || 'Untitled';
          const clip = dataToVideoClip(
            clipData,
            videoUrl,
            title,
            clipData.videoSettings?.originalDuration ?? (clipData.endTime - clipData.startTime),
            moment?.image?.imageUrl
          );
          // Restore exact videoSettings (trim, volume, etc.) if persisted
          if (clipData.videoSettings) {
            clip.videoSettings = clipData.videoSettings as typeof clip.videoSettings;
          }
          restoredClips.push(clip);
        } else if (moment?.image?.imageUrl) {
          // Restore image clip
          const clip = dataToClip(clipData, moment.image.imageUrl, moment.title || 'Untitled');
          restoredClips.push(clip);
        }
      }

      if (restoredClips.length > 0) {
        return restoredClips;
      }
    }

    // Fallback: Generate initial clips from momentLayout (no saved animations)
    return momentLayoutToClips({
      momentLayout,
      sections: sectionsMap,
      ttsDurations,
      sectionOrder,
    });
  }, [illustrationData, momentLayout, chapters]);

  const [clips, setClips] = useState<TimelineClip[]>(initialClips);

  // Re-sign SFX/Music/Overlay URLs from stored paths (async after mount)
  useEffect(() => {
    const savedTimeline = momentLayout.timeline;
    if (!savedTimeline?.clips) return;

    const resignTasks: Array<{ index: number; type: 'sfx' | 'music' | 'overlay'; path: string; bucket: string }> = [];
    savedTimeline.clips.forEach((clipData, idx) => {
      if (clipData.type === 'sfx') {
        const path = clipData.sfxPath || extractStoragePath(clipData.sfxUrl)?.path;
        if (path) resignTasks.push({ index: idx, type: 'sfx', path, bucket: 'sound-effects' });
      } else if (clipData.type === 'music') {
        const path = clipData.musicPath || extractStoragePath(clipData.musicUrl)?.path;
        if (path) resignTasks.push({ index: idx, type: 'music', path, bucket: 'background-music' });
      } else if (clipData.type === 'overlay') {
        const path = clipData.overlayPath || extractStoragePath(clipData.overlayUrl)?.path;
        if (path) resignTasks.push({ index: idx, type: 'overlay', path, bucket: 'overlay-effects' });
      }
    });

    if (resignTasks.length === 0) return;

    const supabase = createBrowserClient();
    Promise.all(
      resignTasks.map(async ({ index, type, path, bucket }) => {
        const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
        if (data?.signedUrl) return { index, type, url: data.signedUrl };
        return null;
      })
    ).then((results) => {
      const validResults = results.filter((r): r is NonNullable<typeof r> => r !== null);
      if (validResults.length === 0) return;
      setClips((prev) => {
        const updated = [...prev];
        for (const { index, type, url } of validResults) {
          const clip = updated[index];
          if (!clip) continue;
          if (type === 'sfx' && 'sfxUrl' in clip) updated[index] = { ...clip, sfxUrl: url } as typeof clip;
          else if (type === 'music' && 'musicUrl' in clip) updated[index] = { ...clip, musicUrl: url } as typeof clip;
          else if (type === 'overlay' && 'overlayUrl' in clip) updated[index] = { ...clip, overlayUrl: url } as typeof clip;
        }
        return updated;
      });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [momentLayout.timeline]);

  // Audio edits state (per section)
  const [audioEditsBySection, setAudioEditsBySection] = useState<Map<string, {
    segments: any[];
    audioUrl: string;
    audioDuration: number;
  }>>(new Map());

  // Sync clips state if initialClips changes (e.g. from props update)
  // Only update if local state is empty to avoid overwriting user edits (and preventing loops)
  useEffect(() => {
    if (initialClips.length > 0 && clips.length === 0) {
      setClips(initialClips);
    }
  }, [initialClips, clips.length]);

  // Reset ALL locale-specific internal state when VideoDetail signals locale data is ready.
  // localeReadyKey changes exactly once per locale switch, at the end of the init effect,
  // when timelineClips/audioEdits/watermark/karaoke are all updated for the new locale.
  const prevLocaleReadyKeyRef = useRef(localeReadyKey ?? '');
  useEffect(() => {
    if (prevLocaleReadyKeyRef.current === (localeReadyKey ?? '')) return;
    prevLocaleReadyKeyRef.current = localeReadyKey ?? '';
    // Reset clips to locale-specific clips (all track types: image, video, sfx, music, overlay, text-overlay)
    if (initialClips.length > 0) setClips(initialClips);
    // Reset audio edits (TTS segments per section)
    const savedAudioEdits = momentLayout.timeline?.audioEdits;
    const audioMap = new Map<string, { segments: any[]; audioUrl: string; audioDuration: number }>();
    if (savedAudioEdits) {
      Object.entries(savedAudioEdits).forEach(([sectionId, data]) => audioMap.set(sectionId, data));
    }
    setAudioEditsBySection(audioMap);
    // Reset watermark and karaoke (also locale-specific)
    setWatermarkConfig(initialWatermarkConfig ?? DEFAULT_WATERMARK_CONFIG);
    setKaraokeConfig(initialKaraokeConfig ?? DEFAULT_KARAOKE_CONFIG);
  // Delayed key: changes ONE RENDER AFTER the data is ready.
    // This ensures TimelineEditor remounts only when clips/audioEdits/etc. are updated.
    setTimelineResetKey(localeReadyKey ?? '');
  }, [localeReadyKey, initialClips, initialWatermarkConfig, initialKaraokeConfig, momentLayout.timeline?.audioEdits]);

  // Refresh video clip URLs from latest signed URLs (avoid expired links)
  useEffect(() => {
    if (availableVideos.length === 0) return;

    setClips((prev) => {
      let changed = false;
      const updated = prev.map((clip) => {
        if (clip.type !== 'video') return clip;
        const match = availableVideos.find((v) => v.momentId === clip.momentId);
        if (!match?.videoUrl) return clip;
        const nextThumbnail = match.thumbnailUrl || clip.thumbnailUrl;
        if (clip.videoUrl === match.videoUrl && nextThumbnail === clip.thumbnailUrl) {
          return clip;
        }
        changed = true;
        return {
          ...clip,
          videoUrl: match.videoUrl,
          thumbnailUrl: nextThumbnail,
        };
      });

      return changed ? updated : prev;
    });
  }, [availableVideos]);

  // Note: User-uploaded video clips (gdriveFileId) are restored to a proxy URL
  // by `dataToVideoClip` in migration.ts. The proxy URL is then resolved to a
  // blob URL by the central `useRemotionAssetResolution` hook below — single
  // egress-free path shared with images and audio.

  // Initialize audio edits from momentLayout.timeline.audioEdits
  useEffect(() => {
    const savedAudioEdits = momentLayout.timeline?.audioEdits;
    if (savedAudioEdits && Object.keys(savedAudioEdits).length > 0) {
      const map = new Map<string, { segments: any[]; audioUrl: string; audioDuration: number }>();
      Object.entries(savedAudioEdits).forEach(([sectionId, data]) => {
        map.set(sectionId, data);
      });
      setAudioEditsBySection(map);
    }
  }, [momentLayout.timeline?.audioEdits]);

  // Track clips from TimelineEditor (when user moves, resizes, splits clips, or changes animation)
  // TimelineEditor is the single source of truth for clips
  const handleClipsChange = useCallback((newClips: TimelineClip[]) => {
    console.log(`[TimelineEditorModal:${bookId}] Clips updated: ${newClips.length}`);
    setClips(newClips);
    // Notify parent for persistence
    onClipsChange?.(newClips);
  }, [onClipsChange, bookId]);

  // Handle clip selection from TimelineEditor
  const handleClipSelect = useCallback((clip: TimelineClip | null) => {
    setSelectedClipId(clip?.id ?? null);
    // Deselect TTS segment and close watermark panel when selecting a clip (mutually exclusive)
    if (clip) {
      setSelectedTtsSegment(null);
      setShowWatermarkPanel(false);
    }
  }, []);

  // Close animation editor
  const handleCloseAnimationEditor = useCallback(() => {
    setSelectedClipId(null);
  }, []);

  // Handle vertical resize between preview and timeline
  const handlePreviewResize = useCallback((deltaY: number) => {
    setPreviewHeight((prev) => {
      const newHeight = prev + deltaY;
      return Math.max(MIN_PREVIEW_HEIGHT, Math.min(MAX_PREVIEW_HEIGHT, newHeight));
    });
  }, []);

  // Get selected clip and previous clip for animation editor
  const selectedClip = useMemo(
    () => (selectedClipId ? clips.find((c) => c.id === selectedClipId) ?? null : null),
    [clips, selectedClipId]
  );

  const previousClip = useMemo(() => {
    if (!selectedClip || !isImageClip(selectedClip)) return null;
    const sortedImageClips = clips.filter(isImageClip).sort((a, b) => a.startTime - b.startTime);
    const currentIndex = sortedImageClips.findIndex((c) => c.id === selectedClip.id);
    return currentIndex > 0 ? sortedImageClips[currentIndex - 1] : null;
  }, [clips, selectedClip]);

  const nextClip = useMemo(() => {
    if (!selectedClip) return null;
    const sortedClips = [...clips].sort((a, b) => a.startTime - b.startTime);
    const currentIndex = sortedClips.findIndex((c) => c.id === selectedClip.id);
    return currentIndex >= 0 && currentIndex < sortedClips.length - 1
      ? sortedClips[currentIndex + 1]
      : null;
  }, [clips, selectedClip]);

  // Handle clip animation update from sidepanel - goes through TimelineEditor's ref
  // This ensures TimelineEditor's internal state is the source of truth
  const handleClipAnimationUpdate = useCallback((clipId: string, animation: ClipAnimation) => {
    // Call TimelineEditor's setClipAnimation via ref
    // This will update TimelineEditor's internal state and trigger onClipsChange
    timelineEditorRef.current?.setClipAnimation(clipId, animation);
  }, []);

  // Handle video settings update from sidepanel (Story 6)
  const handleVideoSettingsUpdate = useCallback((clipId: string, settings: VideoClipSettings) => {
    timelineEditorRef.current?.setVideoSettings(clipId, settings);
  }, []);

  // Handle link state change from animation editor sidepanel
  const handleLinkChange = useCallback((linkedToClipId: string | null) => {
    if (!selectedClipId) return;
    timelineEditorRef.current?.setClipLink(selectedClipId, linkedToClipId);
  }, [selectedClipId]);

  // Handle audio settings update from sidepanel (SFX/Music)
  const handleAudioSettingsUpdate = useCallback((settings: AudioSettings) => {
    if (!selectedClipId) return;
    timelineEditorRef.current?.setAudioSettings(selectedClipId, settings);
  }, [selectedClipId]);

  // Handle overlay settings update from sidepanel
  const handleOverlaySettingsUpdate = useCallback((settings: OverlaySettings) => {
    if (!selectedClipId) return;
    timelineEditorRef.current?.setOverlaySettings(selectedClipId, settings);
  }, [selectedClipId]);

  // Handle overlay animation update from sidepanel
  const handleOverlayAnimationUpdate = useCallback((clipId: string, animation: import('./TimelineEditor.types').ClipAnimation) => {
    timelineEditorRef.current?.setOverlayAnimation(clipId, animation);
  }, []);

  // Handle text overlay settings update from sidepanel
  const handleTextOverlaySettingsUpdate = useCallback((settings: TextOverlaySettings) => {
    if (!selectedClipId) return;
    timelineEditorRef.current?.setTextOverlaySettings(selectedClipId, settings);
  }, [selectedClipId]);

  // Handle watermark panel open (mutually exclusive with clip/TTS/karaoke selection)
  const handleOpenWatermarkPanel = useCallback(() => {
    setShowWatermarkPanel(true);
    setShowKaraokePanel(false);
    setSelectedClipId(null);
    setSelectedTtsSegment(null);
  }, []);

  // Handle watermark config update
  const handleWatermarkUpdate = useCallback((config: WatermarkConfig) => {
    setWatermarkConfig(config);
    onWatermarkChange?.(config);
  }, [onWatermarkChange]);

  // Handle karaoke panel open (mutually exclusive with clip/TTS/watermark selection)
  const handleOpenKaraokePanel = useCallback(() => {
    setShowKaraokePanel(true);
    setShowWatermarkPanel(false);
    setSelectedClipId(null);
    setSelectedTtsSegment(null);
  }, []);

  // Handle karaoke config update
  const handleKaraokeUpdate = useCallback((config: KaraokeConfig) => {
    setKaraokeConfig(config);
    onKaraokeChange?.(config);
  }, [onKaraokeChange]);

  // Handle image track reset: redistribute images evenly across TTS audio per section
  const handleResetImageClips = useCallback(() => {
    if (!illustrationData?.sections) return;

    // Build sections map
    const sectionsMap: Record<string, SectionIllustration> = {};
    for (const [sectionId, sectionData] of Object.entries(illustrationData.sections)) {
      if (isSectionIllustration(sectionData)) {
        sectionsMap[sectionId] = sectionData;
      }
    }

    // Build TTS durations map
    const ttsDurations: Record<string, number> = {};
    for (const ch of chapters) {
      if (ch.audioDurationMs) {
        ttsDurations[ch.id] = ch.audioDurationMs / 1000;
      }
    }

    const sectionOrder = chapters.map((ch) => ch.id);

    // Regenerate image clips from scratch (even distribution)
    const freshImageClips = momentLayoutToClips({
      momentLayout,
      sections: sectionsMap,
      ttsDurations,
      sectionOrder,
    });

    // Preserve non-image clips (videos, SFX, music, overlays, text overlays)
    const nonImageClips = clips.filter((c) => c.type !== 'image');
    const mergedClips = [...freshImageClips, ...nonImageClips];

    // Set via ref (updates TimelineEditor internal state → triggers onClipsChange)
    timelineEditorRef.current?.setClips(mergedClips);
    // Also update local state for preview
    setClips(mergedClips);
  }, [illustrationData, chapters, momentLayout, clips]);

  // Handle TTS segment selection (mutually exclusive with clip selection)
  const handleTtsSegmentSelect = useCallback((segment: AudioSegment | null) => {
    setSelectedTtsSegment(segment);
    if (segment) setSelectedClipId(null);
  }, []);

  // Pending TTS segment settings update (passed down to TimelineEditor → TTSTrack)
  const [pendingTtsSegmentUpdate, setPendingTtsSegmentUpdate] = useState<{ segmentId: string; updates: Partial<AudioSettings>; timestamp: number } | null>(null);

  // Handle TTS segment settings update
  const handleTtsSettingsUpdate = useCallback((settings: AudioSettings) => {
    if (!selectedTtsSegment) return;
    setSelectedTtsSegment((prev) =>
      prev ? { ...prev, volume: settings.volume, playbackRate: settings.playbackRate, fadeIn: settings.fadeIn, fadeOut: settings.fadeOut } : null
    );
    // Propagate to TTSTrack's segment state via TimelineEditor
    setPendingTtsSegmentUpdate({
      segmentId: selectedTtsSegment.id,
      updates: { volume: settings.volume, playbackRate: settings.playbackRate, fadeIn: settings.fadeIn, fadeOut: settings.fadeOut },
      timestamp: Date.now(),
    });
  }, [selectedTtsSegment]);

  // Get current playhead position in seconds (for inserting new clips at playhead)
  const getInsertTime = useCallback((): number => {
    const frame = playerRef.current?.getCurrentFrame() ?? 0;
    return frame / FPS;
  }, []);

  // Seek the Remotion Player to a specific time
  const seekPlayerTo = useCallback((time: number) => {
    const frame = Math.round(time * FPS);
    playerRef.current?.seekTo(frame);
  }, []);

  // Handle track context menu actions (right-click "Add" on tracks)
  const handleTrackContextAction = useCallback((action: string, insertTime: number) => {
    // Seek playhead to click position so getInsertTime() returns the right value
    seekPlayerTo(insertTime);

    switch (action) {
      case 'add-image':
        setShowImagePickerModal(true);
        break;
      case 'add-video':
        setShowVideoPickerModal(true);
        break;
      case 'add-sfx':
        setShowSFXPickerModal(true);
        break;
      case 'add-music':
        setShowMusicPickerModal(true);
        break;
      case 'add-overlay':
        setShowOverlayPickerModal(true);
        break;
      case 'add-text':
        setShowTextOverlayCreatorModal(true);
        break;
    }
  }, [seekPlayerTo]);

  // Handle adding a video from the video picker modal
  const handleAddVideo = useCallback((video: AvailableVideo) => {
    const insertTime = getInsertTime();

    // Create a new video clip at the current playhead position
    const newClip = createVideoClip({
      videoUrl: video.videoUrl,
      momentId: video.momentId,
      sectionId: video.sectionId,
      title: video.momentTitle,
      startTime: insertTime,
      originalDuration: video.durationSeconds,
      thumbnailUrl: video.thumbnailUrl,
      gdriveFileId: video.storagePath,
    });

    // Add the clip via TimelineEditor's ref
    timelineEditorRef.current?.addClip(newClip);

    // Also update local state for the preview
    setClips((prev) => [...prev, newClip]);
  }, [getInsertTime]);

  // Handle adding an SFX from the SFX picker modal (Story 7: SFX Track)
  const handleAddSFX = useCallback((sfx: import('./components/SFXPickerModal').SFXFile) => {
    const insertTime = getInsertTime();

    // Create a new SFX clip at the current playhead position
    const newClip: import('./TimelineEditor.types').SFXTimelineClip = {
      id: `sfx-clip-${Date.now()}`,
      type: 'sfx',
      sfxUrl: sfx.url,
      gdriveFileId: sfx.gdriveFileId,
      title: sfx.name,
      category: sfx.category,
      startTime: insertTime,
      endTime: insertTime + (sfx.durationSeconds || 3), // Default 3s if duration unknown
      duration: sfx.durationSeconds || 3,
      volume: 1.0,
      playbackRate: 1.0,
    };

    // Add the clip via TimelineEditor's ref
    timelineEditorRef.current?.addClip(newClip);

    // Also update local state for the preview
    setClips((prev) => [...prev, newClip]);

    // Close the modal
    setShowSFXPickerModal(false);
  }, [getInsertTime]);

  // Handle adding a music clip from the Music picker modal
  const handleAddMusic = useCallback((music: import('./components/MusicPickerModal').MusicFile) => {
    const insertTime = getInsertTime();

    const newClip: import('./TimelineEditor.types').MusicTimelineClip = {
      id: `music-clip-${Date.now()}`,
      type: 'music',
      musicUrl: music.url,
      gdriveFileId: music.gdriveFileId,
      title: music.name,
      category: music.category,
      startTime: insertTime,
      endTime: insertTime + (music.durationSeconds || 30), // Default 30s if duration unknown
      duration: music.durationSeconds || 30,
      volume: 0.5, // Default lower volume for background music
      playbackRate: 1.0,
    };

    timelineEditorRef.current?.addClip(newClip);
    setClips((prev) => [...prev, newClip]);
    setShowMusicPickerModal(false);
  }, [getInsertTime]);

  // Handle adding an overlay from the overlay picker modal
  const handleAddOverlay = useCallback((overlay: import('@/lib/services/overlayStorage.service').OverlayFile) => {
    const insertTime = getInsertTime();

    const newClip: OverlayTimelineClip = {
      id: `overlay-clip-${Date.now()}`,
      type: 'overlay',
      overlayUrl: overlay.url,
      title: overlay.name.replace(/\.\w+$/, ''),
      category: overlay.category,
      startTime: insertTime,
      endTime: insertTime + 5, // Default 5s duration
      duration: 5,
      positionX: 0.5, // Center
      positionY: 0.5, // Center
      scale: 1.0,
      opacity: 1.0,
    };

    timelineEditorRef.current?.addClip(newClip);
    setClips((prev) => [...prev, newClip]);
    setShowOverlayPickerModal(false);
  }, [getInsertTime]);

  // Handle adding a text overlay from the text overlay creator modal
  const handleAddTextOverlay = useCallback((result: TextOverlayCreatorResult) => {
    const insertTime = getInsertTime();

    const newClip: TextOverlayTimelineClip = {
      id: `text-overlay-clip-${Date.now()}`,
      type: 'text-overlay',
      title: result.text.slice(0, 30),
      text: result.text,
      startTime: insertTime,
      endTime: insertTime + 5, // Default 5s duration
      duration: 5,
      fontFamily: result.fontFamily,
      fontSize: result.fontSize,
      fontWeight: 'bold',
      fontStyle: 'normal',
      textAlign: 'center',
      lineHeight: 1.4,
      letterSpacing: 0,
      textColor: result.textColor,
      backgroundColor: result.backgroundColor,
      backgroundEnabled: result.backgroundEnabled,
      backgroundPadding: 16,
      backgroundBorderRadius: 8,
      textShadowEnabled: true,
      textShadowColor: '#000000',
      textShadowBlur: 4,
      textShadowOffsetX: 0,
      textShadowOffsetY: 2,
      positionX: 0.5,
      positionY: 0.5,
      scale: 1.0,
      opacity: 1.0,
      entryTransition: { type: 'fade-black', duration: 0.5 },
      exitTransition: { type: 'fade-black', duration: 0.5 },
    };

    timelineEditorRef.current?.addClip(newClip);
    setClips((prev) => [...prev, newClip]);
    setShowTextOverlayCreatorModal(false);
  }, [getInsertTime]);

  // Handle adding an image from the image picker modal (Story 2: Multi-Section Image Support)
  const handleAddImage = useCallback((moment: AvailableMoment) => {
    // Trigger reactive aspect-ratio detection — useImageElement resolves the
    // GDrive fileId via the blob cache; the effect above writes the result.
    setPendingAspectDetect({
      sectionId: moment.sectionId,
      momentId: moment.momentId,
      imageUrl: moment.imageUrl,
    });

    const insertTime = getInsertTime();

    // Create a new image clip at the current playhead position
    const newClip: ImageTimelineClip = {
      id: `clip-${Date.now()}`,
      type: 'image',
      momentId: moment.momentId,
      sectionId: moment.sectionId,
      imageUrl: moment.imageUrl,
      title: moment.momentTitle,
      startTime: insertTime,
      endTime: insertTime + 5, // Default 5s duration
      duration: 5,
      animation: { ...DEFAULT_ANIMATION },
    };

    // Add the clip via TimelineEditor's ref
    timelineEditorRef.current?.addClip(newClip);

    // Also update local state for the preview
    setClips((prev) => [...prev, newClip]);

    // Close the modal
    setShowImagePickerModal(false);
  }, [getInsertTime]);

  // Handle replacing an image on an existing clip (keeps all properties like duration, animation, etc.)
  // MUST be synchronous — async breaks React 19 state batching and prevents save from triggering.
  const handleReplaceImage = useCallback((moment: AvailableMoment) => {
    if (!replaceTargetClipId) return;

    // Update only the displayed image; keep momentId/sectionId so the clip stays bound to its
    // original moment and "Follow active" can resolve back to that moment's active image.
    const updated = clips.map((clip) => {
      if (clip.id !== replaceTargetClipId || clip.type !== 'image') return clip;
      return {
        ...clip,
        imageUrl: moment.imageUrl,
        imageReplaced: true,
        imageMode: 'static' as const,
      };
    });

    // Set via ref FIRST (updates TimelineEditor internal state → triggers onClipsChange)
    // Same pattern as handleResetImageClips
    timelineEditorRef.current?.setClips(updated);
    // Also update local state for preview
    setClips(updated);

    // Close modal and clear replace state AFTER clip updates
    setShowImagePickerModal(false);
    setReplaceTargetClipId(null);
    setReplaceTargetClipImageUrl(null);

    // Trigger reactive aspect-ratio detection (same path as handleAddImage)
    setPendingAspectDetect({
      sectionId: moment.sectionId,
      momentId: moment.momentId,
      imageUrl: moment.imageUrl,
    });
  }, [replaceTargetClipId, clips]);

  // Open ImagePickerModal in replace mode (triggered from context menu)
  const handleClipReplaceImage = useCallback((clipId: string) => {
    setReplaceTargetClipId(clipId);
    const targetClip = clips.find((c) => c.id === clipId);
    setReplaceTargetClipImageUrl(targetClip?.type === 'image' ? targetClip.imageUrl : null);
    setShowImagePickerModal(true);
  }, [clips]);

  // Open CreateVariantModal from ImagePickerModal
  const handleOpenVariantCreator = useCallback((moment: AvailableMoment) => {
    setVariantTarget(moment);
    setShowImagePickerModal(false);
  }, []);

  // Variant creation handler (mirrors ChapterDetail pattern)
  const handleCreateVariant = useCallback(async (data: CreateVariantData) => {
    if (!variantTarget) return;

    const aspectRatio = '16:9' as '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

    sectionImages.generateVariant(
      variantTarget.sectionId,
      variantTarget.momentId,
      {
        sourceImageStoragePath: data.sourceImageStoragePath,
        variationPrompt: data.variationPrompt,
        aspectRatio,
      }
    );

    setVariantTarget(null);
    setShowImagePickerModal(true);
  }, [variantTarget, sectionImages]);

  // Animation variant handler (sequential image chain)
  const handleCreateAnimationVariant = useCallback((data: CreateAnimationVariantData) => {
    if (!variantTarget) return;

    const aspectRatio = '16:9' as '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

    sectionImages.generateAnimationVariants(
      variantTarget.sectionId,
      variantTarget.momentId,
      {
        sourceImageStoragePath: data.sourceImageStoragePath,
        prompts: data.prompts,
        aspectRatio,
      }
    );

    setVariantTarget(null);
    setShowImagePickerModal(true);
  }, [variantTarget, sectionImages]);

  // Step-by-step animation handler: generates a single step and returns result
  const handleGenerateAnimationStep = useCallback(async (prompt: string, sourceStoragePath: string) => {
    if (!variantTarget) throw new Error('No variant target');

    const aspectRatio = '16:9' as '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

    return sectionImages.generateSingleAnimationStep(
      variantTarget.sectionId,
      variantTarget.momentId,
      {
        sourceImageStoragePath: sourceStoragePath,
        prompt,
        aspectRatio,
      }
    );
  }, [variantTarget, sectionImages]);

  // Promote variant to base image
  const handlePromoteToBase = useCallback(async (jobId: string) => {
    if (!variantTarget) return;

    setIsPromoting(true);
    try {
      const response = await apiFetch('/api/images/promote-to-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to promote variant');
      }

      window.dispatchEvent(new CustomEvent('moment-image-swap', {
        detail: {
          sectionId: variantTarget.sectionId,
          momentId: variantTarget.momentId,
          imageData: data.image,
        },
      }));

      toast.success(t('illustration.promotedToBase', 'Variant promoted to base image'));
      setVariantTarget(null);
      setShowImagePickerModal(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Promote failed';
      toast.error(message);
    } finally {
      setIsPromoting(false);
    }
  }, [variantTarget, t]);

  // Swap variant with base
  const handleSwapWithBase = useCallback(async (variantJobId: string, baseJobId: string) => {
    if (!variantTarget) return;

    setIsPromoting(true);
    try {
      const response = await apiFetch('/api/images/promote-to-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: variantJobId, mode: 'swap', baseJobId }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to swap variant with base');
      }

      window.dispatchEvent(new CustomEvent('moment-image-swap', {
        detail: {
          sectionId: variantTarget.sectionId,
          momentId: variantTarget.momentId,
          imageData: data.image,
        },
      }));

      toast.success(t('illustration.swappedWithBase', 'Variant swapped with base image'));
      setVariantTarget(null);
      setShowImagePickerModal(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Swap failed';
      toast.error(message);
    } finally {
      setIsPromoting(false);
    }
  }, [variantTarget, t]);

  // Get IDs of videos already on the timeline (to show indicator in picker)
  const existingVideoMomentIds = useMemo(() => {
    return clips
      .filter((c) => c.type === 'video')
      .map((c) => c.momentId);
  }, [clips]);

  // Fetch batch image history for variant support in Image Picker
  const batchHistory = useImageHistoryBatch({
    bookId,
    enabled: visible, // Only fetch when modal is visible
  });

  // Refetch batch history when a variant image completes
  useEffect(() => {
    const handler = () => { batchHistory.refetch(); };
    window.addEventListener('section-image-completed', handler);
    return () => window.removeEventListener('section-image-completed', handler);
  }, [batchHistory.refetch]);

  // Build available moments (images) for Image Picker (Story 2: Multi-Section Image Support)
  // Enhanced with full history images for proper base/variant grouping
  const availableMoments: AvailableMoment[] = useMemo(() => {
    const moments: AvailableMoment[] = [];

    if (!illustrationData?.sections) return moments;

    for (const chapter of chapters) {
      const sectionData = illustrationData.sections[chapter.id];
      if (!sectionData || !isSectionIllustration(sectionData)) continue;

      for (const moment of sectionData.moments || []) {
        if (!moment.image?.imageUrl) continue;

        // Get ALL images from batch history for this moment
        const allHistoryImages = batchHistory.moments[moment.id] || [];
        const historyImages = allHistoryImages.map((img) => ({
          id: img.id,
          imageUrl: img.signedUrl,
          storagePath: img.storagePath,
          variantOf: img.variantOf,
          variantPrompt: img.variantPrompt,
          createdAt: img.createdAt,
          isCurrent: img.isCurrent,
        }));

        moments.push({
          momentId: moment.id,
          sectionId: chapter.id,
          sectionName: chapter.name,
          momentTitle: moment.title || moment.description.slice(0, 50),
          imageUrl: moment.image.imageUrl,
          activeStoragePath: moment.image.storagePath,
          historyImages: historyImages.length > 0 ? historyImages : undefined,
        });
      }
    }

    return moments;
  }, [illustrationData, chapters, batchHistory.moments]);

  // Convert availableMoments to MomentImageOption[] for use as reference images inside CreateVariantModal.
  // Each moment's historyImages (already fetched via batchHistory) become the `variants` array.
  const momentImageOptionsForRef = useMemo((): MomentImageOption[] => {
    return availableMoments.map((moment): MomentImageOption => {
      const variantImages = (moment.historyImages || [])
        .filter((img) => img.storagePath !== moment.activeStoragePath)
        .map((img) => ({
          id: img.id,
          imageUrl: img.imageUrl,
          storagePath: img.storagePath,
          variantPrompt: img.variantPrompt,
        }));
      return {
        id: moment.momentId,
        title: moment.momentTitle,
        description: moment.momentTitle,
        storagePath: moment.activeStoragePath || '',
        imageUrl: moment.imageUrl,
        sectionId: moment.sectionId,
        sectionName: moment.sectionName,
        variants: variantImages.length > 0 ? variantImages : undefined,
      };
    });
  }, [availableMoments]);

  // Toggle imageMode between 'live' and 'static' for an image clip
  const handleToggleImageMode = useCallback((clipId: string) => {
    const updated = clips.map((clip) => {
      if (clip.id !== clipId || clip.type !== 'image') return clip;
      const newMode: 'live' | 'static' = (clip.imageMode ?? 'live') === 'static' ? 'live' : 'static';
      if (newMode === 'live') {
        // Read directly from the ref so we always get the freshest illustrationData
        const currentData = illustrationDataRef.current;
        const sectionData = currentData?.sections?.[clip.sectionId];
        const moment = isSectionIllustration(sectionData)
          ? sectionData.moments?.find((m) => m.id === clip.momentId)
          : undefined;
        const activeImageUrl = moment?.image?.imageUrl ?? undefined;
        return { ...clip, imageMode: 'live' as const, imageUrl: activeImageUrl ?? clip.imageUrl };
      }
      return { ...clip, imageMode: 'static' as const };
    });
    timelineEditorRef.current?.setClips(updated);
    setClips(updated);
  }, [clips]);

  // Get IDs of images already on the timeline (to show indicator in picker)
  const existingImageMomentIds = useMemo(() => {
    return clips
      .filter((c) => c.type === 'image')
      .map((c) => c.momentId);
  }, [clips]);

  // Convert audioEditsBySection Map to audioSegmentsBySection format for useTimelineScenes
  const audioSegmentsBySection = useMemo(() => {
    const map = new Map<string, Array<{
      id: string;
      sourceStart: number;
      sourceEnd: number;
      timelineStart: number;
      timelineEnd: number;
      playbackRate: number;
      volume?: number;
      fadeIn?: { duration: number };
      fadeOut?: { duration: number };
    }>>();

    audioEditsBySection.forEach((data, sectionId) => {
      if (data.segments && data.segments.length > 0) {
        map.set(sectionId, data.segments);
      }
    });

    return map;
  }, [audioEditsBySection]);

  // Pre-load section audio through the shared blob-cache so the Remotion
  // `<Audio>` element never sees a `drive.google.com/uc?…` URL. Same
  // pattern as VideoDetail — zero Railway egress, zero CORS issues.
  const audioMediaRefs = useMemo<MediaRef[]>(() => {
    const refs: MediaRef[] = [];
    const seen = new Set<string>();
    const push = (r: MediaRef | null | undefined) => {
      if (!r || r.kind !== 'gdrive' || seen.has(r.fileId)) return;
      seen.add(r.fileId);
      refs.push(r);
    };
    for (const ch of chapters) {
      if (ch.hasAudio && ch.audioMediaRef) push(ch.audioMediaRef);
    }
    // SFX / Music user-uploads: resolve blob URLs through the same batch so
    // the Remotion `<Audio>` element receives a blob: URL instead of an empty
    // string (or a `drive.google.com/uc?…` URL that would prompt for login).
    for (const c of clips) {
      if ((c.type === 'sfx' || c.type === 'music') && c.gdriveFileId) {
        push({ kind: 'gdrive', fileId: c.gdriveFileId, cachePolicy: 'immutable-long' });
      }
    }
    return refs;
  }, [chapters, clips]);
  const { urlMap: audioBlobUrls, allReady: audioBlobsReady } = useGDriveMediaBatch(audioMediaRefs);

  // Build scenes for Remotion Player using useTimelineScenes (Single Source of Truth)
  const { scenes, totalDurationFrames, sfxTracks, musicTracks, overlayTracks, textOverlayTracks, sectionAudioTracks } = useTimelineScenes({
    clips,
    chapters,
    audioSegmentsBySection,
    audioBlobUrls,
  });

  // Calculate total duration
  const totalDuration = totalDurationFrames > 0 ? totalDurationFrames : calculateTotalDuration(scenes);
  const totalDurationSeconds = totalDuration / FPS;

  // Collect ALL audio sources from chapters with audio (Multi-Section Support)
  const audioSources = useMemo(() => {
    const sources: import('./TimelineEditor.types').AudioSource[] = [];

    for (const ch of chapters) {
      if (!ch.hasAudio || !ch.audioMediaRef) continue;

      const sectionIndex = chapters.findIndex((c) => c.id === ch.id);
      sources.push({
        sectionId: ch.id,
        sectionLabel: `S${sectionIndex + 1}`,
        audioMediaRef: ch.audioMediaRef,
        audioDuration: (ch.audioDurationMs || 0) / 1000,
      });
    }

    return sources;
  }, [chapters]);

  // Initial segments grouped by section (Multi-Section Support)
  const initialAudioSegmentsBySection = useMemo(() => {
    const map = new Map<string, import('./TimelineEditor.types').AudioSegment[]>();

    audioEditsBySection.forEach((data, sectionId) => {
      if (data.segments) {
        map.set(sectionId, data.segments);
      }
    });

    return map;
  }, [audioEditsBySection]);

  // Handle audio edit data changes from TimelineEditor TTS track (Multi-Section Support)
  const handleAudioEditDataChange = useCallback((sectionId: string, data: { segments: any[]; audioUrl: string; audioDuration: number }) => {
    // Update local state for preview
    setAudioEditsBySection((prev) => {
      const updated = new Map(prev);
      updated.set(sectionId, data);
      return updated;
    });
    // Notify parent for persistence
    onAudioEditDataChange?.(sectionId, data);
  }, [onAudioEditDataChange]);

  // Map per-section source-relative word timestamps to absolute timeline positions,
  // correctly accounting for the user's audio segment arrangement (cuts, playback rate).
  const karaokeConfigForPlayer = useMemo<typeof karaokeConfig | undefined>(() => {
    if (!karaokeConfig.enabled) return undefined;
    if (!karaokeTimestamps || karaokeTimestamps.length === 0) return undefined;

    const perSection: Record<string, Array<{ word: string; start: number; end: number }>> = {};
    for (const sec of karaokeTimestamps) {
      perSection[sec.sectionId] = sec.wordTimestamps;
    }

    const unified = buildUnifiedKaraokeTimestamps(perSection, sectionAudioTracks);
    if (!unified) return undefined;
    return { ...karaokeConfig, sectionTimestamps: { 'unified-timeline': unified } };
  }, [karaokeConfig, karaokeTimestamps, sectionAudioTracks]);

  // Resolve EVERY Remotion-Player asset (scenes + tracks + overlays) to
  // blob URLs via the shared cache. Player is gated on `isMediaReady` so
  // no `<Img>`/`<Audio>`/`<OffthreadVideo>` in the composition ever fetches
  // a Railway-proxy URL (the composition runs in the browser's own fetch
  // context, which can't present the internal-proxy secret header).
  const {
    allReady: isMediaReady,
    anyNeedsAuth: mediaNeedsAuth,
    progress: prefetchProgress,
    resolvedScenes,
    resolvedSectionAudioTracks: resolvedSectionAudio,
    resolvedSfxTracks: resolvedSfx,
    resolvedMusicTracks: resolvedMusic,
    resolvedOverlayTracks: resolvedOverlays,
  } = useRemotionAssetResolution({
    scenes,
    sectionAudioTracks,
    sfxTracks,
    musicTracks,
    overlayTracks,
  });
  // Audio gate: the section-audio blobs are loaded by a separate batch
  // (see audioMediaRefs above) so the generic resolver only sees `blob:`
  // URLs in the tracks and passes them through. Combine both signals so
  // the Player only mounts after every audio track is playable.
  const hasAudioToLoad = audioMediaRefs.length > 0;
  const audioReady = !hasAudioToLoad || audioBlobsReady;
  const isMediaPrefetching = (!isMediaReady || !audioReady) && !mediaNeedsAuth;

  // Remotion Player props
  const inputProps: StoryVideoProps = useMemo(() => ({
    scenes: resolvedScenes,
    sfxTracks: resolvedSfx,
    musicTracks: resolvedMusic,
    overlayTracks: resolvedOverlays,
    textOverlayTracks,
    sectionAudioTracks: resolvedSectionAudio,
    watermark: watermarkConfig.enabled ? watermarkConfig : undefined,
    karaokeConfig: karaokeConfigForPlayer,
  }), [resolvedScenes, resolvedSfx, resolvedMusic, resolvedOverlays, textOverlayTracks, resolvedSectionAudio, watermarkConfig, karaokeConfigForPlayer]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!visible) return;

    const anySubModalOpen =
      showVideoPickerModal ||
      showImagePickerModal ||
      showSFXPickerModal ||
      showMusicPickerModal ||
      showOverlayPickerModal ||
      showTextOverlayCreatorModal;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.code === 'Space' && !anySubModalOpen && playerRef.current) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if ((e.target as HTMLElement)?.isContentEditable) return;
        e.preventDefault();
        playerRef.current.toggle();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose, showVideoPickerModal, showImagePickerModal, showSFXPickerModal, showMusicPickerModal, showOverlayPickerModal, showTextOverlayCreatorModal, playerRef]);

  if (!visible || !isClient) return null;

  const formatConfig = VIDEO_FORMATS['16:9'];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('export.timelineEditor.title', 'Timeline Editor')}
      className="fixed inset-0 bg-black/90 flex flex-col z-[9999] animate-in fade-in duration-200"
    >
      {/* Main content: horizontal flex with sidepanel on right */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Preview + Timeline (vertical stack) */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Preview area: player + action buttons column */}
          <div
            className="flex-shrink-0 bg-black flex p-4 gap-3"
            style={{ height: previewHeight }}
          >
            {/* Player preview */}
            <div className="flex-1 flex justify-center items-center min-w-0">
              <div
                className="rounded-lg overflow-hidden border border-border h-full"
                style={{ aspectRatio: '16/9', maxWidth: '100%', maxHeight: '100%' }}
              >
                {scenes.length > 0 ? (
                  <div className="relative w-full h-full">
                    {mediaNeedsAuth ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-10 rounded-lg p-6">
                        <ReconnectGDriveBanner />
                      </div>
                    ) : (
                      <>
                        {/* Mount the Player only after every referenced asset has
                            resolved to a blob URL — prevents the browser-side
                            composition from issuing unauthorised proxy requests. */}
                        {isMediaReady && audioReady ? (
                          <Player
                            ref={playerRef}
                            component={StoryVideo as any}
                            inputProps={inputProps as any}
                            durationInFrames={Math.max(1, totalDuration)}
                            compositionWidth={formatConfig.width}
                            compositionHeight={formatConfig.height}
                            fps={FPS}
                            controls
                            spaceKeyToPlayOrPause={false}
                            style={{ width: '100%', height: '100%' }}
                          />
                        ) : null}
                        {isMediaPrefetching && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-10 rounded-lg">
                            <Film className="h-8 w-8 text-violet-400 animate-pulse" />
                            <p className="text-sm text-text-muted mt-3">
                              {t('export.loadingAudio', 'Loading assets {{loaded}}/{{total}}...', {
                                loaded: prefetchProgress.loaded,
                                total: prefetchProgress.total,
                              })}
                            </p>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-text-muted bg-surface">
                    {t('export.timelineEditor.noScenes', 'No scenes available. Add images and audio to sections.')}
                  </div>
                )}
              </div>
            </div>
            {/* Action buttons (column) + close */}
            <div className="flex-shrink-0 flex flex-col gap-2">
              {/* Close timeline editor button (top-right) */}
              <RichTooltip content={t('common.close', 'Close (Esc)')} size="compact">
              <button
                onClick={onClose}
                className="p-2 text-text-primary bg-panel/80 hover:bg-red-600 hover:text-white rounded-lg transition-colors self-end"
              >
                <X className="w-5 h-5" />
              </button>
              </RichTooltip>
              {/* Language dropdown (TR04) */}
              {activeLocale && nativeLocale && availableLocales && onLocaleChange && (
                <LanguageDropdown
                  activeLocale={activeLocale}
                  nativeLocale={nativeLocale}
                  availableLocales={availableLocales}
                  onChange={onLocaleChange}
                />
              )}
              {availableMoments.length > 0 && (
                <Button
                  variant="nav"
                  size="sm"
                  onClick={() => setShowImagePickerModal(true)}
                  title={t('export.timelineEditor.addImageTooltip', 'Add an image clip to the timeline')}
                >
                  <ImageIcon className="w-4 h-4 mr-1.5" />
                  {t('export.timelineEditor.addImage', 'Image')}
                </Button>
              )}
              <Button
                variant="nav"
                size="sm"
                onClick={() => setShowVideoPickerModal(true)}
                title={t('export.timelineEditor.addVideoTooltip', 'Add a video clip to the timeline')}
              >
                <Film className="w-4 h-4 mr-1.5" />
                {t('export.timelineEditor.addVideo', 'Video')}
              </Button>
              <Button
                variant="nav"
                size="sm"
                onClick={() => setShowSFXPickerModal(true)}
                title={t('export.timelineEditor.addSFXTooltip', 'Add a sound effect to the timeline')}
              >
                <Volume2 className="w-4 h-4 mr-1.5" />
                {t('export.timelineEditor.addSFX', 'SFX')}
              </Button>
              <Button
                variant="nav"
                size="sm"
                onClick={() => setShowMusicPickerModal(true)}
                title={t('export.timelineEditor.addMusicTooltip', 'Add background music to the timeline')}
              >
                <Music className="w-4 h-4 mr-1.5" />
                {t('export.timelineEditor.addMusic', 'Music')}
              </Button>
              <Button
                variant="nav"
                size="sm"
                onClick={() => setShowOverlayPickerModal(true)}
                title={t('export.timelineEditor.addOverlayTooltip', 'Add an overlay effect to the timeline')}
              >
                <Layers className="w-4 h-4 mr-1.5" />
                {t('export.timelineEditor.addOverlay', 'Overlay')}
              </Button>
              <Button
                variant="nav"
                size="sm"
                onClick={() => setShowTextOverlayCreatorModal(true)}
                title="Add a text overlay (title, intro, caption)"
              >
                <Type className="w-4 h-4 mr-1.5" />
                Text
              </Button>
              <Button
                variant={watermarkConfig.enabled ? 'cta' : 'nav'}
                size="sm"
                onClick={handleOpenWatermarkPanel}
                title="Configure watermark (text or logo)"
              >
                <Shield className="w-4 h-4 mr-1.5" />
                WM
              </Button>
              {KARAOKE_ENABLED && (
                <Button
                  variant={karaokeConfig.enabled ? 'cta' : 'nav'}
                  size="sm"
                  onClick={handleOpenKaraokePanel}
                  title="Configure karaoke word-by-word subtitles"
                >
                  <MessageSquareText className="w-4 h-4 mr-1.5" />
                  Karaoke
                </Button>
              )}
            </div>
          </div>

          {/* Vertical resize handle */}
          <VerticalResizeHandle onHeightChange={handlePreviewResize} />

          {/* Timeline Editor (bottom, takes remaining space) */}
          <div className="flex-1 overflow-hidden bg-surface min-h-[200px]">
            <TimelineEditor
              key={timelineResetKey}
              ref={timelineEditorRef}
              duration={totalDurationSeconds}
              playerRef={playerRef as unknown as React.RefObject<PlayerRef>}
              fps={FPS}
              initialClips={initialClips}
              onClipsChange={handleClipsChange}
              onClipSelect={handleClipSelect}
              externalSelectedClipId={selectedClipId}
              onTtsSegmentSelect={handleTtsSegmentSelect}
              pendingTtsSegmentUpdate={pendingTtsSegmentUpdate}
              audioSources={audioSources}
              initialAudioSegmentsBySection={initialAudioSegmentsBySection}
              onAudioEditDataChange={handleAudioEditDataChange}
              onResetImageClips={handleResetImageClips}
              onClipReplaceImage={handleClipReplaceImage}
              onClipToggleImageMode={handleToggleImageMode}
              autoLinkEnabled={initialAutoLinkEnabled}
              onAutoLinkChange={onAutoLinkChange}
              showAnimationEditor={false} // Sidepanel rendered at modal level
              autoFillHeight // Auto-fill available vertical space
              onTrackContextAction={handleTrackContextAction}
              onSeekTo={seekPlayerTo}
            />
          </div>
        </div>

        {/* Right: Clip Editor Sidepanel (full height) */}
        {(selectedClip || selectedTtsSegment || showWatermarkPanel || showKaraokePanel) && (
          <div className="flex-shrink-0 border-l border-border bg-panel overflow-y-auto">
            {showKaraokePanel ? (
              <KaraokeSubtitlesPanel
                config={karaokeConfig}
                onUpdate={handleKaraokeUpdate}
                onClose={() => setShowKaraokePanel(false)}
                bookId={bookId}
                chapters={chapters}
                timestampStatus={karaokeTimestampStatus}
                totalWords={karaokeTotalWords}
                onGenerateTimestamps={(sections) => onGenerateKaraokeTimestamps?.(sections)}
                onResetTimestamps={() => onResetKaraokeTimestamps?.()}
                activeLocale={activeLocale}
                nativeLocale={nativeLocale}
              />
            ) : showWatermarkPanel ? (
              <WatermarkSettingsPanel
                config={watermarkConfig}
                onUpdate={handleWatermarkUpdate}
                onClose={() => setShowWatermarkPanel(false)}
              />
            ) : selectedClip && isImageClip(selectedClip) ? (
              <ClipAnimationEditor
                clip={selectedClip as ImageTimelineClip}
                previousClip={previousClip && isImageClip(previousClip) ? previousClip as ImageTimelineClip : null}
                onUpdate={handleClipAnimationUpdate}
                onClose={handleCloseAnimationEditor}
                rightNeighbourClip={nextClip && isImageClip(nextClip) ? nextClip as ImageTimelineClip : null}
                onLinkChange={handleLinkChange}
              />
            ) : selectedClip && isVideoClip(selectedClip) ? (
              <VideoClipEditor
                clip={selectedClip}
                onUpdate={handleVideoSettingsUpdate}
                onClose={handleCloseAnimationEditor}
              />
            ) : selectedClip && isOverlayClip(selectedClip) ? (
              <OverlayClipEditor
                clip={selectedClip as OverlayTimelineClip}
                settings={{
                  positionX: selectedClip.positionX,
                  positionY: selectedClip.positionY,
                  scale: selectedClip.scale,
                  opacity: selectedClip.opacity,
                }}
                onUpdate={handleOverlaySettingsUpdate}
                onAnimationUpdate={handleOverlayAnimationUpdate}
                onClose={handleCloseAnimationEditor}
              />
            ) : selectedClip && isTextOverlayClip(selectedClip) ? (
              <TextOverlayClipEditor
                clip={selectedClip as TextOverlayTimelineClip}
                settings={{
                  text: selectedClip.text,
                  fontFamily: selectedClip.fontFamily,
                  fontSize: selectedClip.fontSize,
                  fontWeight: selectedClip.fontWeight,
                  fontStyle: selectedClip.fontStyle,
                  textAlign: selectedClip.textAlign,
                  lineHeight: selectedClip.lineHeight,
                  letterSpacing: selectedClip.letterSpacing,
                  textColor: selectedClip.textColor,
                  backgroundColor: selectedClip.backgroundColor,
                  backgroundEnabled: selectedClip.backgroundEnabled,
                  backgroundPadding: selectedClip.backgroundPadding,
                  backgroundBorderRadius: selectedClip.backgroundBorderRadius,
                  textShadowEnabled: selectedClip.textShadowEnabled,
                  textShadowColor: selectedClip.textShadowColor,
                  textShadowBlur: selectedClip.textShadowBlur,
                  textShadowOffsetX: selectedClip.textShadowOffsetX,
                  textShadowOffsetY: selectedClip.textShadowOffsetY,
                  positionX: selectedClip.positionX,
                  positionY: selectedClip.positionY,
                  scale: selectedClip.scale,
                  opacity: selectedClip.opacity,
                  entryTransition: selectedClip.entryTransition,
                  exitTransition: selectedClip.exitTransition,
                }}
                onUpdate={handleTextOverlaySettingsUpdate}
                onClose={handleCloseAnimationEditor}
              />
            ) : selectedClip && isAudioClip(selectedClip) ? (
              <AudioClipEditor
                clipType={selectedClip.type}
                title={selectedClip.title}
                duration={selectedClip.duration}
                settings={{
                  volume: selectedClip.volume,
                  playbackRate: selectedClip.playbackRate,
                  fadeIn: selectedClip.fadeIn,
                  fadeOut: selectedClip.fadeOut,
                }}
                onUpdate={handleAudioSettingsUpdate}
                onClose={handleCloseAnimationEditor}
              />
            ) : selectedTtsSegment ? (
              <AudioClipEditor
                clipType="tts"
                title={selectedTtsSegment.label || 'TTS Segment'}
                duration={selectedTtsSegment.timelineEnd - selectedTtsSegment.timelineStart}
                settings={{
                  volume: selectedTtsSegment.volume ?? 1.0,
                  playbackRate: selectedTtsSegment.playbackRate,
                  fadeIn: selectedTtsSegment.fadeIn,
                  fadeOut: selectedTtsSegment.fadeOut,
                }}
                onUpdate={handleTtsSettingsUpdate}
                onClose={() => setSelectedTtsSegment(null)}
              />
            ) : null}
          </div>
        )}
      </div>

      {/* Video Picker Modal */}
      <VideoPickerModal
        visible={showVideoPickerModal}
        onClose={() => setShowVideoPickerModal(false)}
        availableVideos={availableVideos}
        onSelect={handleAddVideo}
        existingVideoMomentIds={existingVideoMomentIds}
        bookId={bookId}
      />

      {/* Image Picker Modal (Story 2: Multi-Section Image Support / Replace Image) */}
      <ImagePickerModal
        visible={showImagePickerModal}
        onClose={() => { setShowImagePickerModal(false); setReplaceTargetClipId(null); setReplaceTargetClipImageUrl(null); }}
        availableMoments={availableMoments}
        onSelect={replaceTargetClipId ? handleReplaceImage : handleAddImage}
        existingMomentIds={existingImageMomentIds}
        onOpenVariantCreator={handleOpenVariantCreator}
        isMomentGenerating={sectionImages.isMomentGenerating}
        title={replaceTargetClipId ? t('export.timelineEditor.replaceImage', 'Replace Image') : undefined}
        replaceTargetImageUrl={replaceTargetClipImageUrl ?? undefined}
      />

      {/* Create Variant Modal (opened from ImagePickerModal) */}
      {variantTarget && (
        <CreateVariantModal
          isOpen={!!variantTarget}
          onClose={() => { setVariantTarget(null); setShowImagePickerModal(true); }}
          currentImageStoragePath={variantTarget.activeStoragePath || ''}
          currentImageUrl={variantTarget.imageUrl}
          title={variantTarget.momentTitle}
          bookId={bookId}
          entityType="moment"
          entityId={variantTarget.momentId}
          momentId={variantTarget.momentId}
          aspectRatio="16:9"
          onCreateVariant={handleCreateVariant}
          onCreateAnimationVariant={handleCreateAnimationVariant}
          onGenerateAnimationStep={handleGenerateAnimationStep}
          onPromoteToBase={handlePromoteToBase}
          onSwapWithBase={handleSwapWithBase}
          isGenerating={sectionImages.isMomentGenerating(variantTarget.sectionId, variantTarget.momentId)}
          isPromoting={isPromoting}
          availableCharacters={characterIllustrations.characters}
          availableMomentsForRef={momentImageOptionsForRef.filter((m) => m.id !== variantTarget.momentId)}
        />
      )}

      {/* SFX Picker Modal (Story 7: SFX Track) */}
      <SFXPickerModal
        visible={showSFXPickerModal}
        onClose={() => setShowSFXPickerModal(false)}
        onSelect={handleAddSFX}
        bookId={bookId}
      />

      {/* Music Picker Modal */}
      <MusicPickerModal
        visible={showMusicPickerModal}
        onClose={() => setShowMusicPickerModal(false)}
        onSelect={handleAddMusic}
      />

      {/* Overlay Picker Modal */}
      <OverlayPickerModal
        visible={showOverlayPickerModal}
        onClose={() => setShowOverlayPickerModal(false)}
        onSelect={handleAddOverlay}
      />

      {/* Text Overlay Creator Modal */}
      <TextOverlayCreatorModal
        visible={showTextOverlayCreatorModal}
        onClose={() => setShowTextOverlayCreatorModal(false)}
        onSelect={handleAddTextOverlay}
      />
    </div>,
    document.body
  );
}

// AutoArrangeButton was removed in the R42-Closure-Sweep along with the
// Timeline-AP (videoDirector + timelineAssembly phase handlers). The button
// only rendered behind KARAOKE_ENABLED=false anyway.
