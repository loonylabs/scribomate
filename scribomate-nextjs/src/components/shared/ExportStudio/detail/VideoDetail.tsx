/**
 * VideoDetail Component
 *
 * Detail view for video preview in the Export Studio.
 * Shows format selection, subtitle toggle, section readiness, and Remotion Player.
 *
 * **ARCHITECTURE (Story 5 - Full Integration):**
 * Timeline Editor is the SINGLE SOURCE OF TRUTH for video scenes.
 * - Clips from Timeline Editor are transformed to StoryScenes via useTimelineScenes
 * - Animation settings are persisted in momentLayout.timeline
 * - VideoDetail preview and TimelineEditor preview show identical content
 *
 * NEW: AI Video mode for generating animated videos from moments using Google Veo.
 */

'use client';

import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { Film, CheckCircle, Clock, Image, Volume2, Layers, FileText, Download, Loader2, ImagePlus, Scissors } from 'lucide-react';
import { Player } from '@remotion/player';
import { useExportStudio } from '../ExportStudioContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useTranslation } from 'react-i18next';
import { StoryVideo, calculateTotalDuration } from '@/remotion/compositions/StoryVideo';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import { Button } from '@/components/design-system/Button';
import { SEOMetadataModal } from '../SEOMetadataModal';
import { ThumbnailGeneratorModal } from '../ThumbnailGeneratorModal';
import type { MomentImageOption } from '@/components/shared/ImagePicker';

import { RichTooltip } from '@/components/shared/RichTooltip';
import { useToast } from '@/lib/hooks/useToast';

import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import type { BookSection, ScribomateBookData, ThumbnailContext } from '@/types/ScribomateBookData';
import type { BookSeoMetadata, SocialOverlayMetadata, ThumbnailData, YoutubeSeoMetadata } from '@/types/series.types';
import type { TimelineLayoutData, AudioSegmentData } from '@/shared/types/tti.animation.types';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import type { MomentLayout } from '@/shared/types/tti.layout.types';
import type { SectionIllustration } from '@/shared/types/tti.moment.types';
import type { TimelineClip, AvailableVideo } from '../TimelineEditor';
import type { WatermarkConfig, KaraokeConfig } from '@/remotion/types';
import { buildUnifiedKaraokeTimestamps } from '@/remotion/utils';
import { DEFAULT_KARAOKE_CONFIG } from '../TimelineEditor/components/KaraokeSubtitlesPanel';
import {
  momentLayoutToClips,
  useTimelineScenes,
  createTimelineLayoutData,
  dataToClip,
  dataToVideoClip,
  dataToSFXClip,
  dataToMusicClip,
  dataToOverlayClip,
  dataToTextOverlayClip,
  extractStoragePath,
} from '../TimelineEditor';
import {
  FPS,
  VIDEO_FORMATS,
  type VideoFormat,
  type StoryVideoProps,
} from '@/remotion/types';

import { apiFetch } from '@/lib/api/apiFetch';
// AI Video components
import {
  VideoModeToggle,
  type VideoMode,
  AIVideoSettings,
  AIVideoSectionList,
  type SectionData,
} from '../components';
import { LanguageDropdown } from '@/components/shared/ExportStudio/components/LanguageDropdown';
import { useExportStoryVideo } from '@/lib/hooks/exports/useExportStoryVideo';
import { useExportTeaserVideo } from '@/lib/hooks/exports/useExportTeaserVideo';
import { TeaserExportModal } from './TeaserExportModal';
import { useKaraokeTimestamps } from '@/lib/hooks/exports/useKaraokeTimestamps';
import { useRemotionAssetResolution } from '@/lib/hooks/media/useRemotionAssetResolution';
import { ReconnectGDriveBanner } from '@/components/shared/ReconnectGDriveBanner';
import { useSectionTranslations } from '@/lib/hooks/exports/useSectionTranslations';
import { buildTranslatedChapters, getAvailableLocalesForTimeline } from '@/lib/utils/translationTimeline.utils';
import type { AvailableLocale } from '@/lib/utils/translationTimeline.utils';
import { createClient as createBrowserClient } from '@/lib/supabase/client';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { useUserRole } from '@/lib/hooks/useUserRole';

// Dynamic import for TimelineEditorModal to avoid SSR issues
const TimelineEditorModal = dynamic(
  () =>
    import('@/components/shared/ExportStudio/TimelineEditor').then(
      (mod) => mod.TimelineEditorModal
    ),
  {
    ssr: false,
    loading: () => null,
  }
);

