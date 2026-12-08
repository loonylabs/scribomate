'use client';

/**
 * TTSTrack Component (Multi-Section)
 *
 * Container for the TTS (Text-to-Speech) audio track supporting multiple sections.
 * Displays concatenated waveforms, segments from all sections, and gaps.
 *
 * Story 3: TTS Track (Extended for Multi-Section Support)
 */

import React, { useEffect, useMemo, useCallback, useRef } from 'react';
import { useMultiAudioAnalysis } from '../hooks/useMultiAudioAnalysis';
import { useMultiSectionTTS } from '../hooks/useMultiSectionTTS';
import { useMultiSilenceDetection } from '../hooks/useMultiSilenceDetection';
import { AudioSegmentWaveform } from './AudioSegmentWaveform';
import { AudioSegmentClip } from './AudioSegmentClip';
import { GapIndicator } from './GapIndicator';
import { TrackContextMenu } from './TrackContextMenu';
import { useTrackContextMenu } from '../hooks/useTrackContextMenu';
import { DEBUG_TIMELINE_LAYOUT } from '../utils/constants';
import { playExclusive } from '../utils/timelineAudioManager';
import { scheduleFadeEnvelope } from '@/shared/utils/audioFade';
import type { TTSTrackProps, AudioSegment, AudioSource } from '../TimelineEditor.types';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * TTS Track container with waveform visualization and segments (Multi-Section).
 *
 * Features:
 * - Loads multiple audio sources from all sections
 * - Automatic silence detection for segmentation (per section)
 * - Concatenated waveform visualization
 * - Draggable segments with section labels (S1, S2, S3)
 * - Speed control per segment
 * - Notifies parent of changes for persistence
 *
 * Data Flow:
 * 1. audioSources → useMultiAudioAnalysis (load all audios)
 * 2. audioBuffers → useSilenceDetection (per section)
 * 3. segments → useMultiSectionTTS (concatenate & manage)
 * 4. onSegmentsChange → parent (for persistence)
 *
 * @example
 * ```tsx
 * <TTSTrack
 *   audioSources={[
 *     { sectionId: 's1', sectionLabel: 'S1', audioUrl: '...', audioDuration: 30 },
 *     { sectionId: 's2', sectionLabel: 'S2', audioUrl: '...', audioDuration: 25 },
 *   ]}
 *   initialSegmentsBySection={segmentMap}
 *   pixelsPerSecond={50}
 *   currentTime={10.5}
 *   height={60}
 *   width={1000}
 *   onSegmentsChange={(sectionId, segments) => save(sectionId, segments)}
 * />
 * ```
 */
