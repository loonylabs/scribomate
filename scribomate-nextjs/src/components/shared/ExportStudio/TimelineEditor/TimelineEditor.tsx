'use client';

/**
 * TimelineEditor Component
 *
 * Main timeline editor for video editing with horizontal timeline,
 * tracks for audio and images, playhead, and zoom controls.
 *
 * Story 1: Foundation - Basic timeline structure without functional clips.
 * Story 2: Image Track with clips (extends this)
 * Story 3: TTS Track with segments (extends this)
 * Story 4: Animation System - Animation editor panel for clips
 */

import React, { useRef, useCallback, useState, useMemo, useEffect, forwardRef, useImperativeHandle } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  TimelineEditorProps,
  TimelineEditorHandle,
  TimelineClip,
  ClipAnimation,
  VideoClipSettings,
  AudioSettings,
  OverlaySettings,
  TextOverlaySettings,
  AudioSegment,
  ImageTimelineClip,
  SFXTimelineClip,
  MusicTimelineClip,
  OverlayTimelineClip,
  TextOverlayTimelineClip,
} from './TimelineEditor.types';
import { isImageClip, isVideoClip, isSFXClip, isMusicClip, isAudioClip, isOverlayClip, isTextOverlayClip } from './TimelineEditor.types';
import { useTimelineState } from './hooks/useTimelineState';
import { usePlayheadSync } from './hooks/usePlayheadSync';
import { useImageTrack } from './hooks/useImageTrack';
import { TimeRuler } from './components/TimeRuler';
import { Playhead } from './components/Playhead';
import { Track } from './components/Track';
import { ClipTrack } from './components/ClipTrack';
import { TTSTrack } from './components/TTSTrack';
import { AudioTrack } from './components/AudioTrack';
import { SFX_CLIP_CONFIG } from './components/AudioClip';
import { MUSIC_CLIP_CONFIG } from './components/AudioClip';
import { AudioClipEditor } from './components/AudioClipEditor';
import { OverlayTrack } from './components/OverlayTrack';
import { OverlayClipEditor } from './components/OverlayClipEditor';
import { TextOverlayClipEditor } from './components/TextOverlayClipEditor';
import type { AudioTrackConfig } from './components/AudioTrack';
import { TrackLabel } from './components/TrackLabel';
import { ZoomControls } from './components/ZoomControls';
import { ClipAnimationEditor } from './components/ClipAnimationEditor';
import { VideoClipEditor } from './components/VideoClipEditor';
import { TrackResizeHandle } from './components/TrackResizeHandle';
import { TIMELINE_CONSTANTS, DEFAULT_TRACKS } from './utils/constants';
import { useTimelineZoom } from '@/components/shared/timeline/hooks/useTimelineZoom';
import { Button } from '@/components/design-system/Button';
import { RotateCcw, Link, Lock, Unlock } from 'lucide-react';

/** Track height state type */
type TrackHeights = Record<string, number>;

/** Audio track configurations */
const SFX_TRACK_CONFIG: AudioTrackConfig = {
  type: 'sfx',
  testId: 'track-sfx',
  emptyText: 'No sound effects on timeline',
  waveformColor: 'rgb(79, 209, 197)',
  debugBorderColor: 'border-blue-500',
  logPrefix: 'SFXTrack',
  clipConfig: SFX_CLIP_CONFIG,
};

const MUSIC_TRACK_CONFIG: AudioTrackConfig = {
  type: 'music',
  testId: 'track-music',
  emptyText: 'No background music on timeline',
  waveformColor: 'rgb(139, 92, 246)',
  debugBorderColor: 'border-purple-500',
  logPrefix: 'MusicTrack',
  clipConfig: MUSIC_CLIP_CONFIG,
};

