/**
 * useAudioAnalysis Hook
 *
 * Loads and decodes audio files, extracting waveform data for visualization.
 * Uses Web Audio API for cross-browser audio decoding.
 *
 * Story 3: TTS Track
 */

import { useState, useEffect, useRef } from 'react';
import type { WaveformData } from '../TimelineEditor.types';
import { fetchGDriveArrayBuffer } from '@/lib/storage/gdriveClient';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

interface UseAudioAnalysisProps {
  /** Typed media reference for the audio file to analyze. */
  audioMediaRef: MediaRef | null;
  /** Samples per second for waveform (default: 1000) */
  samplesPerSecond?: number;
}

interface UseAudioAnalysisReturn {
  /** Whether audio is currently loading */
  isLoading: boolean;
  /** Error message if loading failed */
  error: string | null;
  /** Decoded audio buffer */
  audioBuffer: AudioBuffer | null;
  /** Waveform data for visualization */
  waveformData: WaveformData | null;
  /** Audio duration in seconds */
  duration: number;
}

/**
 * Downsamples audio channel data to peaks for waveform visualization.
 *
 * @param channelData - Raw audio samples
 * @param targetSamples - Number of peaks to generate
 * @returns Normalized peaks array
 */
function downsampleToPeaks(channelData: Float32Array, targetSamples: number): Float32Array {
  const samplesPerPeak = Math.max(1, Math.floor(channelData.length / targetSamples));
  const peakCount = Math.ceil(channelData.length / samplesPerPeak);
  const peaks = new Float32Array(peakCount);

  for (let i = 0; i < peakCount; i++) {
    const start = i * samplesPerPeak;
    const end = Math.min(start + samplesPerPeak, channelData.length);

    let maxAbs = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(channelData[j]);
      if (abs > maxAbs) maxAbs = abs;
    }
    peaks[i] = maxAbs;
  }

  return peaks;
}

/**
 * Hook for loading and analyzing audio files.
 *
 * Features:
 * - Fetches and decodes audio using Web Audio API
 * - Extracts waveform peaks for visualization
 * - Handles loading states and errors
 * - Cleans up AudioContext on unmount
 *
 * @example
 * ```tsx
 * const { waveformData, isLoading, error, duration } = useAudioAnalysis({
 *   audioUrl: 'https://example.com/audio.mp3',
 * });
 * ```
 */
export function useAudioAnalysis({
  audioMediaRef,
  samplesPerSecond = 1000,
}: UseAudioAnalysisProps): UseAudioAnalysisReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [waveformData, setWaveformData] = useState<WaveformData | null>(null);

  const fileId = audioMediaRef?.fileId ?? null;

  // Track the current fileId to handle race conditions
  const currentFileIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!fileId) {
      setAudioBuffer(null);
      setWaveformData(null);
      setError(null);
      setIsLoading(false);
      currentFileIdRef.current = null;
      return;
    }

    if (currentFileIdRef.current === fileId && audioBuffer) {
      return;
    }

    currentFileIdRef.current = fileId;

    const loadAudio = async () => {
      setIsLoading(true);
      setError(null);

      let audioContext: AudioContext | null = null;

      try {
        audioContext = new AudioContext();

        const arrayBuffer = await fetchGDriveArrayBuffer(fileId);

        if (currentFileIdRef.current !== fileId) return;

        const buffer = await audioContext.decodeAudioData(arrayBuffer);

        if (currentFileIdRef.current !== fileId) return;

        setAudioBuffer(buffer);

        const channelData = buffer.getChannelData(0);
        const targetSamples = Math.ceil(buffer.duration * samplesPerSecond);
        const peaks = downsampleToPeaks(channelData, targetSamples);

        setWaveformData({
          peaks,
          duration: buffer.duration,
          sampleRate: buffer.sampleRate,
        });
      } catch (err) {
        if (currentFileIdRef.current === fileId) {
          const message = err instanceof Error ? err.message : 'Failed to load audio';
          setError(message);
          console.error('[useAudioAnalysis] Error loading audio:', err);
        }
      } finally {
        if (audioContext && audioContext.state !== 'closed') {
          try {
            await audioContext.close();
          } catch {
            // Ignore close errors
          }
        }

        if (currentFileIdRef.current === fileId) {
          setIsLoading(false);
        }
      }
    };

    loadAudio();
  }, [fileId, samplesPerSecond, audioBuffer]);

  return {
    isLoading,
    error,
    audioBuffer,
    waveformData,
    duration: audioBuffer?.duration ?? 0,
  };
}

export type { UseAudioAnalysisProps, UseAudioAnalysisReturn };