export function VideoDetail() {
  const { t } = useTranslation();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();
  const { isAdmin } = useUserRole();
  const { bookId, bookLanguage, chapters, illustration, momentLayout, sectionMoments, sections, updateMomentAspectRatio, thumbnailRefIds, setThumbnailRefIds, thumbnailCharRefs, setThumbnailCharRefs, characterIllustrations, momentVideos: momentVideoHook, reloadBookData } = useExportStudio();
  const { getSelectedModel } = useModelSelection();

  const [format, setFormat] = useState<VideoFormat>('16:9');
  const [showTimelineEditor, setShowTimelineEditor] = useState(false);

  // Video mode state (Ken Burns vs AI Video)
  const [videoMode, setVideoMode] = useState<VideoMode>('kenburns');

  const illustrationData = illustration.illustrationData;
  const { updateMomentLayoutInMemory } = illustration;

  // Build flat list of moments with images for the Thumbnail Image Reference Modal
  const availableMomentsForThumbnail: MomentImageOption[] = useMemo(() => {
    if (!illustrationData?.sections) return [];
    const result: MomentImageOption[] = [];
    for (const section of sections) {
      const sectionData = illustrationData.sections[section.id];
      if (!isSectionIllustration(sectionData)) continue;
      for (const moment of sectionData.moments) {
        if (!moment.image?.imageUrl || !moment.image?.storagePath) continue;
        result.push({
          id: moment.id,
          title: moment.title,
          description: moment.description,
          storagePath: moment.image.storagePath,
          imageUrl: moment.image.imageUrl,
          sectionId: section.id,
          sectionName: section.name,
        });
      }
    }
    return result;
  }, [illustrationData?.sections, sections]);

  // ============================================================================
  // Language Switching (TR04)
  // ============================================================================

  const nativeLocale = bookLanguage || 'de';
  const [activeLocale, setActiveLocale] = useState<string>(nativeLocale);

  // Fetch section translations data (for language dropdown + chapter rebuilding)
  const sectionTranslations = useSectionTranslations(bookId);

  // Compute available locales for the Timeline Editor language dropdown
  const availableLocales: AvailableLocale[] = useMemo(() => {
    if (!sectionTranslations.sections.length) {
      return [{ locale: nativeLocale, ready: true, missingTts: 0, missingTranslation: 0 }];
    }
    return getAvailableLocalesForTimeline(sectionTranslations.sections, nativeLocale);
  }, [sectionTranslations.sections, nativeLocale]);

  // Build chapters for the active locale (native = original chapters, translated = swapped names/audio)
  const activeChapters = useMemo(() => {
    if (activeLocale === nativeLocale || !sectionTranslations.sections.length) {
      return chapters;
    }
    return buildTranslatedChapters(chapters, sectionTranslations.sections, activeLocale);
  }, [activeLocale, nativeLocale, chapters, sectionTranslations.sections]);

  // Enrich chapters with section text for karaoke forced alignment
  const chaptersWithText = useMemo(() => {
    return activeChapters.map(ch => {
      const section = sections.find(s => s.id === ch.id);
      const sectionText = section?.rewrite?.content || section?.selectedDraft?.content || '';
      return { ...ch, sectionText };
    });
  }, [activeChapters, sections]);

  // Build initial sections for karaoke hook from sectionTranslations (cnt_book_sections) — KAR02
  const sectionsForKaraokeHook = useMemo(() => {
    return activeChapters.map(ch => {
      const sectionWithTrans = sectionTranslations.sections.find(s => s.id === ch.id);
      const karaokeTimestamps = sectionWithTrans?.translations?.[activeLocale]?.karaokeTimestamps ?? null;
      return {
        sectionId: ch.id,
        language: activeLocale,
        karaokeTimestamps,
      };
    });
  }, [activeChapters, sectionTranslations.sections, activeLocale]);

  // Per-language timeline state ref (stores deep-copied timeline data per locale)
  // NOTE: useRef(initial) only captures the value at mount time. Since illustrationData
  // loads asynchronously, it is null on first render — the ref starts as {}.
  // The effect below syncs DB data into the ref once illustrationData arrives.
  const timelineByLocaleRef = useRef<Record<string, TimelineLayoutData>>({});
  const timelineByLocaleDbSyncedRef = useRef(false);

  useEffect(() => {
    if (timelineByLocaleDbSyncedRef.current) return;
    const dbData = illustrationData?.momentLayout?.timelineByLocale;
    if (!dbData || Object.keys(dbData).length === 0) return;
    timelineByLocaleDbSyncedRef.current = true;
    // DB data as base, current ref entries (user edits) take priority
    timelineByLocaleRef.current = { ...dbData, ...timelineByLocaleRef.current };
  }, [illustrationData?.momentLayout?.timelineByLocale]);

  // When the agent pipeline saves a new timeline, its updatedAt changes on the server.
  // Detect this external update and re-initialize so VideoDetail picks up the fresh 9-clip timeline.
  useEffect(() => {
    const serverAt = illustrationData?.momentLayout?.timeline?.updatedAt;
    if (!serverAt || serverAt === lastKnownAgentTimelineAtRef.current) return;
    lastKnownAgentTimelineAtRef.current = serverAt;
    if (pendingAgentReloadRef.current) {
      pendingAgentReloadRef.current = false;
      hasUnsavedTimelineRef.current = false;
      setIsTimelineInitialized(false);
    }
  }, [illustrationData?.momentLayout?.timeline?.updatedAt]);

  // Handler for locale changes in the Timeline Editor
  const handleLocaleChange = useCallback((newLocale: string) => {
    // Save current locale's timeline state before switching (for ALL locales, including native)
    if (timelineClipsRef.current.length > 0) {
      const currentData = createTimelineLayoutData({
        clips: timelineClipsRef.current,
        audioEdits: audioEditsRef.current,
        transitions: [],
        watermark: watermarkConfigRef.current,
        karaoke: karaokeConfigRef.current,
        autoLinkEnabled: autoLinkEnabledRef.current,
      });

      if (activeLocale === nativeLocale) {
        // Save native state to a special key so we can restore it later
        timelineByLocaleRef.current = {
          ...timelineByLocaleRef.current,
          __native__: currentData,
        };
      } else {
        timelineByLocaleRef.current = {
          ...timelineByLocaleRef.current,
          [activeLocale]: currentData,
        };
      }
    }

    setActiveLocale(newLocale);

    if (newLocale !== nativeLocale) {
      // Switch to translated: load from timelineByLocale or deep-copy native
      const existingLocaleTimeline = timelineByLocaleRef.current[newLocale];
      if (!existingLocaleTimeline?.clips?.length) {
        // First switch: deep-copy current native state (from ref, not stale illustrationData)
        const nativeState = timelineByLocaleRef.current.__native__
          ?? illustrationData?.momentLayout?.timeline;
        if (nativeState) {
          const cloned = structuredClone(nativeState);
          timelineByLocaleRef.current = {
            ...timelineByLocaleRef.current,
            [newLocale]: cloned,
          };
        }
      }
    }

    // Always re-initialize to load the target locale's clips + settings
    setIsTimelineInitialized(false);
    hasUnsavedTimelineRef.current = true;
  }, [activeLocale, nativeLocale, illustrationData]);

  // ============================================================================
  // Timeline Clips State (Single Source of Truth for Video Scenes)
  // ============================================================================

  // Timeline clips state - initialized from momentLayout.timeline or generated from moments
  const [timelineClips, setTimelineClips] = useState<TimelineClip[]>([]);
  const [isTimelineInitialized, setIsTimelineInitialized] = useState(false);
  // Incremented at end of init effect so TimelineEditorModal knows locale data is ready
  const [localeReadyKey, setLocaleReadyKey] = useState(nativeLocale);

  // Audio edits state - segments per section.
  // Uses the canonical AudioSegmentData persistence type so that it lines up
  // with TimelineLayoutData on load/save and stays in sync automatically when
  // new fields are added to the persistence shape.
  const [audioEdits, setAudioEdits] = useState<Record<string, {
    segments: AudioSegmentData[];
    audioUrl: string;
    audioDuration: number;
  }>>({});

  // Watermark config state (loaded from persisted timeline data)
  const [watermarkConfig, setWatermarkConfig] = useState<WatermarkConfig | undefined>(
    illustrationData?.momentLayout?.timeline?.watermark as WatermarkConfig | undefined
  );
  const watermarkConfigRef = useRef(watermarkConfig);
  useEffect(() => {
    watermarkConfigRef.current = watermarkConfig;
  }, [watermarkConfig]);

  // Karaoke config state (loaded from persisted timeline data)
  const [karaokeConfig, setKaraokeConfig] = useState<KaraokeConfig | undefined>(
    illustrationData?.momentLayout?.timeline?.karaoke as KaraokeConfig | undefined
  );
  const karaokeConfigRef = useRef(karaokeConfig);
  useEffect(() => {
    karaokeConfigRef.current = karaokeConfig;
  }, [karaokeConfig]);

  // Auto-link lock state (loaded from persisted timeline data)
  const [autoLinkEnabled, setAutoLinkEnabled] = useState(
    illustrationData?.momentLayout?.timeline?.autoLinkEnabled ?? false
  );
  const autoLinkEnabledRef = useRef(autoLinkEnabled);
  useEffect(() => {
    autoLinkEnabledRef.current = autoLinkEnabled;
  }, [autoLinkEnabled]);

  // Karaoke timestamp generation hook — initialised from cnt_book_sections (KAR02)
  const karaokeHook = useKaraokeTimestamps(bookId, sectionsForKaraokeHook);

  // Ref to track if we're currently saving to prevent loops
  const isSavingRef = useRef(false);
  // Refs for beforeunload handler (closures can't access state)
  const timelineClipsRef = useRef<TimelineClip[]>([]);
  const audioEditsRef = useRef(audioEdits);
  const hasUnsavedTimelineRef = useRef(false);
  // Ref to signal that an agent pipeline just completed — triggers re-init when fresh server data arrives
  const pendingAgentReloadRef = useRef(false);
  // Blocks autosaves while Auto Arrange pipeline is running (set on start, cleared after re-init)
  const blockAutoSaveForAgentRef = useRef(false);
  const lastKnownAgentTimelineAtRef = useRef<string | undefined>(
    illustrationData?.momentLayout?.timeline?.updatedAt
  );
  const momentLayoutRef = useRef(momentLayout);

  // Keep refs in sync with current values
  useEffect(() => {
    timelineClipsRef.current = timelineClips;
  }, [timelineClips]);
  useEffect(() => {
    audioEditsRef.current = audioEdits;
  }, [audioEdits]);
  useEffect(() => {
    momentLayoutRef.current = momentLayout;
  }, [momentLayout]);

  // Save timeline on page unload (reload / tab close) if there are unsaved changes.
  // Uses keepalive fetch — same approach as useMomentLayout.
  // Includes per-language timeline data (TR04).
  const activeLocaleRef = useRef(activeLocale);
  const nativeLocaleRef = useRef(nativeLocale);
  useEffect(() => { activeLocaleRef.current = activeLocale; }, [activeLocale]);
  useEffect(() => { nativeLocaleRef.current = nativeLocale; }, [nativeLocale]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!hasUnsavedTimelineRef.current || !bookId || timelineClipsRef.current.length === 0) return;

      try {
        const timelineData = createTimelineLayoutData({
          clips: timelineClipsRef.current,
          audioEdits: audioEditsRef.current,
          transitions: [],
          watermark: watermarkConfigRef.current,
          karaoke: karaokeConfigRef.current,
          autoLinkEnabled: autoLinkEnabledRef.current,
        });

        // Determine where to save: native → timeline, translated → timelineByLocale
        const isNative = activeLocaleRef.current === nativeLocaleRef.current;
        const currentLocaleTimelines = { ...timelineByLocaleRef.current };
        if (!isNative) {
          currentLocaleTimelines[activeLocaleRef.current] = timelineData;
        }
        // Remove internal __native__ key before persisting
        delete currentLocaleTimelines.__native__;

        apiFetch(`/api/books/${bookId}/illustration/moment-layout`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selectedMoments: momentLayoutRef.current.selectedMoments,
            momentPlacements: momentLayoutRef.current.momentPlacements,
            emptySnapPoints: momentLayoutRef.current.emptySnapPoints,
            // Native: save timeline data; non-native: omit (server preserves existing native timeline)
            ...(isNative ? { timeline: timelineData } : {}),
            timelineByLocale: Object.keys(currentLocaleTimelines).length > 0
              ? currentLocaleTimelines
              : undefined,
          }),
          keepalive: true,
        });
      } catch {
        // Ignore errors during unload
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [bookId]);

  // Initialize clips from momentLayout.timeline or generate from moments
  // Re-runs when isTimelineInitialized is reset (e.g. on language switch)
  useEffect(() => {
    if (isTimelineInitialized || !illustrationData?.sections) return;

    // Build sections map for clipTransform
    const sectionsMap: Record<string, SectionIllustration> = {};
    for (const [sectionId, sectionData] of Object.entries(illustrationData.sections)) {
      if (isSectionIllustration(sectionData)) {
        sectionsMap[sectionId] = sectionData;
      }
    }

    // Build TTS durations map from activeChapters (language-aware)
    const ttsDurations: Record<string, number> = {};
    for (const ch of activeChapters) {
      if (ch.audioDurationMs) {
        ttsDurations[ch.id] = ch.audioDurationMs / 1000;
      }
    }

    // Build section order from chapters
    const sectionOrder = activeChapters.map((ch) => ch.id);

    // Check if we have saved timeline data
    // For non-native locale, check timelineByLocale first
    // For native locale, check __native__ ref (captures UI edits) before DB data
    const savedTimeline = activeLocale !== nativeLocale
      ? timelineByLocaleRef.current[activeLocale] ?? illustrationData.momentLayout?.timeline
      : timelineByLocaleRef.current.__native__ ?? illustrationData.momentLayout?.timeline;

    if (savedTimeline && savedTimeline.clips && savedTimeline.clips.length > 0) {
      // Restore clips from saved timeline data (handles image, video, SFX, and music clips)
      // SFX/Music/Overlay clips: re-sign URLs from stored paths (async, updates state when done)
      console.log('[VideoDetail] Total clips in DB:', savedTimeline.clips.length);
      const restoredClips: TimelineClip[] = [];
      const clipsNeedingResign: Array<{ index: number; type: 'sfx' | 'music' | 'overlay'; path: string; bucket: string }> = [];

      for (const clipData of savedTimeline.clips) {
        console.log('[VideoDetail] Processing clip:', { id: clipData.id, type: clipData.type, momentId: clipData.momentId, sectionId: clipData.sectionId });

        // Handle SFX clips (no momentId/sectionId required)
        if (clipData.type === 'sfx') {
          console.log('[VideoDetail] Restoring SFX clip:', clipData);
          const clip = dataToSFXClip(
            clipData,
            clipData.sfxUrl || '',
            clipData.title || clipData.id,
            clipData.category || 'uncategorized'
          );
          const sfxPath = clipData.sfxPath || extractStoragePath(clipData.sfxUrl)?.path;
          if (sfxPath) {
            clipsNeedingResign.push({ index: restoredClips.length, type: 'sfx', path: sfxPath, bucket: 'sound-effects' });
          }
          console.log('[VideoDetail] Restored SFX clip:', clip);
          restoredClips.push(clip);
          continue;
        }

        // Handle Music clips (no momentId/sectionId required)
        if (clipData.type === 'music') {
          console.log('[VideoDetail] Restoring Music clip:', clipData);
          const clip = dataToMusicClip(
            clipData,
            clipData.musicUrl || '',
            clipData.title || clipData.id,
            clipData.category || 'uncategorized'
          );
          const musicPath = clipData.musicPath || extractStoragePath(clipData.musicUrl)?.path;
          if (musicPath) {
            clipsNeedingResign.push({ index: restoredClips.length, type: 'music', path: musicPath, bucket: 'background-music' });
          }
          console.log('[VideoDetail] Restored Music clip:', clip);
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
          const overlayPath = clipData.overlayPath || extractStoragePath(clipData.overlayUrl)?.path;
          if (overlayPath) {
            clipsNeedingResign.push({ index: restoredClips.length, type: 'overlay', path: overlayPath, bucket: 'overlay-effects' });
          }
          restoredClips.push(clip);
          continue;
        }

        // Handle Text Overlay clips (no momentId/sectionId required)
        if (clipData.type === 'text-overlay') {
          const clip = dataToTextOverlayClip(
            clipData,
            clipData.textOverlaySettings?.text || 'Text'
          );
          restoredClips.push(clip);
          continue;
        }

        // Find the moment to get imageUrl and title
        const section = sectionsMap[clipData.sectionId];
        const moment = section?.moments?.find((m) => m.id === clipData.momentId);

        // Detect video clips: explicit type, videoUrl/gdriveFileId field, or URL pattern
        const isVideo =
          clipData.type === 'video' ||
          !!clipData.videoUrl ||
          !!clipData.videoGdriveFileId ||
          (moment?.image?.imageUrl?.toLowerCase().endsWith('.mp4') || moment?.image?.imageUrl?.toLowerCase().endsWith('.webm'));

        if (isVideo) {
          // dataToVideoClip rebuilds the proxy URL from videoGdriveFileId when
          // videoUrl is empty (user-uploaded videos restored from DB). The
          // moment fallback covers legacy clips where the video was stored on
          // a moment's imageUrl.
          const videoUrl = moment?.image?.imageUrl || '';
          // For user-uploaded videos sectionId='user-upload' so there is no
          // moment — fall back to the persisted clipData.title.
          const title = moment?.title || clipData.title || 'Untitled';
          const clip = dataToVideoClip(
            clipData,
            videoUrl,
            title,
            clipData.videoSettings?.originalDuration ?? (clipData.endTime - clipData.startTime),
            moment?.image?.imageUrl
          );
          if (clipData.videoSettings) {
            clip.videoSettings = clipData.videoSettings as typeof clip.videoSettings;
          }
          restoredClips.push(clip);
        } else {
          // Include clips even without images (moments without images are valid —
          // user can assign images later; empty imageUrl renders as a blank clip)
          const clip = dataToClip(clipData, moment?.image?.imageUrl || '', moment?.title || 'Untitled');
          restoredClips.push(clip);
        }
      }

      if (restoredClips.length > 0) {
        setTimelineClips(restoredClips);
        logger.debug('[VideoDetail] Restored clips from timeline data', {
          context: 'VideoDetail.init',
          metadata: { clipCount: restoredClips.length },
        });
      }

      // Async: Re-sign SFX/Music/Overlay URLs from stored paths
      if (clipsNeedingResign.length > 0) {
        const supabase = createBrowserClient();
        Promise.all(
          clipsNeedingResign.map(async ({ index, type, path, bucket }) => {
            const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
            if (data?.signedUrl) return { index, type, url: data.signedUrl };
            return null;
          })
        ).then((results) => {
          const validResults = results.filter((r): r is NonNullable<typeof r> => r !== null);
          if (validResults.length === 0) return;
          setTimelineClips((prev) => {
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
          logger.debug('[VideoDetail] Re-signed storage URLs for clips', {
            context: 'VideoDetail.init',
            metadata: { resignedCount: validResults.length },
          });
        });
      }

      // Restore audio edits from saved timeline data
      if (savedTimeline.audioEdits) {
        setAudioEdits(savedTimeline.audioEdits);
        logger.debug('[VideoDetail] Restored audio edits from timeline data', {
          context: 'VideoDetail.init',
          metadata: { sectionCount: Object.keys(savedTimeline.audioEdits).length },
        });
      }

      // Restore per-locale watermark, karaoke, and auto-link settings
      setWatermarkConfig(savedTimeline.watermark as WatermarkConfig | undefined);
      setKaraokeConfig(savedTimeline.karaoke as KaraokeConfig | undefined);
      setAutoLinkEnabled(savedTimeline.autoLinkEnabled ?? false);
    } else {
      // AUTO-INITIALIZE: Select all available moments with images for each section
      // No manual selection needed - if moments exist, use them automatically
      const autoSelectedMoments: Record<string, string[]> = {};
      for (const sectionId of sectionOrder) {
        const sectionData = sectionsMap[sectionId];
        if (sectionData?.moments) {
          // Auto-select all moments that have images
          autoSelectedMoments[sectionId] = sectionData.moments
            .filter(m => m.image?.imageUrl)
            .map(m => m.id);
        }
      }

      // Generate initial clips from momentLayout using momentLayoutToClips
      const initialClips = momentLayoutToClips({
        momentLayout: {
          selectedMoments: autoSelectedMoments,  // Use auto-selected moments
          momentPlacements: momentLayout.momentPlacements,
          emptySnapPoints: momentLayout.emptySnapPoints,
          updatedAt: new Date().toISOString(),
        },
        sections: sectionsMap,
        ttsDurations,
        sectionOrder,
      });

      if (initialClips.length > 0) {
        setTimelineClips(initialClips);
        logger.debug('[VideoDetail] Generated initial clips from auto-selected moments', {
          context: 'VideoDetail.init',
          metadata: { clipCount: initialClips.length, sectionsWithMoments: Object.keys(autoSelectedMoments).length },
        });
      }
    }

    // Re-enable autosaves (was blocked during Auto Arrange pipeline run)
    blockAutoSaveForAgentRef.current = false;
    setIsTimelineInitialized(true);
    // Unique key: ensures the locale effect in TimelineEditorModal always fires after re-init
    // (even when locale hasn't changed, e.g., after agent auto-arrange reload)
    setLocaleReadyKey(`${activeLocale}:${Date.now()}`);
  }, [illustrationData, activeChapters, momentLayout, isTimelineInitialized, activeLocale, nativeLocale]);

  // Save timeline data to API when clips change.
  // Language-aware: saves to `timeline` (native) or `timelineByLocale.{locale}` (translated).
  const saveTimelineData = useCallback(
    async (clips: TimelineClip[], edits: typeof audioEdits) => {
      if (!bookId || isSavingRef.current || blockAutoSaveForAgentRef.current) return;

      isSavingRef.current = true;

      try {
        const timelineData = createTimelineLayoutData({
          clips,
          audioEdits: edits,
          transitions: [],
          watermark: watermarkConfigRef.current,
          karaoke: karaokeConfigRef.current,
          autoLinkEnabled: autoLinkEnabledRef.current,
        });

        const isNative = activeLocale === nativeLocale;

        // Update in-memory per-locale state
        if (!isNative) {
          timelineByLocaleRef.current = {
            ...timelineByLocaleRef.current,
            [activeLocale]: timelineData,
          };
        }

        // Save via the moment-layout API endpoint
        // Native: include timeline data; non-native: omit (server preserves existing native timeline)
        // Strip internal __native__ key before persisting
        const persistableTimelines = { ...timelineByLocaleRef.current };
        delete persistableTimelines.__native__;

        const response = await apiClient.put<{ success: boolean; data: { momentLayout: MomentLayout } }>(`/api/books/${bookId}/illustration/moment-layout`, {
          selectedMoments: momentLayout.selectedMoments,
          momentPlacements: momentLayout.momentPlacements,
          emptySnapPoints: momentLayout.emptySnapPoints,
          ...(isNative ? { timeline: timelineData } : {}),
          timelineByLocale: Object.keys(persistableTimelines).length > 0
            ? persistableTimelines
            : undefined,
        });

        // Sync in-memory context so illustrationData stays fresh across tab switches
        if (response?.data?.momentLayout) {
          updateMomentLayoutInMemory(response.data.momentLayout);
        }

        hasUnsavedTimelineRef.current = false;
        logger.debug('[VideoDetail] Timeline data saved', {
          context: 'VideoDetail.saveTimelineData',
          metadata: { clipCount: clips.length, locale: activeLocale },
        });
      } catch (error) {
        logger.error('[VideoDetail] Failed to save timeline data', {
          context: 'VideoDetail.saveTimelineData',
          metadata: { error: String(error) },
        });
        toast.error(t('export.timelineEditor.saveError', 'Failed to save timeline changes'));
      } finally {
        isSavingRef.current = false;
      }
    },
    [bookId, momentLayout, activeLocale, nativeLocale, updateMomentLayoutInMemory, t, toast]
  );

  // Called when auto-arrange pipeline STARTS — stops all autosaves so the pipeline always writes last
  const handleAutoArrangeStart = useCallback(() => {
    hasUnsavedTimelineRef.current = false;
    blockAutoSaveForAgentRef.current = true;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  // Called when auto-arrange pipeline completes — triggers server reload + re-initialization
  const handleAutoArrangeComplete = useCallback(() => {
    pendingAgentReloadRef.current = true;
    hasUnsavedTimelineRef.current = false;
    // Clear any timer that might have been re-armed (defensive)
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    reloadBookData();
  }, [reloadBookData]);

  // Handlers for TimelineEditorModal callbacks
  const handleClipsChange = useCallback(
    (clips: TimelineClip[]) => {
      setTimelineClips(clips);
      hasUnsavedTimelineRef.current = true;
    },
    []
  );

  // Handler for audio edit data changes from Timeline Editor
  const handleAudioEditDataChange = useCallback(
    (sectionId: string, data: { segments: AudioSegmentData[]; audioUrl: string; audioDuration: number }) => {
      setAudioEdits((prev) => ({
        ...prev,
        [sectionId]: data,
      }));
      hasUnsavedTimelineRef.current = true;
    },
    []
  );

  // Handler for watermark config changes from Timeline Editor
  const handleWatermarkChange = useCallback(
    (config: WatermarkConfig) => {
      setWatermarkConfig(config);
      hasUnsavedTimelineRef.current = true;
    },
    []
  );

  // Handler for karaoke config changes from Timeline Editor
  const handleKaraokeChange = useCallback(
    (config: KaraokeConfig) => {
      setKaraokeConfig(config);
      hasUnsavedTimelineRef.current = true;
    },
    []
  );

  // Handler for auto-link lock changes from Timeline Editor
  const handleAutoLinkChange = useCallback(
    (enabled: boolean) => {
      setAutoLinkEnabled(enabled);
      hasUnsavedTimelineRef.current = true;
    },
    []
  );

  // Note: sectionTimestamps are no longer merged into karaokeConfig state —
  // they are read from cnt_book_sections via karaokeHook.timestamps at render time (KAR02).

  // Callback to initiate karaoke timestamp generation
  const handleGenerateKaraokeTimestamps = useCallback(
    (sections: Array<{ sectionId: string; audioUrl: string; language: 'de' | 'en'; sectionText: string }>) => {
      karaokeHook.startGeneration(bookId, sections);
    },
    [karaokeHook, bookId]
  );

  // Callback to reset karaoke timestamps
  const handleResetKaraokeTimestamps = useCallback(() => {
    karaokeHook.reset();
    setKaraokeConfig((prev) => {
      const current = prev ?? DEFAULT_KARAOKE_CONFIG;
      return { ...current, enabled: false };
    });
    hasUnsavedTimelineRef.current = true;
  }, [karaokeHook]);

  // Debounced autosave: save 1.5s after last clip, audio edit, or watermark change
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isTimelineInitialized || timelineClips.length === 0) return;
    if (!hasUnsavedTimelineRef.current) return;

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      if (blockAutoSaveForAgentRef.current) return;
      saveTimelineData(timelineClips, audioEditsRef.current);
    }, 1500);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [timelineClips, audioEdits, watermarkConfig, karaokeConfig, autoLinkEnabled, isTimelineInitialized, saveTimelineData]);

  // Save when closing the Timeline Editor
  const handleCloseTimelineEditor = useCallback(() => {
    // Re-enable autosaves (in case user closes while pipeline was running)
    blockAutoSaveForAgentRef.current = false;
    // Flush any pending debounced save immediately
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (timelineClips.length > 0) {
      saveTimelineData(timelineClips, audioEditsRef.current);
    }
    setShowTimelineEditor(false);
  }, [timelineClips, saveTimelineData]);

  // Story video export (full Remotion render → MP4)
  const exportVideo = useExportStoryVideo(bookId, activeLocale);

  // Teaser export (sub-range Remotion render + ffmpeg fades)
  const exportTeaser = useExportTeaserVideo(bookId, activeLocale);
  const [showTeaserModal, setShowTeaserModal] = useState(false);

  // SEO Modal state — per-platform buckets (BookSeoMetadata)
  const [showSeoModal, setShowSeoModal] = useState(false);
  const [seoData, setSeoData] = useState<BookSeoMetadata | null>(null);
  const [targetAgeGroup, setTargetAgeGroup] = useState<string | undefined>();
  const [audience, setAudience] = useState<string | undefined>();
  const [isLoadingSeo, setIsLoadingSeo] = useState(false);
  const [isGeneratingYoutubeSeo, setIsGeneratingYoutubeSeo] = useState(false);
  const [isGeneratingTiktokSeo, setIsGeneratingTiktokSeo] = useState(false);
  const [isGeneratingInstagramSeo, setIsGeneratingInstagramSeo] = useState(false);
  const [bookTitle, setBookTitle] = useState<string>('');

  // Thumbnail Modal state (gallery: array + active index)
  const [showThumbnailModal, setShowThumbnailModal] = useState(false);
  const [thumbnails, setThumbnails] = useState<ThumbnailData[]>([]);
  const [activeThumbnailIndex, setActiveThumbnailIndex] = useState(0);
  // Curiosity-Gap (TI03): persisted thumbnail story context — re-loaded when
  // the modal opens so the user does not pay for a second extraction.
  const [thumbnailContext, setThumbnailContext] = useState<ThumbnailContext | null>(null);

  // Fetch SEO data when modal opens
  useEffect(() => {
    if ((showSeoModal || showThumbnailModal) && bookId) {
      setIsLoadingSeo(true);
      console.log('[VideoDetail] Loading book data for bookId:', bookId);
      apiFetch(`/api/books/${bookId}`)
        .then((res) => {
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}: ${res.statusText}`);
          }
          return res.json();
        })
        .then((data) => {
          // API returns { success: true, data: { book: {...} } }
          const book = data.data?.book || data.book; // Support both formats
          console.log('[VideoDetail] Book API response:', { success: data.success, hasBook: !!book, bookTitle: book?.title });
          if (data.success && book) {
            const bookData = book.book_data as ScribomateBookData | null;
            console.log('[VideoDetail] book_data structure:', { hasBookData: !!bookData, hasBook: !!bookData?.book, hasSeo: !!bookData?.book?.seo });
            setSeoData(bookData?.book?.seo || null);
            setTargetAgeGroup(bookData?.book?.targetAgeGroup || undefined);
            setAudience(bookData?.book?.audience?.name || undefined);
            setThumbnailContext(bookData?.book?.thumbnailContext || null);

            // Load thumbnails: support new array format + backward compat for legacy single thumbnail.
            // Cast to a structural extension because the upstream book type predates these fields.
            const bookExt = (bookData?.book ?? {}) as {
              thumbnails?: ThumbnailData[];
              thumbnail?: ThumbnailData;
              activeThumbnailIndex?: number;
            };
            let loadedThumbnails: ThumbnailData[] = [];
            if (Array.isArray(bookExt.thumbnails)) {
              loadedThumbnails = bookExt.thumbnails;
            } else if (bookExt.thumbnail) {
              loadedThumbnails = [bookExt.thumbnail];
            }
            setThumbnails(loadedThumbnails);
            setActiveThumbnailIndex(bookExt.activeThumbnailIndex ?? 0);

            // Use active thumbnail for restoring reference selections
            const activeThumb = loadedThumbnails[bookExt.activeThumbnailIndex ?? 0] || null;
            // Only initialize ref selections from saved data if not already set by user
            if (activeThumb?.thumbnailReferenceIds?.length && thumbnailRefIds.length === 0) {
              setThumbnailRefIds(activeThumb.thumbnailReferenceIds);
            }
            // Restore character reference selections from saved thumbnail data
            if (activeThumb?.characterReferenceIds?.length && thumbnailCharRefs.length === 0) {
              const restoredCharRefs = activeThumb.characterReferenceIds
                .map((charId) => {
                  const char = characterIllustrations.characters.find((c) => c.id === charId);
                  if (!char) return null;
                  return {
                    id: char.id,
                    name: char.name,
                    description: char.visualDescription || char.name,
                    storagePath: char.image?.storagePath || '',
                    imageUrl: char.image?.imageUrl || '',
                    type: 'character' as const,
                  };
                })
                .filter((ref): ref is NonNullable<typeof ref> => ref !== null);
              if (restoredCharRefs.length > 0) {
                setThumbnailCharRefs(restoredCharRefs);
              }
            }
            setBookTitle(book.title || 'Untitled Book');
          } else {
            console.error('[VideoDetail] Invalid API response:', data);
            setBookTitle('Untitled Book');
          }
        })
        .catch((error) => {
          console.error('[VideoDetail] Failed to load book data:', error);
          setBookTitle('Untitled Book');
        })
        .finally(() => {
          setIsLoadingSeo(false);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- thumbnailRefIds/setThumbnailRefIds intentionally excluded to avoid overwriting user selections
  }, [showSeoModal, showThumbnailModal, bookId]);

  // Generate YouTube SEO metadata (Hybrid + TubeBuddy formula)
  const handleGenerateYoutubeSeo = useCallback(async (options?: { channelName?: string; footerText?: string }) => {
    if (!bookId) return;

    setIsGeneratingYoutubeSeo(true);
    try {
      const r = await postViaJobPipeline<{ seo: YoutubeSeoMetadata }>(
        '/api/ai/seo/book/generate/initiate',
        {
          bookId,
          model: getSelectedModel('generate-book-seo-metadata'),
          channelName: options?.channelName,
          footerText: options?.footerText,
        },
        { context: 'VideoDetail.generateYoutubeSeo' },
      );

      if (r.data.seo) {
        setSeoData((prev) => ({ ...(prev ?? {}), youtube: r.data.seo }));
        toast.successWithQuota(
          t('seo.youtube.generated', 'YouTube SEO generated'),
          { creditsUsed: r.quotaInfo.creditsUsed, creditsRemaining: 0, costInDollars: r.quotaInfo.costDollars ?? 0 },
        );
      }
    } catch (error) {
      if (error instanceof InsufficientCreditsError) {
        notifyCredits(error);
        return;
      }
      toast.error(error instanceof Error ? error.message : t('seo.generateError', 'Failed to generate SEO metadata'));
    } finally {
      setIsGeneratingYoutubeSeo(false);
    }
  }, [bookId, t, toast, notifyCredits]);

  const handleGenerateTiktokSeo = useCallback(async (options?: { channelName?: string }) => {
    if (!bookId) return;

    setIsGeneratingTiktokSeo(true);
    try {
      const r = await postViaJobPipeline<{ seo: SocialOverlayMetadata }>(
        '/api/ai/seo/book/tiktok/initiate',
        {
          bookId,
          model: getSelectedModel('generate-book-seo-tiktok'),
          channelName: options?.channelName,
        },
        { context: 'VideoDetail.generateTiktokSeo' },
      );

      if (r.data.seo) {
        setSeoData((prev) => ({ ...(prev ?? {}), tiktok: r.data.seo }));
        toast.successWithQuota(
          t('seo.tiktok.generated', 'TikTok SEO generated'),
          { creditsUsed: r.quotaInfo.creditsUsed, creditsRemaining: 0, costInDollars: r.quotaInfo.costDollars ?? 0 },
        );
      }
    } catch (error) {
      if (error instanceof InsufficientCreditsError) {
        notifyCredits(error);
        return;
      }
      toast.error(error instanceof Error ? error.message : t('seo.generateError', 'Failed to generate SEO metadata'));
    } finally {
      setIsGeneratingTiktokSeo(false);
    }
  }, [bookId, t, toast, notifyCredits]);

  const handleGenerateInstagramSeo = useCallback(async (options?: { channelName?: string }) => {
    if (!bookId) return;

    setIsGeneratingInstagramSeo(true);
    try {
      const r = await postViaJobPipeline<{ seo: SocialOverlayMetadata }>(
        '/api/ai/seo/book/instagram/initiate',
        {
          bookId,
          model: getSelectedModel('generate-book-seo-instagram'),
          channelName: options?.channelName,
        },
        { context: 'VideoDetail.generateInstagramSeo' },
      );

      if (r.data.seo) {
        setSeoData((prev) => ({ ...(prev ?? {}), instagram: r.data.seo }));
        toast.successWithQuota(
          t('seo.instagram.generated', 'Instagram SEO generated'),
          { creditsUsed: r.quotaInfo.creditsUsed, creditsRemaining: 0, costInDollars: r.quotaInfo.costDollars ?? 0 },
        );
      }
    } catch (error) {
      if (error instanceof InsufficientCreditsError) {
        notifyCredits(error);
        return;
      }
      toast.error(error instanceof Error ? error.message : t('seo.generateError', 'Failed to generate SEO metadata'));
    } finally {
      setIsGeneratingInstagramSeo(false);
    }
  }, [bookId, t, toast, notifyCredits]);

  // Save edited SEO data — per-platform-aware merge of the BookSeoMetadata container
  const handleSaveSeo = useCallback(async (seo: BookSeoMetadata) => {
    if (!bookId) return;

    try {
      const response = await apiFetch(`/api/books/${bookId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book: { seo } }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to save SEO metadata');
      }

      setSeoData(seo);
      toast.success(t('seo.saved', 'SEO metadata saved'));
    } catch (error) {
      console.error('Failed to save SEO:', error);
      toast.error(error instanceof Error ? error.message : t('seo.saveError', 'Failed to save SEO metadata'));
    }
  }, [bookId, t, toast, notifyCredits]);

  // Get first moment image URL for a section from illustration data (fallback for display)
  const getMomentImageUrl = (sectionId: string): string | null => {
    const sectionData = illustrationData?.sections?.[sectionId];
    if (!sectionData || !isSectionIllustration(sectionData)) return null;
    const momentWithImage = sectionData.moments?.find((m) => m.image?.imageUrl);
    return momentWithImage?.image?.imageUrl || null;
  };

  // ============================================================================
  // Scene Generation (Single Source of Truth: Timeline Clips)
  // ============================================================================

  // Convert audioEdits to Map format for useTimelineScenes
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

    Object.entries(audioEdits).forEach(([sectionId, data]) => {
      if (data.segments && data.segments.length > 0) {
        map.set(sectionId, data.segments);
      }
    });

    return map;
  }, [audioEdits]);

  // Pre-load every section audio through the shared blob-cache. Remotion's
  // `<Audio>` element plays the resolved blob URL only — this is what
  // guarantees the Preview Player stays on the same zero-egress OAuth
  // transport as the Chapter-Detail player (no `drive.google.com/uc` fetches
  // from the Remotion iframe → no CORS / 403).
  const audioMediaRefs = useMemo<MediaRef[]>(() => {
    const refs: MediaRef[] = [];
    const seen = new Set<string>();
    const push = (r: MediaRef | null | undefined) => {
      if (!r || r.kind !== 'gdrive' || seen.has(r.fileId)) return;
      seen.add(r.fileId);
      refs.push(r);
    };
    for (const ch of activeChapters) {
      if (ch.hasAudio && ch.audioMediaRef) push(ch.audioMediaRef);
    }
    // SFX / Music user-uploads also need their blobs pre-resolved so the
    // Remotion <Audio> element receives a blob: URL (see TimelineEditorModal
    // for the same pattern).
    for (const c of timelineClips) {
      if ((c.type === 'sfx' || c.type === 'music') && c.gdriveFileId) {
        push({ kind: 'gdrive', fileId: c.gdriveFileId, cachePolicy: 'immutable-long' });
      }
    }
    return refs;
  }, [activeChapters, timelineClips]);
  const { urlMap: audioBlobUrls, allReady: audioBlobsReady } = useGDriveMediaBatch(audioMediaRefs);

  // Use Timeline clips to generate Remotion scenes (uses activeChapters for language-aware names/audio)
  const { scenes, totalDurationFrames, sfxTracks, musicTracks, overlayTracks, textOverlayTracks, sectionAudioTracks } = useTimelineScenes({
    clips: timelineClips,
    chapters: activeChapters,
    audioSegmentsBySection,
    audioBlobUrls,
  });

  // Check if any section has images (relaxed for animation editor access)
  const hasAnyImages = useMemo(() => {
    return chapters.some((ch) => {
      // Check if there are any moments with images in illustration data
      const sectionData = illustrationData?.sections?.[ch.id];
      if (!sectionData || !isSectionIllustration(sectionData)) return false;
      return sectionData.moments?.some((m) => m.image?.imageUrl);
    });
  }, [chapters, illustrationData]);

  // Build section data for AI Video mode
  const aiVideoSections: SectionData[] = useMemo(() => {
    if (videoMode !== 'ai-video') return [];

    const result: SectionData[] = [];

    for (const ch of chapters) {
      const sectionData = illustrationData?.sections?.[ch.id];
      if (!sectionData || !isSectionIllustration(sectionData)) {
        continue;
      }

      const moments = (sectionData.moments || []).map((m) => ({
        id: m.id,
        description: m.description,
        visualElements: m.visualElements,
        mood: m.mood,
        characters: characterIllustrations.characters
          .filter((c) => m.characterIds?.includes(c.id))
          .map((c) => ({
            name: c.name,
            visualDescription: c.visualDescription ?? '',
          })),
        image: m.image,
      }));

      if (moments.length === 0) continue;

      result.push({
        id: ch.id,
        name: ch.name,
        moments,
      });
    }

    return result;
  }, [videoMode, chapters, illustrationData, characterIllustrations.characters]);

  // Build available videos for Timeline Editor (completed videos only)
  const availableVideos: AvailableVideo[] = useMemo(() => {
    const videos: AvailableVideo[] = [];

    for (const [momentId, videoState] of Object.entries(momentVideoHook.momentVideos)) {
      // Only include completed videos with valid URLs
      if (videoState.status !== 'completed' || !videoState.videoUrl) {
        continue;
      }

      // Find section data for this video
      const chapter = chapters.find((ch) => ch.id === videoState.sectionId);
      const sectionData = illustrationData?.sections?.[videoState.sectionId];
      if (!chapter || !sectionData || !isSectionIllustration(sectionData)) {
        continue;
      }

      // Find moment data for title and thumbnail
      const moment = sectionData.moments?.find((m) => m.id === momentId);
      if (!moment) {
        continue;
      }

      videos.push({
        momentId,
        sectionId: videoState.sectionId,
        sectionName: chapter.name,
        momentTitle: moment.title || moment.description.slice(0, 50),
        videoUrl: videoState.videoUrl,
        storagePath: videoState.storagePath,
        durationSeconds: videoState.durationSeconds || 6,
        thumbnailUrl: moment.image?.imageUrl,
        prompt: videoState.prompt,
      });
    }

    return videos;
  }, [momentVideoHook.momentVideos, chapters, illustrationData]);

  // Refresh video clip URLs from latest signed URLs to avoid expired links
  useEffect(() => {
    if (availableVideos.length === 0) return;

    setTimelineClips((prev) => {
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

  // Note: scenes now comes from useTimelineScenes hook above (Single Source of Truth)

  // Count sections that ACTUALLY have both moments with images AND audio
  // (not just scenes, which might not be generated yet)
  const readySections = chapters.filter(ch => {
    // Check if section has audio
    const hasAudio = ch.hasAudio && !!ch.audioMediaRef;

    // Check if section has moments with images
    const sectionData = illustrationData?.sections?.[ch.id];
    const hasMoments = sectionData && isSectionIllustration(sectionData) &&
      sectionData.moments?.some(m => m.image?.imageUrl);

    return hasAudio && hasMoments;
  }).length;
  const totalSections = chapters.length;
  const formatConfig = VIDEO_FORMATS[format];
  // Use totalDurationFrames from useTimelineScenes, fallback to calculated if needed
  const totalDuration = totalDurationFrames > 0 ? totalDurationFrames : calculateTotalDuration(scenes);

  // Map per-section word timestamps (from cnt_book_sections via hook) to absolute
  // timeline positions, correctly accounting for audio segment arrangement (KAR02).
  const karaokeConfigForPlayer = useMemo(() => {
    if (!karaokeConfig?.enabled) return undefined;
    if (!karaokeHook.timestamps || karaokeHook.timestamps.length === 0) return undefined;

    // Build perSection map from hook timestamps (canonical source — cnt_book_sections)
    const perSection: Record<string, Array<{ word: string; start: number; end: number }>> = {};
    for (const sec of karaokeHook.timestamps) {
      perSection[sec.sectionId] = sec.wordTimestamps;
    }

    const unified = buildUnifiedKaraokeTimestamps(perSection, sectionAudioTracks);
    if (!unified) return undefined;
    return { ...karaokeConfig, sectionTimestamps: { 'unified-timeline': unified } };
  }, [karaokeConfig, karaokeHook.timestamps, sectionAudioTracks]);

  // Resolve EVERY Remotion-Player asset (scenes + all tracks + overlays) to
  // blob URLs via the shared blob cache. The Player only renders once the
  // batch reports `allReady`, so no `<Img>`/`<Audio>`/`<OffthreadVideo>` in
  // the composition ever fetches from the internal proxy on behalf of the
  // browser — zero Railway egress from the Live-Player.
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

  // Audio gate: the section-audio blobs are loaded by a separate batch so the
  // generic asset-resolver's `urlMap` doesn't cover them (it only sees blob:
  // URLs at that point and passes them through). Combine both signals so the
  // Player only mounts after every audio track is playable.
  const hasAudioToLoad = audioMediaRefs.length > 0;
  const audioReady = !hasAudioToLoad || audioBlobsReady;
  const isMediaPrefetching = (!isMediaReady || !audioReady) && !mediaNeedsAuth;

  const inputProps: StoryVideoProps = {
    scenes: resolvedScenes,
    sfxTracks: resolvedSfx,
    musicTracks: resolvedMusic,
    overlayTracks: resolvedOverlays,
    textOverlayTracks,
    sectionAudioTracks: resolvedSectionAudio,
    watermark: watermarkConfig?.enabled ? watermarkConfig : undefined,
    karaokeConfig: karaokeConfigForPlayer,
  };

  // handleCloseTimelineEditor is now defined above with save logic

  const handleTeaserConfirm = useCallback((startSeconds: number, endSeconds: number, fadeInSeconds: number, fadeOutSeconds: number) => {
    exportTeaser.startExport({
      bookId,
      scenes,
      format,
      totalDurationFrames: totalDuration,
      teaserStartSeconds: startSeconds,
      teaserEndSeconds: endSeconds,
      fadeInSeconds,
      fadeOutSeconds,
      sfxTracks,
      musicTracks,
      overlayTracks,
      textOverlayTracks,
      sectionAudioTracks,
      watermark: watermarkConfig?.enabled ? watermarkConfig : undefined,
      karaokeConfig: karaokeConfigForPlayer,
      language: activeLocale !== nativeLocale ? activeLocale : undefined,
    });
  }, [exportTeaser, bookId, scenes, format, totalDuration, sfxTracks, musicTracks, overlayTracks, textOverlayTracks, sectionAudioTracks, watermarkConfig, karaokeConfigForPlayer, activeLocale, nativeLocale]);

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 px-6 py-2 border-b border-border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="h-4 w-4 text-violet-500" />
            <h2 className="text-base font-semibold text-text-primary">
              {t('export.videoPreview', 'Video Preview')}
            </h2>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {/* SEO Metadata button */}
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowSeoModal(true)}
            >
              <FileText className="h-4 w-4 mr-2" />
              <span className="hidden lg:inline">{t('export.seoMetadata', 'SEO Metadata')}</span>
              <span className="lg:hidden">SEO</span>
            </Button>

            {/* Thumbnail button */}
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowThumbnailModal(true)}
            >
              <ImagePlus className="h-4 w-4 mr-2" />
              {t('export.thumbnail', 'Thumbnail')}
            </Button>

            {/* Timeline Editor button */}
            {hasAnyImages && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setShowTimelineEditor(true)}
              >
                <Layers className="h-4 w-4 mr-2" />
                <span className="hidden lg:inline">{t('export.timelineEditor.button', 'Timeline Editor')}</span>
                <span className="lg:hidden">{t('export.timelineEditor.buttonShort', 'Timeline')}</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Settings */}
          <div className="rounded-xl border border-border bg-panel p-4">
            <h3 className="font-semibold text-text-primary mb-3">
              {t('export.videoSettings', 'Settings')}
            </h3>
            <div className="space-y-4">
              {/* Video Mode Toggle — admin only */}
              {isAdmin && (
                <VideoModeToggle
                  mode={videoMode}
                  onChange={setVideoMode}
                />
              )}

              {/* Ken Burns specific settings */}
              {videoMode === 'kenburns' && (
                <div className="flex flex-wrap items-center gap-4">
                  {/* Format toggle */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-text-secondary">
                      {t('export.format', 'Format')}:
                    </span>
                    <div className="flex rounded-lg border border-border overflow-hidden">
                      {(Object.keys(VIDEO_FORMATS) as VideoFormat[]).map((f) => (
                        <button
                          key={f}
                          onClick={() => setFormat(f)}
                          className={`px-3 py-1.5 text-sm transition-colors ${
                            format === f
                              ? 'bg-violet-500 text-white'
                              : 'bg-panel text-text-secondary hover:bg-highlight-hover'
                          }`}
                        >
                          {VIDEO_FORMATS[f].label}
                        </button>
                      ))}
                    </div>
                  </div>

                </div>
              )}

              {/* AI Video specific settings */}
              {videoMode === 'ai-video' && (
                <AIVideoSettings
                  model={momentVideoHook.selectedModel}
                  onModelChange={momentVideoHook.setSelectedModel}
                  duration={momentVideoHook.selectedDuration}
                  onDurationChange={momentVideoHook.setSelectedDuration}
                />
              )}
            </div>
          </div>

          {/* Section readiness (Ken Burns mode) */}
          {videoMode === 'kenburns' && (
            <div className="rounded-xl border border-border bg-panel p-4">
              <h3 className="font-semibold text-text-primary mb-3">
                {t('export.sectionReadiness', 'Section Readiness')}
              </h3>
              <div className="flex items-center gap-2 mb-3">
                {readySections === totalSections && totalSections > 0 ? (
                  <span className="flex items-center gap-1.5 text-sm text-green-600 dark:text-green-400">
                    <CheckCircle className="h-4 w-4" />
                    {t('export.allSectionsReady', 'All sections ready')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-sm text-amber-600 dark:text-amber-400">
                    <Clock className="h-4 w-4" />
                    {readySections}/{totalSections}{' '}
                    {t('export.sectionsWithImageAndAudio', 'sections have image + audio')}
                  </span>
                )}
              </div>
              <div className="space-y-1">
                {chapters.map((ch, index) => {
                  const hasImage = !!getMomentImageUrl(ch.id);
                  const hasAudio = ch.hasAudio && !!ch.audioMediaRef;
                  const imageCount = momentLayout.selectedMoments[ch.id]?.length || 0;
                  return (
                    <div
                      key={ch.id}
                      className="flex items-center justify-between py-1.5 px-2 rounded hover:bg-highlight-hover"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-surface flex items-center justify-center text-xs text-text-muted">
                          {index + 1}
                        </span>
                        <span className="text-sm text-text-primary truncate">{ch.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {/* Image status */}
                        <RichTooltip content={hasImage ? `${imageCount} image${imageCount !== 1 ? 's' : ''}` : 'No image'} size="compact">
                          <div
                            className={`flex items-center gap-0.5 ${
                              hasImage ? 'text-green-500' : 'text-text-muted'
                            }`}
                          >
                            <Image className="h-3.5 w-3.5" />
                            {hasImage && <CheckCircle className="h-3 w-3" />}
                            {imageCount > 1 && (
                              <span className="text-xs ml-0.5">{imageCount}</span>
                            )}
                          </div>
                        </RichTooltip>
                        {/* Audio status */}
                        <RichTooltip content={hasAudio ? 'Audio ready' : 'No audio'} size="compact">
                          <div
                            className={`flex items-center gap-0.5 ${
                              hasAudio ? 'text-green-500' : 'text-text-muted'
                            }`}
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            {hasAudio && <CheckCircle className="h-3 w-3" />}
                          </div>
                        </RichTooltip>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* AI Video Section List */}
          {videoMode === 'ai-video' && (
            <div className="rounded-xl border border-border bg-panel p-4">
              <h3 className="font-semibold text-text-primary mb-3">
                {t('export.aiVideoMoments', 'AI Video - Moments')}
              </h3>
              <p className="text-sm text-text-muted mb-4">
                {t(
                  'export.aiVideoDescription',
                  'Generate animated videos from your moment images using AI.'
                )}
              </p>
              <AIVideoSectionList
                sections={aiVideoSections}
                momentVideos={momentVideoHook.momentVideos}
                storyTitle={bookTitle}
                onGeneratePrompt={momentVideoHook.generatePrompt}
                onGenerateVideo={momentVideoHook.generateVideo}
                onGenerateAllForSection={momentVideoHook.generateAllForSection}
                disabled={momentVideoHook.isLoading}
              />
            </div>
          )}

          {/* Player (Ken Burns mode) */}
          {videoMode === 'kenburns' && (
            <>
              {scenes.length > 0 ? (
                <div className="rounded-xl border border-border bg-panel p-4">
                  <h3 className="font-semibold text-text-primary mb-3">
                    {t('export.preview', 'Preview')}
                  </h3>
                  <div
                    className="rounded-lg overflow-hidden border border-border bg-black"
                    style={{ aspectRatio: `${formatConfig.width}/${formatConfig.height}` }}
                  >
                    <div className="relative w-full h-full">
                      {/* GDrive token missing → block the Player, show reconnect. */}
                      {mediaNeedsAuth ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-10 rounded-lg p-6">
                          <ReconnectGDriveBanner />
                        </div>
                      ) : (
                        <>
                          {/* The Player only mounts once every asset ref (scenes,
                              tracks, overlays) has resolved to a blob URL. This
                              guarantees the browser never fetches a Railway-
                              proxy URL from inside the composition.
                              Remotion has a strict generic on `component` that
                              chokes on lazy-loaded compositions; we cast through
                              unknown to satisfy the lint rule without changing
                              runtime shape. */}
                          {isMediaReady && audioReady ? (
                            <Player
                              // eslint-disable-next-line @typescript-eslint/no-explicit-any
                              component={StoryVideo as any}
                              // eslint-disable-next-line @typescript-eslint/no-explicit-any
                              inputProps={inputProps as any}
                              durationInFrames={totalDuration}
                              compositionWidth={formatConfig.width}
                              compositionHeight={formatConfig.height}
                              fps={FPS}
                              controls
                              style={{ width: '100%', height: '100%' }}
                            />
                          ) : null}
                          {isMediaPrefetching && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-10 rounded-lg">
                              <Loader2 className="h-8 w-8 text-violet-400 animate-spin" />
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
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-panel p-4 text-center py-12">
                  <Film className="h-12 w-12 text-text-muted mx-auto mb-3" />
                  <h3 className="font-semibold text-text-primary">
                    {t('export.noScenesAvailable', 'No Scenes Available')}
                  </h3>
                  <p className="text-sm text-text-muted mt-1">
                    {t(
                      'export.needImageAndAudio',
                      'Sections need both a moment image and audio to appear in the video.'
                    )}
                  </p>
                </div>
              )}
            </>
          )}

          {/* Export MP4 (Ken Burns mode — only when scenes exist) */}
          {videoMode === 'kenburns' && scenes.length > 0 && (
            <div className="rounded-xl border border-border bg-panel p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-text-primary">
                  {t('export.exportVideo', 'Export Video')}
                </h3>
                <LanguageDropdown
                  activeLocale={activeLocale}
                  nativeLocale={nativeLocale}
                  availableLocales={availableLocales}
                  onChange={handleLocaleChange}
                />
              </div>

              {exportVideo.status === 'idle' && (
                <Button
                  variant="cta"
                  size="sm"
                  onClick={() =>
                    exportVideo.startExport({
                      bookId,
                      scenes,
                      format,
                      totalDurationFrames: totalDuration,
                      sfxTracks,
                      musicTracks,
                      overlayTracks,
                      textOverlayTracks,
                      sectionAudioTracks,
                      watermark: watermarkConfig?.enabled ? watermarkConfig : undefined,
                      karaokeConfig: karaokeConfigForPlayer,
                      language: activeLocale !== nativeLocale ? activeLocale : undefined,
                    })
                  }
                >
                  <Download className="h-4 w-4 mr-2" />
                  {t('export.exportMP4', 'Export MP4')}
                </Button>
              )}

              {(exportVideo.status === 'pending' || exportVideo.status === 'processing') && (
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 text-violet-500 animate-spin" />
                  <span className="text-sm text-text-secondary">
                    {exportVideo.status === 'pending'
                      ? t('export.exportQueued', 'Queued…')
                      : t('export.exportRendering', 'Rendering…')}
                  </span>
                </div>
              )}

              {exportVideo.status === 'completed' && exportVideo.downloadUrl && (
                <div className="flex items-center gap-3 flex-wrap">
                  <a href={exportVideo.downloadUrl} download={activeLocale !== nativeLocale ? `story-video_${activeLocale}.mp4` : 'story-video.mp4'} target="_blank" rel="noopener noreferrer">
                    <Button variant="cta" size="sm">
                      <Download className="h-4 w-4 mr-2" />
                      {t('export.downloadMP4', 'Download MP4')}
                    </Button>
                  </a>
                  {exportVideo.fileSizeBytes && (
                    <span className="text-xs text-text-muted">
                      {(exportVideo.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  )}
                  <button
                    onClick={exportVideo.reset}
                    className="text-sm text-text-muted hover:text-text-primary ml-auto"
                  >
                    {t('export.exportAgain', 'Export again')}
                  </button>
                </div>
              )}

              {exportVideo.status === 'error' && (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-red-500">{exportVideo.errorMessage}</span>
                  <button
                    onClick={exportVideo.reset}
                    className="text-sm text-violet-500 hover:underline ml-auto"
                  >
                    {t('export.retry', 'Retry')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Teaser Export (Ken Burns mode — only when scenes exist) */}
          {videoMode === 'kenburns' && scenes.length > 0 && (
            <div className="rounded-xl border border-border bg-panel p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-text-primary">Teaser exportieren</h3>
                  <p className="text-xs text-text-muted mt-0.5">
                    Ausschnitt für Social-Media-Kampagnen
                  </p>
                </div>
              </div>

              {exportTeaser.status === 'idle' && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setShowTeaserModal(true)}
                >
                  <Scissors className="h-4 w-4 mr-2" />
                  Export Teaser
                </Button>
              )}

              {(exportTeaser.status === 'pending' || exportTeaser.status === 'processing') && (
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 text-violet-500 animate-spin" />
                  <span className="text-sm text-text-secondary">
                    {exportTeaser.status === 'pending' ? 'In Warteschlange…' : 'Wird gerendert…'}
                  </span>
                </div>
              )}

              {exportTeaser.status === 'completed' && exportTeaser.downloadUrl && (
                <div className="flex items-center gap-3 flex-wrap">
                  <a href={exportTeaser.downloadUrl} download="teaser.mp4" target="_blank" rel="noopener noreferrer">
                    <Button variant="cta" size="sm">
                      <Download className="h-4 w-4 mr-2" />
                      Teaser herunterladen
                    </Button>
                  </a>
                  {exportTeaser.fileSizeBytes && (
                    <span className="text-xs text-text-muted">
                      {(exportTeaser.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  )}
                  <button
                    onClick={exportTeaser.reset}
                    className="text-sm text-text-muted hover:text-text-primary ml-auto"
                  >
                    Neuen Teaser exportieren
                  </button>
                </div>
              )}

              {exportTeaser.status === 'error' && (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-red-500">{exportTeaser.errorMessage}</span>
                  <button
                    onClick={exportTeaser.reset}
                    className="text-sm text-violet-500 hover:underline ml-auto"
                  >
                    Erneut versuchen
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Teaser Export Modal */}
      <TeaserExportModal
        isOpen={showTeaserModal}
        onClose={() => setShowTeaserModal(false)}
        totalDurationSeconds={totalDuration / FPS}
        onConfirm={handleTeaserConfirm}
      />

      {/* Timeline Editor Modal */}
      <TimelineEditorModal
        visible={showTimelineEditor}
        onClose={handleCloseTimelineEditor}
        bookId={bookId}
        chapters={chaptersWithText}
        illustrationData={illustrationData}
        momentLayout={{
          selectedMoments: momentLayout.selectedMoments,
          momentPlacements: momentLayout.momentPlacements,
          emptySnapPoints: momentLayout.emptySnapPoints,
          updatedAt: new Date().toISOString(),
          // Use local timelineClips if available (preserves edits like splits),
          // otherwise fall back to illustrationData (initial load from server)
          timeline: isTimelineInitialized && timelineClips.length > 0
            ? createTimelineLayoutData({ clips: timelineClips, audioEdits, transitions: [], watermark: watermarkConfigRef.current, karaoke: karaokeConfigRef.current, autoLinkEnabled: autoLinkEnabledRef.current })
            : illustrationData?.momentLayout?.timeline,
        }}
        onClipsChange={handleClipsChange}
        onAudioEditDataChange={handleAudioEditDataChange}
        onMomentAspectRatioChange={updateMomentAspectRatio}
        availableVideos={availableVideos}
        initialWatermarkConfig={watermarkConfig}
        onWatermarkChange={handleWatermarkChange}
        initialKaraokeConfig={karaokeConfig}
        onKaraokeChange={handleKaraokeChange}
        karaokeTimestampStatus={karaokeHook.status}
        karaokeTotalWords={karaokeHook.totalWords}
        karaokeTimestamps={karaokeHook.timestamps}
        onGenerateKaraokeTimestamps={handleGenerateKaraokeTimestamps}
        onResetKaraokeTimestamps={handleResetKaraokeTimestamps}
        activeLocale={activeLocale}
        nativeLocale={nativeLocale}
        availableLocales={availableLocales}
        onLocaleChange={handleLocaleChange}
        initialAutoLinkEnabled={autoLinkEnabled}
        onAutoLinkChange={handleAutoLinkChange}
        localeReadyKey={localeReadyKey}
        onAutoArrangeStart={handleAutoArrangeStart}
        onAutoArrangeComplete={handleAutoArrangeComplete}
      />

      {/* SEO Metadata Modal — book-level multi-platform (YouTube + TikTok + Instagram) */}
      <SEOMetadataModal
        isOpen={showSeoModal}
        onClose={() => setShowSeoModal(false)}
        seoData={seoData}
        entityTitle={bookTitle}
        entityId={bookId}
        bookLanguage={bookLanguage}
        isGeneratingYoutube={isGeneratingYoutubeSeo}
        isGeneratingTiktok={isGeneratingTiktokSeo}
        isGeneratingInstagram={isGeneratingInstagramSeo}
        onGenerateYoutube={handleGenerateYoutubeSeo}
        onGenerateTiktok={handleGenerateTiktokSeo}
        onGenerateInstagram={handleGenerateInstagramSeo}
        onSave={handleSaveSeo}
      />

      {/* Thumbnail Generator Modal */}
      <ThumbnailGeneratorModal
        isOpen={showThumbnailModal}
        onClose={() => setShowThumbnailModal(false)}
        bookId={bookId}
        bookTitle={bookTitle}
        thumbnails={thumbnails}
        activeThumbnailIndex={activeThumbnailIndex}
        onThumbnailUpdate={(newThumb) => {
          setThumbnails((prev) => {
            // Deduplicate: skip if already present (same generatedAt)
            if (prev.some((t) => t.generatedAt === newThumb.generatedAt)) return prev;
            const updated = [...prev, newThumb];
            setActiveThumbnailIndex(updated.length - 1); // newest = active
            return updated;
          });
        }}
        onDeleteThumbnail={async (generatedAt) => {
          try {
            const res = await apiFetch('/api/images/delete-image', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ type: 'thumbnail', bookId, generatedAt }),
            });
            if (res.ok) {
              setThumbnails((prev) => {
                const updated = prev.filter((t) => t.generatedAt !== generatedAt);
                setActiveThumbnailIndex((ai) => Math.min(ai, Math.max(0, updated.length - 1)));
                return updated;
              });
              toast.success(t('export.thumbnailDeleted', 'Thumbnail deleted'));
            }
          } catch {
            toast.error(t('export.thumbnailDeleteError', 'Failed to delete thumbnail'));
          }
        }}
        onSetActiveThumbnail={setActiveThumbnailIndex}
        thumbnailReferenceIds={thumbnailRefIds}
        onThumbnailReferenceIdsChange={setThumbnailRefIds}
        characterRefs={thumbnailCharRefs}
        onCharacterRefsChange={setThumbnailCharRefs}
        availableCharacters={characterIllustrations.characters}
        availableMoments={availableMomentsForThumbnail}
        seoData={seoData}
        targetAgeGroup={targetAgeGroup}
        audience={audience}
        initialThumbnailContext={thumbnailContext}
      />
    </div>
  );
}
