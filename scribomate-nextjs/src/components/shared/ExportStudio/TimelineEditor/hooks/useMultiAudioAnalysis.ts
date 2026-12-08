/**
 * useMultiAudioAnalysis Hook
 *
 * Loads and analyzes multiple audio sources for multi-section TTS track.
 * Concatenates waveforms and manages audio buffers for each section.
 *
 * @since Multi-Section TTS Track (Story 3 Extension)
 */

import { useState, useEffect, useMemo } from 'react';
import type { AudioSource, WaveformData } from '../TimelineEditor.types';
import { fetchGDriveArrayBuffer } from '@/lib/storage/gdriveClient';

export interface UseMultiAudioAnalysisProps {
  /** Audio sources from all sections */
  audioSources: AudioSource[];
}

export interface LoadedAudioSource extends AudioSource {
  /** Audio buffer for this section */
  audioBuffer: AudioBuffer | null;
  /** Waveform data for visualization */
  waveformData: WaveformData | null;
  /** Timeline start offset for this section (seconds) */
  timelineOffset: number;
  /** Loading state */
  isLoading: boolean;
  /** Error message if loading failed */
  error: string | null;
}

export interface UseMultiAudioAnalysisReturn {
  /** Loaded audio sources with buffers and waveforms */
  loadedSources: LoadedAudioSource[];
  /** Total duration across all sections (seconds) */
  totalDuration: number;
  /** Whether any audio is still loading */
  isLoading: boolean;
  /** Error message if any audio failed to load */
  error: string | null;
  /** Get audio buffer for a specific section */
  getAudioBuffer: (sectionId: string) => AudioBuffer | null;
  /** Get timeline offset for a specific section */
  getTimelineOffset: (sectionId: string) => number;
}

/**
 * Load and analyze multiple audio sources for multi-section TTS track.
 *
 * Audio sources are concatenated sequentially:
 * - Section 1: 0s - duration1
 * - Section 2: duration1 - (duration1 + duration2)
 * - Section 3: (duration1 + duration2) - (duration1 + duration2 + duration3)
 */