export function TTSTrack({
  audioSources,
  initialSegmentsBySection,
  resetSignal,
  silenceDetectionOptions,
  pixelsPerSecond,
  currentTime,
  height,
  width,
  selectedSegmentId,
  onSegmentSelect,
  pendingSegmentUpdate,
  onSegmentsChange,
  onAudioEditDataChange,
  onSeek,
}: TTSTrackProps) {
  const { contextMenu, handleContextMenu, closeContextMenu } = useTrackContextMenu(pixelsPerSecond);
  // Load and analyze all audio sources
  const {
    loadedSources,
    totalDuration: audioDuration,
    isLoading: audioLoading,
    error: audioError,
    getAudioBuffer,
    getTimelineOffset,
  } = useMultiAudioAnalysis({ audioSources });

  // Detect silence for each section (generate initial segments)
  const detectedSegmentsBySection = useMultiSilenceDetection({ loadedSources, options: silenceDetectionOptions });

  // Manage segments for all sections
  const {
    segments,
    totalDuration,
    moveSegment,
    setSegmentSpeed,
    updateSegmentSettings,
    trimSegment,
    removeGap,
    splitSegment,
    resetSectionSegments,
    getAudioEditData,
    getSectionSegments,
  } = useMultiSectionTTS({
    audioSources,
    initialSegmentsBySection: initialSegmentsBySection || detectedSegmentsBySection,
    getTimelineOffset,
  });


  // Apply pending segment settings updates from editor panel
  useEffect(() => {
    if (!pendingSegmentUpdate) return;
    const { segmentId, updates } = pendingSegmentUpdate;
    updateSegmentSettings(segmentId, updates);
  }, [pendingSegmentUpdate, updateSegmentSettings]);

  // Track which sections we've notified to avoid duplicate calls
  const notifiedSegmentsRef = useRef<Map<string, string>>(new Map());

  // Notify parent when segments change (with deduplication)
  // IMPORTANT: Use GLOBAL segments (with offsets) for signature, not section-relative!
  // This ensures we detect position changes correctly
  useEffect(() => {
    for (const source of audioSources) {
      // Get section-relative segments for saving
      const sectionSegments = getSectionSegments(source.sectionId);
      if (sectionSegments.length === 0) continue;

      // Get GLOBAL segments for this section (for signature comparison)
      const globalSegments = segments.filter(s => s.sectionId === source.sectionId);

      // Create signature from GLOBAL positions (includes offset) + source boundaries.
      // IMPORTANT: Must include every field the Remotion Player reads per segment.
      // Missing fields here = silent state drop: local segment state updates, but the
      // parent's audioEditsBySection map never refreshes, so the Player keeps rendering
      // the stale values. Keep this in sync with what useTimelineScenes passes to the
      // SectionAudioTrack segments (see useTimelineScenes.ts → segments.map).
      const signature = globalSegments
        .map((s) => [
          s.id,
          s.timelineStart.toFixed(2),
          s.timelineEnd.toFixed(2),
          s.playbackRate,
          s.sourceStart.toFixed(3),
          s.sourceEnd.toFixed(3),
          s.volume ?? 1,
          s.fadeIn?.duration ?? 0,
          s.fadeOut?.duration ?? 0,
        ].join(':'))
        .join('|');

      const lastSignature = notifiedSegmentsRef.current.get(source.sectionId);

      // Only notify if signature changed
      if (signature !== lastSignature) {
        // Call the callback with the full audio edit data
        if (onAudioEditDataChange) {
          const audioEditData = getAudioEditData(source.sectionId);
          if (audioEditData) {
            onAudioEditDataChange(source.sectionId, audioEditData);
          }
        }

        notifiedSegmentsRef.current.set(source.sectionId, signature);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segments, audioSources]);

  // Track initialization per section
  const initializedSectionsRef = useRef(new Set<string>());

  // Initialize segments from detected silence when new sections are loaded
  useEffect(() => {
    for (const [sectionId, detectedSegments] of detectedSegmentsBySection) {
      // Skip if already initialized
      if (initializedSectionsRef.current.has(sectionId)) continue;

      // Check if we have saved segments (and they're not empty!)
      const savedSegments = initialSegmentsBySection?.get(sectionId);
      if (savedSegments && savedSegments.length > 0) {
        initializedSectionsRef.current.add(sectionId);
        continue;
      }

      // Initialize with detected segments
      if (detectedSegments.length > 0) {
        resetSectionSegments(sectionId, detectedSegments);
        initializedSectionsRef.current.add(sectionId);
      }
    }
  }, [detectedSegmentsBySection, initialSegmentsBySection, resetSectionSegments]);

  // Reset segments when reset button is clicked (re-run silence detection)
  const prevResetSignalRef = useRef(resetSignal);
  useEffect(() => {
    if (resetSignal === prevResetSignalRef.current) return;
    prevResetSignalRef.current = resetSignal;

    for (const [sectionId, detectedSegments] of detectedSegmentsBySection) {
      if (detectedSegments.length > 0) {
        resetSectionSegments(sectionId, detectedSegments);
      }
    }
  }, [resetSignal, detectedSegmentsBySection, resetSectionSegments]);

  // NOTE: Notification logic removed from TTSTrack to avoid infinite loop
  // The parent (TimelineEditorModal) should handle persistence directly
  // when it saves the timeline, not on every segment change

  // Audio playback with source node tracking (stop previous before new play)
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);

  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext();
    }
    return audioContextRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch (_) {
        // Ignore if already stopped
      }
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (gainNodeRef.current) {
      try {
        gainNodeRef.current.disconnect();
      } catch (_) {
        // Ignore disconnect errors
      }
      gainNodeRef.current = null;
    }
  }, []);

  const handlePlaySegment = useCallback(
    (segment: AudioSegment) => {
      const audioBuffer = getAudioBuffer(segment.sectionId);
      if (!audioBuffer) return;

      stopPlayback();
      playExclusive(() => stopPlayback());

      try {
        const audioContext = getAudioContext();
        // Resume AudioContext if suspended (browser autoplay policy)
        if (audioContext.state === 'suspended') {
          audioContext.resume();
        }

        const source = audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.playbackRate.value = segment.playbackRate;

        // Gain node for volume + linear fade in/out.
        // Shared helper mirrors computeClipGain() in the Remotion export,
        // guaranteeing Preview = Export parity.
        const gainNode = audioContext.createGain();

        const sourceDuration = segment.sourceEnd - segment.sourceStart;
        const effectiveDuration = sourceDuration / segment.playbackRate;

        scheduleFadeEnvelope(gainNode.gain, audioContext.currentTime, {
          effectiveDuration,
          baseVolume: segment.volume ?? 1,
          fadeInDuration: segment.fadeIn?.duration ?? 0,
          fadeOutDuration: segment.fadeOut?.duration ?? 0,
        });

        // Chain: BufferSource → GainNode → destination
        source.connect(gainNode);
        gainNode.connect(audioContext.destination);

        source.start(0, segment.sourceStart, sourceDuration);

        sourceNodeRef.current = source;
        gainNodeRef.current = gainNode;
        source.onended = () => {
          if (sourceNodeRef.current === source) {
            sourceNodeRef.current = null;
            if (gainNodeRef.current) {
              try {
                gainNodeRef.current.disconnect();
              } catch (_) {
                // ignore
              }
              gainNodeRef.current = null;
            }
          }
        };
      } catch (error) {
        console.error('[TTSTrack] Failed to play segment:', error);
      }
    },
    [getAudioBuffer, getAudioContext, stopPlayback]
  );

  const handleResetSpeed = useCallback(
    (segmentId: string) => {
      setSegmentSpeed(segmentId, 1.0);
    },
    [setSegmentSpeed]
  );

  const handleDownloadSegment = useCallback(
    async (segment: AudioSegment) => {
      const source = audioSources.find((s) => s.sectionId === segment.sectionId);
      if (!source?.audioMediaRef) return;

      try {
        const response = await apiFetch('/api/media/audio/slice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            // Server slice route reads fileId, fetches source from GDrive via
            // its service account, then slices & returns the blob.
            audioUrl: `https://drive.google.com/uc?id=${source.audioMediaRef.fileId}&export=download`,
            sourceStart: segment.sourceStart,
            sourceEnd: segment.sourceEnd,
            label: source.sectionLabel || 'segment',
          }),
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: 'Download failed' }));
          console.error('[TTSTrack] Download failed:', err.error);
          return;
        }

        const blob = await response.blob();
        const disposition = response.headers.get('Content-Disposition');
        const filenameMatch = disposition?.match(/filename="(.+?)"/);
        const filename = filenameMatch?.[1] || 'segment.mp3';

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      } catch (error) {
        console.error('[TTSTrack] Download error:', error);
      }
    },
    [audioSources]
  );

  const handleRemoveSegment = useCallback(
    (segmentId: string) => {
      // Find which section this segment belongs to
      const segment = segments.find((s) => s.id === segmentId);
      if (!segment) return;

      const sectionSegments = getSectionSegments(segment.sectionId);
      const updatedSegments = sectionSegments.filter((s) => s.id !== segmentId);
      resetSectionSegments(segment.sectionId, updatedSegments);
    },
    [segments, getSectionSegments, resetSectionSegments]
  );

  // Calculate gaps between segments
  const gaps = useMemo(() => {
    const result: Array<{
      id: string;
      startTime: number;
      endTime: number;
      afterSegmentId: string;
    }> = [];

    if (segments.length < 2) return result;

    for (let i = 0; i < segments.length - 1; i++) {
      const current = segments[i];
      const next = segments[i + 1];
      const gapStart = current.timelineEnd;
      const gapEnd = next.timelineStart;

      if (gapEnd - gapStart > 0.05) {
        // Minimum 50ms gap to show
        result.push({
          id: `gap-${current.id}-${next.id}`,
          startTime: gapStart,
          endTime: gapEnd,
          afterSegmentId: current.id,
        });
      }
    }

    return result;
  }, [segments]);

  // Get section label for a segment
  const getSectionLabel = useCallback(
    (sectionId: string): string => {
      const source = audioSources.find((s) => s.sectionId === sectionId);
      return source?.sectionLabel || '?';
    },
    [audioSources]
  );

  // Loading state
  if (audioLoading) {
    return (
      <div
        className="relative border-b border-border bg-surface/30"
        style={{ height, width }}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-text-muted text-sm">Loading audio...</span>
        </div>
      </div>
    );
  }

  // Error state
  if (audioError) {
    return (
      <div
        className="relative border-b border-border bg-surface/30"
        style={{ height, width }}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-red-400 text-sm">Error: {audioError}</span>
        </div>
      </div>
    );
  }

  // No audio state
  if (audioSources.length === 0) {
    return (
      <div
        className="relative border-b border-border bg-surface/30"
        style={{ height, width }}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-text-muted text-sm">No audio</span>
        </div>
      </div>
    );
  }

  // Debug border color: GREEN for TTS track
  const debugBorder = DEBUG_TIMELINE_LAYOUT ? 'border-2 border-green-500' : '';

  return (
    <div
      data-testid="tts-track"
      className={`relative border-b border-border ${debugBorder}`}
      style={{ height, width }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onSegmentSelect?.(null);
      }}
      onContextMenu={handleContextMenu}
    >
      {/* Per-segment waveforms from all sections */}
      <div className="absolute inset-0 opacity-30">
        {segments.map((segment) => {
          const source = loadedSources.find((s) => s.sectionId === segment.sectionId);
          if (!source?.waveformData) return null;

          return (
            <AudioSegmentWaveform
              key={`waveform-${segment.id}`}
              waveformData={source.waveformData}
              sourceStart={segment.sourceStart}
              sourceEnd={segment.sourceEnd}
              timelineStart={segment.timelineStart}
              timelineEnd={segment.timelineEnd}
              height={height}
              pixelsPerSecond={pixelsPerSecond}
              color="rgb(139, 92, 246)" // accent-violet
              volume={segment.volume ?? 1}
            />
          );
        })}
      </div>

      {/* Gap indicators */}
      {gaps.map((gap) => (
        <GapIndicator
          key={gap.id}
          startTime={gap.startTime}
          endTime={gap.endTime}
          pixelsPerSecond={pixelsPerSecond}
          onRemoveGap={() => {
            // removeGap expects the ID of the segment BEFORE the gap
            // gap.afterSegmentId is already the correct segment ID
            removeGap(gap.afterSegmentId);
          }}
        />
      ))}

      {/* Audio segments with section labels */}
      {segments.map((segment) => (
        <AudioSegmentClip
          key={segment.id}
          segment={segment}
          sectionLabel={getSectionLabel(segment.sectionId)}
          pixelsPerSecond={pixelsPerSecond}
          isSelected={segment.id === selectedSegmentId}
          onSelect={() => onSegmentSelect?.(segment)}
          onMove={(newStart) => moveSegment(segment.id, newStart)}
          onSpeedChange={(speed) => setSegmentSpeed(segment.id, speed)}
          onPlay={() => handlePlaySegment(segment)}
          onDownload={() => handleDownloadSegment(segment)}
          onResetSpeed={() => handleResetSpeed(segment.id)}
          onRemove={() => handleRemoveSegment(segment.id)}
          onTrim={(edge, delta) => trimSegment(segment.id, edge, delta)}
          onSplit={(splitTime) => splitSegment(segment.id, splitTime)}
          onSeek={onSeek}
        />
      ))}

      {contextMenu && onSeek && (
        <TrackContextMenu
          position={contextMenu.position}
          trackType="tts"
          insertTime={contextMenu.insertTime}
          onClose={closeContextMenu}
          onAction={() => {}}
          onMovePlayhead={onSeek}
        />
      )}
    </div>
  );
}