/**
 * Timeline Video Editor
 *
 * Features:
 * - Horizontal scrolling timeline
 * - Time ruler with click-to-seek
 * - Draggable playhead synced with Remotion Player
 * - Zoom controls (0.5x to 10x)
 * - Track containers for Audio (TTS) and Images
 *
 * @example
 * <TimelineEditor
 *   ref={timelineRef}
 *   duration={totalDuration}
 *   playerRef={playerRef}
 *   fps={30}
 * />
 */
export const TimelineEditor = forwardRef<TimelineEditorHandle, TimelineEditorProps>(function TimelineEditor({
  duration,
  playerRef,
  fps = 30,
  initialClips = [],
  onClipsChange,
  onClipSelect,
  // External clip selection control (for lifting state up)
  externalSelectedClipId,
  onClipAnimationUpdate,
  onTtsSegmentSelect: onTtsSegmentSelectExternal,
  pendingTtsSegmentUpdate: externalPendingTtsSegmentUpdate,
  // Story 3: TTS Track (Multi-Section Support)
  audioSources = [],
  initialAudioSegmentsBySection,
  onAudioSegmentsChange,
  onAudioEditDataChange,
  // Story 4: Animation System
  showAnimationEditor = true,
  // Auto-link lock
  autoLinkEnabled: autoLinkEnabledProp,
  onAutoLinkChange,
  // Image track reset
  onResetImageClips,
  // Replace image in clip (opens gallery picker)
  onClipReplaceImage,
  onClipToggleImageMode,
  // Story 5: Layout enhancements
  autoFillHeight = false,
  // Track context menu
  onTrackContextAction,
  onSeekTo,
}, ref) {
  const { t } = useTranslation();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Container height for auto-fill calculation
  const [containerHeight, setContainerHeight] = useState(0);

  // Track heights state (resizable tracks)
  const [trackHeights, setTrackHeights] = useState<TrackHeights>(() => {
    const initial: TrackHeights = {};
    DEFAULT_TRACKS.forEach((track) => {
      initial[track.id] = TIMELINE_CONSTANTS.DEFAULT_TRACK_HEIGHT;
    });
    return initial;
  });

  // Track if user has manually resized (disable auto-fill for manually resized tracks)
  const [manuallyResized, setManuallyResized] = useState<Set<string>>(new Set());
  const [audioResetSignal, setAudioResetSignal] = useState(0);

  // TTS segment selection (separate from clip selection)
  const [selectedTtsSegment, setSelectedTtsSegment] = useState<AudioSegment | null>(null);
  const [pendingSegmentUpdate, setPendingSegmentUpdate] = useState<{ segmentId: string; updates: Partial<AudioSettings>; timestamp: number } | null>(null);

  // Measure container height for auto-fill
  useEffect(() => {
    if (!autoFillHeight || !containerRef.current) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
      }
    });

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [autoFillHeight]);


  // Note: Track height calculation moved to getEffectiveTrackHeight for cleaner logic
  // (auto-fill with perfect space distribution is now handled there)

  // Get effective track height - respects manual resize over auto-fill
  // WITH PERFECT FILL: When autoFillHeight active, ALWAYS use full available space (no gaps, no overflow)
  const getEffectiveTrackHeight = useCallback(
    (trackId: string): number => {
      // Without auto-fill: use manual or default heights (legacy behavior)
      if (!autoFillHeight || containerHeight === 0) {
        return trackHeights[trackId] || TIMELINE_CONSTANTS.DEFAULT_TRACK_HEIGHT;
      }

      // With auto-fill: ALWAYS distribute available space (ensures perfect fill)
      const availableHeight = containerHeight;
      const trackSpace = Math.max(
        0,
        availableHeight -
          TIMELINE_CONSTANTS.RULER_HEIGHT -
          DEFAULT_TRACKS.length * TIMELINE_CONSTANTS.RESIZE_HANDLE_HEIGHT -
          TIMELINE_CONSTANTS.SCROLLBAR_HEIGHT
      );

      // If NO tracks manually resized: use default proportions (30% images, 25% tts, 15% overlay, 15% sfx, 15% music)
      if (manuallyResized.size === 0) {
        if (trackId === 'images') return trackSpace * 0.30;
        if (trackId === 'tts') return trackSpace * 0.25;
        if (trackId === 'overlay') return trackSpace * 0.15;
        if (trackId === 'sfx') return trackSpace * 0.15;
        if (trackId === 'music') return trackSpace * 0.15;
        return TIMELINE_CONSTANTS.DEFAULT_TRACK_HEIGHT;
      }

      // If tracks ARE manually resized: preserve proportions but scale to fill available space
      const manualTotal = DEFAULT_TRACKS.reduce(
        (sum, track) => sum + (trackHeights[track.id] || TIMELINE_CONSTANTS.DEFAULT_TRACK_HEIGHT),
        0
      );
      const manualHeight = trackHeights[trackId] || TIMELINE_CONSTANTS.DEFAULT_TRACK_HEIGHT;
      const proportion = manualHeight / manualTotal;

      return Math.max(TIMELINE_CONSTANTS.MIN_TRACK_HEIGHT, trackSpace * proportion);
    },
    [autoFillHeight, containerHeight, trackHeights, manuallyResized]
  );

  // Handle track height change (from resize handles)
  const handleTrackHeightChange = useCallback((trackId: string, newHeight: number) => {
    // Mark as manually resized to disable auto-fill for this track
    setManuallyResized((prev) => new Set(prev).add(trackId));
    setTrackHeights((prev) => ({
      ...prev,
      [trackId]: newHeight,
    }));
  }, []);

  // Timeline state management
  const {
    currentTime,
    zoom,
    pixelsPerSecond,
    scrollLeft,
    isPlaying,
    timelineWidth,
    seekTo,
    setCurrentTime,
    setScrollLeft,
    setIsPlaying,
    setZoomLevel,
  } = useTimelineState({ duration });

  // Zoom-to-point behavior (wheel → cursor, buttons → playhead)
  // playerRef + fps let zoom-to-playhead read the live frame during playback
  // (we no longer mirror playback into `currentTime` state on every frame).
  const { handleZoomChange } = useTimelineZoom({
    scrollContainerRef,
    zoom,
    currentTime,
    setZoomLevel,
    playerRef,
    fps,
  });

  // Clip Track state management (Story 2 + Story 6: Video clips + Story 7: SFX clips)
  const {
    clips,
    selectedClip: internalSelectedClip,
    selectedClipId: internalSelectedClipId,
    selectClip: internalSelectClip,
    moveClip,
    resizeClip,
    splitClip,
    removeClip,
    addClip,
    setClipAnimation,
    setVideoSettings,
    setClipSpeed,
    setAudioSettings,
    setOverlaySettings,
    setOverlayAnimation,
    setTextOverlaySettings,
    moveClipToNeighbour,
    setClipLink,
    splitAndLink,
    linkAllClips,
    setClips,
    autoLinkEnabled,
    setAutoLinkEnabled,
  } = useImageTrack({ initialClips, autoLinkEnabled: autoLinkEnabledProp, onAutoLinkChange });

  // Wrap onClipAnimationUpdate to also update internal state
  // This ensures internal clips stay in sync when animation changes externally (from modal's sidepanel)
  const handleAnimationUpdate = useCallback(
    (clipId: string, animation: ClipAnimation) => {
      // Always update internal state
      setClipAnimation(clipId, animation);
      // Notify parent if callback exists
      onClipAnimationUpdate?.(clipId, animation);
    },
    [setClipAnimation, onClipAnimationUpdate]
  );

  // Handle video settings update (Story 6)
  const handleVideoSettingsUpdate = useCallback(
    (clipId: string, settings: VideoClipSettings) => {
      setVideoSettings(clipId, settings);
    },
    [setVideoSettings]
  );

  // Expose setClipAnimation, setVideoSettings, setAudioSettings, setOverlaySettings, setOverlayAnimation, and addClip to parent via ref
  useImperativeHandle(ref, () => ({
    setClipAnimation: handleAnimationUpdate,
    setVideoSettings: handleVideoSettingsUpdate,
    setAudioSettings,
    setOverlaySettings,
    setOverlayAnimation,
    setTextOverlaySettings,
    addClip,
    setClips,
    setClipLink,
    moveClipToNeighbour,
    linkAllClips,
    setAutoLinkEnabled,
  }), [handleAnimationUpdate, handleVideoSettingsUpdate, setAudioSettings, setOverlaySettings, setOverlayAnimation, setTextOverlaySettings, addClip, setClips, setClipLink, moveClipToNeighbour, linkAllClips, setAutoLinkEnabled]);

  // Support external clip selection control (for lifting state to modal level)
  const isExternalControl = externalSelectedClipId !== undefined;
  const selectedClipId = isExternalControl ? externalSelectedClipId : internalSelectedClipId;
  const selectedClip = useMemo(
    () => (selectedClipId ? clips.find((c) => c.id === selectedClipId) ?? null : null),
    [clips, selectedClipId]
  );
  const selectClip = useCallback(
    (clipId: string | null) => {
      internalSelectClip(clipId);
      // Deselect TTS segment when selecting a clip (mutually exclusive)
      if (clipId) setSelectedTtsSegment(null);
      // Always notify parent (for external control scenarios)
      const selected = clipId ? clips.find((c) => c.id === clipId) ?? null : null;
      onClipSelect?.(selected);
    },
    [internalSelectClip, clips, onClipSelect]
  );

  // TTS segment selection handler
  const handleTtsSegmentSelect = useCallback(
    (segment: AudioSegment | null) => {
      setSelectedTtsSegment(segment);
      onTtsSegmentSelectExternal?.(segment);
      // Deselect clip when selecting a TTS segment (mutually exclusive)
      if (segment) {
        internalSelectClip(null);
        onClipSelect?.(null);
      }
    },
    [internalSelectClip, onClipSelect, onTtsSegmentSelectExternal]
  );

  // Handle audio settings update (SFX/Music clips)
  const handleAudioSettingsUpdate = useCallback(
    (settings: AudioSettings) => {
      if (selectedClipId) {
        setAudioSettings(selectedClipId, settings);
      }
    },
    [selectedClipId, setAudioSettings]
  );

  // Handle TTS segment settings update
  const handleTtsSettingsUpdate = useCallback(
    (settings: AudioSettings) => {
      if (!selectedTtsSegment) return;
      // Update local selection state
      setSelectedTtsSegment((prev) =>
        prev ? { ...prev, volume: settings.volume, playbackRate: settings.playbackRate, fadeIn: settings.fadeIn, fadeOut: settings.fadeOut } : null
      );
      // Propagate to TTSTrack's segment state
      setPendingSegmentUpdate({
        segmentId: selectedTtsSegment.id,
        updates: { volume: settings.volume, playbackRate: settings.playbackRate, fadeIn: settings.fadeIn, fadeOut: settings.fadeOut },
        timestamp: Date.now(),
      });
    },
    [selectedTtsSegment]
  );

  // Playhead-Player synchronization
  const { seekPlayer, startDrag, endDrag } = usePlayheadSync({
    playerRef,
    fps,
    onTimeUpdate: setCurrentTime,
    onPlayingChange: setIsPlaying,
  });

  // Story 4: Get previous image clip for Auto-Link / Match Previous
  const previousClip = useMemo(() => {
    if (!selectedClip || !isImageClip(selectedClip)) return null;
    const sortedImageClips = clips.filter(isImageClip).sort((a, b) => a.startTime - b.startTime);
    const currentIndex = sortedImageClips.findIndex((c) => c.id === selectedClip.id);
    return currentIndex > 0 ? sortedImageClips[currentIndex - 1] : null;
  }, [clips, selectedClip]);

  // Handle clip selection change
  const handleClipSelect = useCallback(
    (clipId: string | null) => {
      selectClip(clipId); // This already calls onClipSelect
    },
    [selectClip]
  );

  // Story 4: Close animation editor
  const handleCloseAnimationEditor = useCallback(() => {
    selectClip(null); // This already calls onClipSelect
  }, [selectClip]);

  // Notify parent when clips change
  React.useEffect(() => {
    onClipsChange?.(clips);
  }, [clips, onClipsChange]);

  // Handle playhead drag
  // seekTo is intentionally omitted here — calling setCurrentTime on every mousemove
  // would re-render all tracks/clips at drag rate. Position is applied directly to DOM
  // by the Playhead component; seekTo fires once at drag end via endDrag's snapshot.
  const handlePlayheadDrag = useCallback(
    (newTime: number) => {
      seekPlayer(newTime);
    },
    [seekPlayer]
  );

  // Handle click on ruler to seek
  const handleRulerClick = useCallback(
    (time: number) => {
      seekTo(time);
      seekPlayer(time);
    },
    [seekTo, seekPlayer]
  );

  // Fit entire timeline into visible viewport
  const handleFitToView = useCallback(() => {
    if (!scrollContainerRef.current || duration <= 0) return;
    const viewportWidth = scrollContainerRef.current.clientWidth;
    const fitZoom = viewportWidth / (duration * TIMELINE_CONSTANTS.BASE_PIXELS_PER_SECOND);
    setZoomLevel(fitZoom);
  }, [duration, setZoomLevel]);

  // Handle horizontal scroll
  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      setScrollLeft(e.currentTarget.scrollLeft);
    },
    [setScrollLeft]
  );

  // Calculate total height (sum of all track heights + ruler + resize handles)
  const totalHeight = useMemo(() => {
    const tracksHeight = DEFAULT_TRACKS.reduce(
      (sum, track) => sum + getEffectiveTrackHeight(track.id),
      0
    );
    // Add space for resize handles (one per track, at bottom of each)
    const resizeHandlesHeight = DEFAULT_TRACKS.length * TIMELINE_CONSTANTS.RESIZE_HANDLE_HEIGHT;
    return TIMELINE_CONSTANTS.RULER_HEIGHT + tracksHeight + resizeHandlesHeight;
  }, [getEffectiveTrackHeight]);

  return (
    <div
      ref={containerRef}
      data-testid="timeline-editor"
      className={`flex bg-panel border border-border rounded-lg overflow-hidden ${
        autoFillHeight ? 'h-full' : ''
      }`}
    >
      {/* Main Timeline Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Timeline Area */}
        <div className="flex flex-1 min-h-0">
          {/* OUTER: No vertical scroll - tracks always fill available height */}
          <div className="flex-1 overflow-y-hidden overflow-x-hidden">
            {/* INNER: Flex container with exact height matching available space */}
            <div className="flex" style={{ height: totalHeight }}>
              {/* Track Labels (left column) - no overflow, scrolls with parent */}
              <div
                className="flex-shrink-0 border-r border-border bg-surface flex flex-col"
                style={{ width: TIMELINE_CONSTANTS.TRACK_LABEL_WIDTH }}
              >
                {/* Zoom controls in ruler spacer */}
                <div
                  className="border-b border-border flex items-center justify-center"
                  style={{ height: TIMELINE_CONSTANTS.RULER_HEIGHT }}
                >
                  <ZoomControls
                    zoom={zoom}
                    minZoom={TIMELINE_CONSTANTS.MIN_ZOOM}
                    maxZoom={TIMELINE_CONSTANTS.MAX_ZOOM}
                    onZoomChange={handleZoomChange}
                    onFitToView={handleFitToView}
                    compact
                  />
                </div>
                {/* Track labels with integrated resize handles */}
                {DEFAULT_TRACKS.map((track) => (
                  <TrackLabel
                    key={track.id}
                    label={track.label}
                    height={getEffectiveTrackHeight(track.id)}
                    trackId={track.id}
                    onHeightChange={handleTrackHeightChange}
                    infoTooltip={
                      track.type === 'tts'
                        ? t('export.timelineEditor.audioSegmentInfo', 'Segments based on silence detection')
                        : undefined
                    }
                    action={
                      track.type === 'tts' ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setAudioResetSignal((prev) => prev + 1)}
                          title={t('export.timelineEditor.resetAudio', 'Reset audio segments')}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </Button>
                      ) : track.type === 'images' ? (
                        <div className="flex items-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setAutoLinkEnabled(!autoLinkEnabled)}
                            title={autoLinkEnabled
                              ? t('export.timelineEditor.autoLinkOff', 'Disable auto-link lock')
                              : t('export.timelineEditor.autoLinkOn', 'Enable auto-link lock (keep all images linked)')
                            }
                            className={autoLinkEnabled ? 'text-emerald-500' : ''}
                          >
                            {autoLinkEnabled ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={linkAllClips}
                            title={t('export.timelineEditor.linkAllImages', 'Link all images to right neighbour')}
                          >
                            <Link className="w-3.5 h-3.5" />
                          </Button>
                          {onResetImageClips && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={onResetImageClips}
                              title={t('export.timelineEditor.resetImages', 'Redistribute images evenly across audio')}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      ) : undefined
                    }
                  />
                ))}
              </div>

              {/* Scrollable Timeline Content - horizontal scroll only */}
              <div
                ref={scrollContainerRef}
                className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden"
                onScroll={handleScroll}
              >
                <div
                  data-testid="timeline-content"
                  className="relative"
                  style={{
                    width: Math.max(timelineWidth, 200),
                    height: totalHeight,
                  }}
                >
              {/* Time Ruler */}
              <TimeRuler
                duration={duration}
                pixelsPerSecond={pixelsPerSecond}
                onTimeClick={handleRulerClick}
              />

              {/* Tracks with resize handles - no marginTop needed, TimeRuler is in flow */}
              <div>
                {DEFAULT_TRACKS.map((track) => {
                  const trackHeight = getEffectiveTrackHeight(track.id);

                  // Use ClipTrack for images/videos (Story 6: unified clip track)
                  if (track.type === 'images') {
                    return (
                      <React.Fragment key={track.id}>
                        <ClipTrack
                          clips={clips}
                          pixelsPerSecond={pixelsPerSecond}
                          selectedClipId={selectedClipId}
                          currentTime={currentTime}
                          height={trackHeight}
                          width={timelineWidth}
                          onClipSelect={handleClipSelect}
                          onClipMove={moveClip}
                          onClipResize={resizeClip}
                          onClipSplit={splitClip}
                          onClipRemove={removeClip}
                          onSeek={seekTo}
                          onClipMoveToNeighbour={moveClipToNeighbour}
                          onClipReplaceImage={onClipReplaceImage}
                          onClipToggleImageMode={onClipToggleImageMode}
                          onShiftClickSplit={splitAndLink}
                          onTrackContextAction={onTrackContextAction}
                        />
                        {/* Resize handle at bottom of track */}
                        <TrackResizeHandle
                          trackId={track.id}
                          currentHeight={trackHeight}
                          onHeightChange={handleTrackHeightChange}
                          width={timelineWidth}
                        />
                      </React.Fragment>
                    );
                  }

                  // Use OverlayTrack for overlay + text overlay clips
                  if (track.type === 'overlay') {
                    const overlayClips = clips.filter((c) => isOverlayClip(c) || isTextOverlayClip(c));
                    return (
                      <React.Fragment key={track.id}>
                        <OverlayTrack
                          clips={overlayClips}
                          pixelsPerSecond={pixelsPerSecond}
                          selectedClipId={selectedClipId}
                          currentTime={currentTime}
                          height={trackHeight}
                          width={timelineWidth}
                          onClipSelect={handleClipSelect}
                          onClipMove={moveClip}
                          onClipResize={resizeClip}
                          onClipRemove={removeClip}
                          onTrackContextAction={onTrackContextAction}
                        />
                        <TrackResizeHandle
                          trackId={track.id}
                          currentHeight={trackHeight}
                          onHeightChange={handleTrackHeightChange}
                          width={timelineWidth}
                        />
                      </React.Fragment>
                    );
                  }

                  // Use AudioTrack for SFX and Music (unified component)
                  if (track.type === 'sfx' || track.type === 'music') {
                    const trackConfig = track.type === 'sfx' ? SFX_TRACK_CONFIG : MUSIC_TRACK_CONFIG;
                    const audioClips = track.type === 'sfx'
                      ? clips.filter(isSFXClip)
                      : clips.filter(isMusicClip);
                    return (
                      <React.Fragment key={track.id}>
                        <AudioTrack
                          config={trackConfig}
                          clips={audioClips}
                          pixelsPerSecond={pixelsPerSecond}
                          selectedClipId={selectedClipId}
                          currentTime={currentTime}
                          height={trackHeight}
                          width={timelineWidth}
                          onClipSelect={handleClipSelect}
                          onClipMove={moveClip}
                          onClipResize={resizeClip}
                          onClipSpeedChange={setClipSpeed}
                          onClipRemove={removeClip}
                          onClipSplit={splitClip}
                          onSeek={seekTo}
                          onTrackContextAction={onTrackContextAction}
                        />
                        <TrackResizeHandle
                          trackId={track.id}
                          currentHeight={trackHeight}
                          onHeightChange={handleTrackHeightChange}
                          width={timelineWidth}
                        />
                      </React.Fragment>
                    );
                  }

                  // Use TTSTrack for TTS audio (Story 3)
                  return (
                    <React.Fragment key={track.id}>
                      <TTSTrack
                        audioSources={audioSources}
                        initialSegmentsBySection={initialAudioSegmentsBySection}
                        resetSignal={audioResetSignal}
                        pixelsPerSecond={pixelsPerSecond}
                        currentTime={currentTime}
                        height={trackHeight}
                        width={timelineWidth}
                        selectedSegmentId={selectedTtsSegment?.id ?? null}
                        onSegmentSelect={handleTtsSegmentSelect}
                        pendingSegmentUpdate={externalPendingTtsSegmentUpdate || pendingSegmentUpdate}
                        onSegmentsChange={onAudioSegmentsChange}
                        onAudioEditDataChange={onAudioEditDataChange}
                        onSeek={onSeekTo || seekTo}
                      />
                      {/* Resize handle at bottom of track */}
                      <TrackResizeHandle
                        trackId={track.id}
                        currentHeight={trackHeight}
                        onHeightChange={handleTrackHeightChange}
                        width={timelineWidth}
                      />
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Playhead (spans full height, above tracks) */}
              <Playhead
                currentTime={currentTime}
                pixelsPerSecond={pixelsPerSecond}
                height={totalHeight}
                playerRef={playerRef}
                fps={fps}
                onDragStart={startDrag}
                onDrag={handlePlayheadDrag}
                onDragEnd={endDrag}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
      </div>

      {/* Editor panels (shown when a clip is selected) */}
      {/* Note: When using externalSelectedClipId, the parent should render the appropriate editor */}
      {showAnimationEditor && !isExternalControl && (selectedClip || selectedTtsSegment) && (
        <div className="flex-shrink-0 border-l border-border">
          {selectedClip && isImageClip(selectedClip) ? (
            <ClipAnimationEditor
              clip={selectedClip as ImageTimelineClip}
              previousClip={previousClip && isImageClip(previousClip) ? previousClip as ImageTimelineClip : null}
              onUpdate={handleAnimationUpdate}
              onClose={handleCloseAnimationEditor}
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
              onUpdate={(settings) => setOverlaySettings(selectedClip.id, settings)}
              onAnimationUpdate={(clipId, animation) => setOverlayAnimation(clipId, animation)}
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
              onUpdate={(settings) => setTextOverlaySettings(selectedClip.id, settings)}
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
              title={selectedTtsSegment.label || `TTS Segment`}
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
  );
});
