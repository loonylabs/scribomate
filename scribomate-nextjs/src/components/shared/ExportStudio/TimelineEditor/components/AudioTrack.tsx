'use client';

/**
 * AudioTrack Component
 *
 * Unified track container for SFX and Music clips.
 * Config-driven: instantiate twice with different configs for SFX vs Music.
 * Features: DnD repositioning, resize, waveform visualization, audio preview playback.
 */

import React, { useCallback, useMemo, useRef, useEffect } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { AudioClip, type AudioClipConfig } from './AudioClip';
import { AudioSegmentWaveform } from './AudioSegmentWaveform';
import { useMultiAudioAnalysis } from '../hooks/useMultiAudioAnalysis';
import { pixelsToTime } from '../utils/timeUtils';
import { DEBUG_TIMELINE_LAYOUT } from '../utils/constants';
import { playExclusive } from '../utils/timelineAudioManager';
import { TrackContextMenu, type TrackContextAction } from './TrackContextMenu';
import { useTrackContextMenu } from '../hooks/useTrackContextMenu';
import type { SFXTimelineClip, MusicTimelineClip, AudioSource } from '../TimelineEditor.types';
import { getAudioClipUrl } from '../TimelineEditor.types';
import { scheduleFadeEnvelope } from '@/shared/utils/audioFade';
import { getGDriveToken } from '@/lib/hooks/useGDriveToken';
import { extractFileIdFromProxyUrl, fetchGDriveFileAsBlob } from '@/lib/storage/gdriveClient';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';

// ============================================================================
// Audio Track Configuration
// ============================================================================

export interface AudioTrackConfig {
  /** Track type identifier */
  type: 'sfx' | 'music';
  /** data-testid for the track */
  testId: string;
  /** Text shown when track is empty */
  emptyText: string;
  /** Waveform color (CSS rgb) */
  waveformColor: string;
  /** Debug border color class */
  debugBorderColor: string;
  /** Log prefix for console output */
  logPrefix: string;
  /** Clip visual configuration */
  clipConfig: AudioClipConfig;
}

// ============================================================================
// Props
// ============================================================================

export interface AudioTrackProps {
  /** Track configuration */
  config: AudioTrackConfig;
  /** Audio clips to render on the track */
  clips: (SFXTimelineClip | MusicTimelineClip)[];
  /** Pixels per second for positioning and sizing */
  pixelsPerSecond: number;
  /** Currently selected clip ID */
  selectedClipId: string | null;
  /** Current playhead time */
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
  /** Callback when a clip's speed is changed */
  onClipSpeedChange: (clipId: string, speed: number) => void;
  /** Callback when a clip is removed */
  onClipRemove: (clipId: string) => void;
  /** Callback when a clip is split at a specific time */
  onClipSplit?: (clipId: string, splitTime: number) => void;
  /** Callback to move the playhead to a specific time */
  onSeek?: (time: number) => void;
  /** Callback when a track context menu action is triggered */
  onTrackContextAction?: (action: TrackContextAction, insertTime: number) => void;
}

// ============================================================================
// Component
// ============================================================================