export function useMultiAudioAnalysis({
  audioSources,
}: UseMultiAudioAnalysisProps): UseMultiAudioAnalysisReturn {
  const [loadedSources, setLoadedSources] = useState<LoadedAudioSource[]>([]);

  // Stable key for AUDIO LOADING ONLY — fetch + decode is the expensive work
  // (~hundreds of ms per file). Duration changes (trim handles, playbackRate)
  // must NOT trigger a reload because the underlying audio file is the same.
  // Layout offsets that depend on duration are computed separately below.
  const audioLoadKey = audioSources
    .map(s => `${s.sectionId}|${s.audioMediaRef.fileId}`)
    .join(';');

  // Load all audio sources
  useEffect(() => {
    if (audioSources.length === 0) {
      setLoadedSources([]);
      return;
    }

    let cancelled = false;

    const loadAudios = async () => {
      const results: LoadedAudioSource[] = [];

      // Initialize all sources with loading state first (progressive rendering).
      // `timelineOffset` is set to 0 here and overlaid via the dynamic
      // computation below; downstream consumers read it from the merged output.
      for (const source of audioSources) {
        results.push({
          ...source,
          audioBuffer: null,
          waveformData: null,
          timelineOffset: 0,
          isLoading: true,
          error: null,
        });
      }

      // Set initial loading state
      if (!cancelled) {
        setLoadedSources([...results]);
      }

      // Single AudioContext for all decodes — avoids Chrome's ~6 context limit
      const audioContext = new AudioContext();
      try {
        // Load each audio and update progressively
        for (let i = 0; i < audioSources.length; i++) {
          if (cancelled) break;

          const source = audioSources[i];

          try {
            const arrayBuffer = await fetchGDriveArrayBuffer(source.audioMediaRef.fileId);
            const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

            // Generate waveform data
            const waveformData = generateWaveformData(audioBuffer);

            // Update this specific source
            results[i] = {
              ...results[i],
              audioBuffer,
              waveformData,
              isLoading: false,
            };

            // Progressive update - show waveform as soon as it's ready!
            if (!cancelled) {
              setLoadedSources([...results]);
            }
          } catch (err) {
            results[i] = {
              ...results[i],
              error: err instanceof Error ? err.message : 'Failed to load audio',
              isLoading: false,
            };

            // Update error state
            if (!cancelled) {
              setLoadedSources([...results]);
            }
          }
        }
      } finally {
        await audioContext.close();
      }
    };

    loadAudios();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioLoadKey]);

  // Compute timeline offsets dynamically from current durations. This recomputes
  // on every prop change but is O(n) and does NOT touch the network — it only
  // re-derives where each section starts on the timeline. Used by TTS-Track for
  // sequential section concatenation; SFX/Music tracks ignore the offset.
  const timelineOffsets = useMemo(() => {
    const offsets = new Map<string, number>();
    let currentOffset = 0;
    for (const source of audioSources) {
      offsets.set(source.sectionId, currentOffset);
      currentOffset += source.audioDuration;
    }
    return offsets;
  }, [audioSources]);

  // Merge live timeline offsets onto loaded sources so downstream consumers
  // see fresh values without forcing the audio to reload.
  const loadedSourcesWithOffsets = useMemo<LoadedAudioSource[]>(() => {
    return loadedSources.map((s) => ({
      ...s,
      timelineOffset: timelineOffsets.get(s.sectionId) ?? 0,
    }));
  }, [loadedSources, timelineOffsets]);

  // Calculate total duration from current props (cheap, recomputed on trim)
  const totalDuration = useMemo(() => {
    return audioSources.reduce((sum, source) => sum + source.audioDuration, 0);
  }, [audioSources]);

  // Check if any audio is still loading
  const isLoading = useMemo(() => {
    return loadedSourcesWithOffsets.some((s) => s.isLoading);
  }, [loadedSourcesWithOffsets]);

  // Check for errors
  const error = useMemo(() => {
    const failed = loadedSourcesWithOffsets.find((s) => s.error);
    return failed?.error || null;
  }, [loadedSourcesWithOffsets]);

  // Helper: Get audio buffer for a specific section
  const getAudioBuffer = (sectionId: string): AudioBuffer | null => {
    const source = loadedSources.find((s) => s.sectionId === sectionId);
    return source?.audioBuffer || null;
  };

  // Helper: Get timeline offset for a specific section
  const getTimelineOffset = (sectionId: string): number => {
    return timelineOffsets.get(sectionId) ?? 0;
  };

  return {
    loadedSources: loadedSourcesWithOffsets,
    totalDuration,
    isLoading,
    error,
    getAudioBuffer,
    getTimelineOffset,
  };
}

/**
 * Generate waveform data from audio buffer.
 * Simplified version - samples the audio at intervals.
 */
function generateWaveformData(audioBuffer: AudioBuffer): WaveformData {
  const channelData = audioBuffer.getChannelData(0); // Use first channel
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;

  // Sample every ~0.01 seconds for visualization
  const samplesPerPoint = Math.floor(sampleRate * 0.01);
  const numPoints = Math.floor(channelData.length / samplesPerPoint);

  const peaks: number[] = [];
  const rms: number[] = [];

  for (let i = 0; i < numPoints; i++) {
    const start = i * samplesPerPoint;
    const end = Math.min(start + samplesPerPoint, channelData.length);

    let maxPeak = 0;
    let sumSquares = 0;
    let count = 0;

    for (let j = start; j < end; j++) {
      const sample = Math.abs(channelData[j]);
      maxPeak = Math.max(maxPeak, sample);
      sumSquares += sample * sample;
      count++;
    }

    peaks.push(maxPeak);
    rms.push(Math.sqrt(sumSquares / count));
  }

  return {
    peaks: new Float32Array(peaks),
    duration,
    sampleRate: 1 / 0.01, // Points per second
  };
}