export function AudioTrack({
  config,
  clips,
  pixelsPerSecond,
  selectedClipId,
  currentTime,
  height,
  width,
  onClipSelect,
  onClipMove,
  onClipResize,
  onClipSpeedChange,
  onClipRemove,
  onClipSplit,
  onSeek,
  onTrackContextAction,
}: AudioTrackProps) {
  const { contextMenu, handleContextMenu, closeContextMenu } = useTrackContextMenu(pixelsPerSecond);
  // Stable key: only recalculate when audio-relevant fields change (not position)
  const audioSourceKey = clips
    .map((c) => `${c.id}|${c.gdriveFileId ?? ''}|${getAudioClipUrl(c)}|${c.duration}|${c.playbackRate}`)
    .join(';');

  // Convert clips to audio sources for waveform analysis.
  // Priority: persisted `gdriveFileId` (user-uploaded audio) → URL parsing
  // (legacy proxy URLs). Stock SFX/Music with bare `https://` Supabase public
  // URLs have neither and are silently skipped — they currently render
  // without a waveform. Resolving that would require either migrating the
  // public-bucket assets to GDrive or teaching the analyzer to fetch raw
  // URLs; out of scope here.
  const audioSources = useMemo<AudioSource[]>(() => {
    const sources: AudioSource[] = [];
    for (const clip of clips) {
      const mediaRef =
        mediaRefFromProxyUrl(clip.gdriveFileId, 'audio-asset-music') ??
        mediaRefFromProxyUrl(getAudioClipUrl(clip), 'audio-asset-music');
      if (!mediaRef) continue;
      sources.push({
        sectionId: clip.id,
        sectionLabel: '',
        audioMediaRef: mediaRef,
        audioDuration: clip.duration / clip.playbackRate,
      });
    }
    return sources;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioSourceKey]);

  // Load and analyze audio sources for waveform visualization
  const { loadedSources, isLoading, error } = useMultiAudioAnalysis({ audioSources });

  // Configure sensors for drag detection
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    })
  );

  // Handle drag start
  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      onClipSelect(event.active.id as string);
    },
    [onClipSelect]
  );

  // Handle drag end - calculate new position
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, delta } = event;
      if (!delta || (delta.x === 0 && delta.y === 0)) return;

      const clipId = active.id as string;
      const clip = clips.find((c) => c.id === clipId);
      if (!clip) return;

      const deltaTime = pixelsToTime(delta.x, pixelsPerSecond);
      const newStartTime = Math.max(0, clip.startTime + deltaTime);
      onClipMove(clipId, newStartTime);
    },
    [clips, pixelsPerSecond, onClipMove]
  );

  // Deselect when clicking on empty track area
  const handleTrackClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        onClipSelect(null);
      }
    },
    [onClipSelect]
  );

  // Audio playback with ref-based management.
  // Uses MediaElementAudioSourceNode so we can apply linear fade in/out via a
  // GainNode without changing the streaming behavior of HTMLAudioElement.
  // CORS: `crossOrigin="anonymous"` is required for MediaElementSource; the
  // storage proxy already sets Access-Control-Allow-Origin accordingly.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const stopTimeoutRef = useRef<number | null>(null);

  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    return audioContextRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    if (stopTimeoutRef.current !== null) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onpause = null;
      audioRef.current.oncanplaythrough = null;
      audioRef.current = null;
    }
    if (mediaSourceRef.current) {
      try {
        mediaSourceRef.current.disconnect();
      } catch (_) {
        // ignore
      }
      mediaSourceRef.current = null;
    }
    if (gainNodeRef.current) {
      try {
        gainNodeRef.current.disconnect();
      } catch (_) {
        // ignore
      }
      gainNodeRef.current = null;
    }
  }, []);

  const handlePlayClip = useCallback(
    async (clip: SFXTimelineClip | MusicTimelineClip) => {
      stopPlayback();
      playExclusive(() => stopPlayback());

      const clipUrl = getAudioClipUrl(clip);
      let playUrl = clipUrl;
      // Prefer the persisted GDrive fileId (survives blob:URL expiry on reload);
      // fall back to legacy proxy-URL parsing for clips without it.
      const fileId = clip.gdriveFileId ?? extractFileIdFromProxyUrl(clipUrl);
      if (fileId) {
        const token = await getGDriveToken();
        if (token) {
          try {
            const blob = await fetchGDriveFileAsBlob(fileId, token);
            playUrl = URL.createObjectURL(blob);
          } catch { /* fall through to proxy URL */ }
        }
      }

      const audio = new Audio(playUrl);
      audio.crossOrigin = 'anonymous';
      audio.playbackRate = clip.playbackRate;
      // Start playback at the trimmed source offset so preview matches what the
      // master timeline / Remotion export plays. HTMLAudioElement queues this
      // until metadata is ready, so it works even before the audio is loaded.
      const sourceOffset = clip.sourceOffset ?? 0;
      if (sourceOffset > 0) {
        audio.currentTime = sourceOffset;
      }

      audio.onerror = () => {
        console.error(`[${config.logPrefix}] Audio error:`, audio.error?.code, audio.error?.message);
      };
      audio.onended = () => {
        if (audioRef.current === audio) {
          stopPlayback();
        }
        if (playUrl !== clipUrl) URL.revokeObjectURL(playUrl);
      };

      audioRef.current = audio;

      // Effective wall-clock duration of this clip on the timeline.
      // `clip.duration` is already wall-clock (Timeline length in seconds, not
      // source length — see migration.ts: `duration: endTime - startTime`).
      // This value is what the Remotion export also uses for Sequence length,
      // so preview and export play for the exact same wall-clock duration.
      const effectiveDuration = clip.duration;

      // Try to wire through Web Audio for volume + fade. Fall back to plain
      // audio.volume if MediaElementSource creation fails (e.g. CORS issue).
      let wiredViaWebAudio = false;
      try {
        const audioContext = getAudioContext();
        if (audioContext.state === 'suspended') {
          audioContext.resume();
        }

        const mediaSource = audioContext.createMediaElementSource(audio);
        const gainNode = audioContext.createGain();

        scheduleFadeEnvelope(gainNode.gain, audioContext.currentTime, {
          effectiveDuration,
          baseVolume: clip.volume,
          fadeInDuration: clip.fadeIn?.duration ?? 0,
          fadeOutDuration: clip.fadeOut?.duration ?? 0,
        });

        mediaSource.connect(gainNode);
        gainNode.connect(audioContext.destination);

        mediaSourceRef.current = mediaSource;
        gainNodeRef.current = gainNode;
        wiredViaWebAudio = true;
      } catch (webAudioError) {
        console.warn(
          `[${config.logPrefix}] Web Audio wiring failed, falling back to static volume:`,
          webAudioError
        );
      }

      if (!wiredViaWebAudio) {
        // Fallback: static volume, no fade (preserves previous behavior)
        audio.volume = clip.volume;
      }

      audio.play()
        .then(() => {
          // Cap preview playback at the clip's wall-clock duration so that
          // Preview = Export length, independent of the underlying source
          // file length or playbackRate. Without this cap the HTMLAudioElement
          // would keep playing until the source file ends, which can be
          // longer (or shorter) than the timeline clip expects.
          if (audioRef.current === audio) {
            stopTimeoutRef.current = window.setTimeout(() => {
              stopTimeoutRef.current = null;
              if (audioRef.current === audio) {
                stopPlayback();
              }
            }, effectiveDuration * 1000);
          }
        })
        .catch((playError) => {
          console.error(`[${config.logPrefix}] Play failed:`, playError.message);
          if (audioRef.current === audio) {
            stopPlayback();
          }
        });
    },
    [stopPlayback, getAudioContext, config.logPrefix]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => { /* ignore */ });
        audioContextRef.current = null;
      }
    };
  }, [stopPlayback]);

  // Reset speed handler
  const handleResetSpeed = useCallback(
    (clipId: string) => {
      onClipSpeedChange(clipId, 1.0);
    },
    [onClipSpeedChange]
  );

  // Handle resize from AudioClip (convert pixel delta to time)
  const handleClipResize = useCallback(
    (clipId: string, edge: 'start' | 'end', deltaPixels: number) => {
      const clip = clips.find((c) => c.id === clipId);
      if (!clip) return;

      const deltaTime = pixelsToTime(deltaPixels, pixelsPerSecond);
      if (edge === 'start') {
        onClipResize(clipId, 'start', clip.startTime + deltaTime);
      } else {
        onClipResize(clipId, 'end', clip.endTime + deltaTime);
      }
    },
    [clips, pixelsPerSecond, onClipResize]
  );

  // Debug border
  const debugBorder = DEBUG_TIMELINE_LAYOUT ? `border-2 ${config.debugBorderColor}` : '';

  // Grid pattern background
  const gridPattern = (
    <div
      className="absolute inset-0 pointer-events-none opacity-5"
      style={{
        backgroundImage: `
          linear-gradient(to right, var(--border) 1px, transparent 1px),
          linear-gradient(to bottom, var(--border) 1px, transparent 1px)
        `,
        backgroundSize: '50px 100%',
      }}
    />
  );

  // Empty state
  if (clips.length === 0) {
    return (
      <div
        data-testid={config.testId}
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
        onContextMenu={handleContextMenu}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-text-muted text-sm">{config.emptyText}</span>
        </div>
        {gridPattern}
        {contextMenu && onTrackContextAction && (
          <TrackContextMenu
            position={contextMenu.position}
            trackType={config.type}
            insertTime={contextMenu.insertTime}
            onClose={closeContextMenu}
            onAction={onTrackContextAction}
          />
        )}
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      autoScroll={false}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div
        data-testid={config.testId}
        className={`relative border-b border-border bg-panel/50 ${debugBorder}`}
        style={{ height, width, minWidth: '100%' }}
        onClick={handleTrackClick}
        onContextMenu={handleContextMenu}
      >
        {gridPattern}

        {/* Waveform layer (per-clip waveforms) */}
        {!isLoading && !error && (
          <div className="absolute inset-0 opacity-30">
            {clips.map((clip) => {
              const source = loadedSources.find((s) => s.sectionId === clip.id);
              if (!source?.waveformData) return null;

              const effectiveDuration = clip.duration;
              const sourceDuration = clip.duration / clip.playbackRate;
              const sourceOffset = clip.sourceOffset ?? 0;

              return (
                <AudioSegmentWaveform
                  key={`waveform-${clip.id}`}
                  waveformData={source.waveformData}
                  sourceStart={sourceOffset}
                  sourceEnd={sourceOffset + sourceDuration}
                  timelineStart={clip.startTime}
                  timelineEnd={clip.startTime + effectiveDuration}
                  height={height}
                  pixelsPerSecond={pixelsPerSecond}
                  color={config.waveformColor}
                  volume={clip.volume}
                />
              );
            })}
          </div>
        )}

        {/* Render all audio clips */}
        {clips.map((clip) => {
          const isSelected = clip.id === selectedClipId;
          return (
            <AudioClip
              key={clip.id}
              clip={clip}
              config={config.clipConfig}
              pixelsPerSecond={pixelsPerSecond}
              isSelected={isSelected}
              currentTime={currentTime}
              onSelect={() => onClipSelect(clip.id)}
              onMove={(newStartTime) => onClipMove(clip.id, newStartTime)}
              onResize={(edge, delta) => handleClipResize(clip.id, edge, delta)}
              onSpeedChange={(speed) => onClipSpeedChange(clip.id, speed)}
              onPlay={() => handlePlayClip(clip)}
              onResetSpeed={() => handleResetSpeed(clip.id)}
              onRemove={() => onClipRemove(clip.id)}
              onSplit={onClipSplit ? (splitTime) => onClipSplit(clip.id, splitTime) : undefined}
              onSeek={onSeek}
            />
          );
        })}

        {contextMenu && onTrackContextAction && (
          <TrackContextMenu
            position={contextMenu.position}
            trackType={config.type}
            insertTime={contextMenu.insertTime}
            onClose={closeContextMenu}
            onAction={onTrackContextAction}
          />
        )}
      </div>
    </DndContext>
  );
}
