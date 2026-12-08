/**
 * useSegmentPlayback Hook
 *
 * Plays a segment of an audio buffer using Web Audio API.
 * Supports playback speed adjustment, volume, linear fades, and immediate stop.
 *
 * Story 3 Fix: Audio segment preview playback
 */

import { useRef, useCallback, useEffect } from 'react';
import { scheduleFadeEnvelope } from '@/shared/utils/audioFade';

export interface SegmentPlaybackFade {
  /** Peak volume (0..1), default 1 */
  volume?: number;
  /** Fade in duration in seconds (applied to the effective segment start) */
  fadeInDuration?: number;
  /** Fade out duration in seconds (applied to the effective segment end) */
  fadeOutDuration?: number;
}

interface UseSegmentPlaybackProps {
  /** Decoded audio buffer */
  audioBuffer: AudioBuffer | null;
}

interface UseSegmentPlaybackReturn {
  /** Play a segment of the audio */
  playSegment: (
    sourceStart: number,
    sourceEnd: number,
    playbackRate: number,
    fade?: SegmentPlaybackFade
  ) => void;
  /** Stop current playback */
  stopPlayback: () => void;
  /** Whether audio is currently playing */
  isPlaying: boolean;
}

/**
 * Hook for playing audio segments using Web Audio API.
 *
 * Features:
 * - Slices audio buffer to exact source range
 * - Applies playback speed
 * - No network request (uses in-memory buffer)
 * - Automatic cleanup on unmount
 *
 * Algorithm:
 * 1. Create AudioContext
 * 2. Create AudioBufferSourceNode from buffer
 * 3. Set playback rate
 * 4. Start at sourceStart offset
 * 5. Stop at sourceEnd
 *
 * @example
 * ```tsx
 * const { playSegment, stopPlayback } = useSegmentPlayback({ audioBuffer });
 *
 * // Play segment from 2.5s to 5.0s at 1.5x speed
 * playSegment(2.5, 5.0, 1.5);
 * ```
 */
export function useSegmentPlayback({
  audioBuffer,
}: UseSegmentPlaybackProps): UseSegmentPlaybackReturn {
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const isPlayingRef = useRef(false);

  // Initialize AudioContext lazily (on first playback)
  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  }, []);

  /**
   * Stop current playback if any.
   */
  const stopPlayback = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch (e) {
        // Ignore error if already stopped
      }
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (gainNodeRef.current) {
      try {
        gainNodeRef.current.disconnect();
      } catch (e) {
        // Ignore disconnect errors
      }
      gainNodeRef.current = null;
    }
    isPlayingRef.current = false;
  }, []);

  /**
   * Play a segment of the audio buffer.
   */
  const playSegment = useCallback(
    (
      sourceStart: number,
      sourceEnd: number,
      playbackRate: number,
      fade?: SegmentPlaybackFade
    ) => {
      if (!audioBuffer) {
        console.warn('[useSegmentPlayback] No audio buffer available');
        return;
      }

      // Stop any current playback
      stopPlayback();

      try {
        const audioContext = getAudioContext();

        // Create buffer source
        const source = audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.playbackRate.value = playbackRate;

        // Create gain node for volume + fades
        const gainNode = audioContext.createGain();

        // Calculate source duration (in source time) and effective playback duration
        // (in wall-clock time, after speed adjustment).
        const sourceDuration = sourceEnd - sourceStart;
        const effectiveDuration = sourceDuration / playbackRate;

        // Schedule fade envelope via shared helper. Ramps run in wall-clock time
        // (audioContext.currentTime), matching the Remotion export's computeClipGain.
        scheduleFadeEnvelope(gainNode.gain, audioContext.currentTime, {
          effectiveDuration,
          baseVolume: fade?.volume ?? 1,
          fadeInDuration: fade?.fadeInDuration ?? 0,
          fadeOutDuration: fade?.fadeOutDuration ?? 0,
        });

        // Connect: source → gain → destination
        source.connect(gainNode);
        gainNode.connect(audioContext.destination);

        // Start playback at sourceStart, stop at sourceEnd
        source.start(0, sourceStart, sourceDuration);

        // Store references for cleanup
        sourceNodeRef.current = source;
        gainNodeRef.current = gainNode;
        isPlayingRef.current = true;

        // Cleanup when playback ends naturally
        source.onended = () => {
          if (sourceNodeRef.current === source) {
            sourceNodeRef.current = null;
            if (gainNodeRef.current) {
              try {
                gainNodeRef.current.disconnect();
              } catch (e) {
                // ignore
              }
              gainNodeRef.current = null;
            }
            isPlayingRef.current = false;
          }
        };
      } catch (error) {
        console.error('[useSegmentPlayback] Playback error:', error);
        isPlayingRef.current = false;
      }
    },
    [audioBuffer, getAudioContext, stopPlayback]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      if (audioContextRef.current) {
        audioContextRef.current.close();
        audioContextRef.current = null;
      }
    };
  }, [stopPlayback]);

  return {
    playSegment,
    stopPlayback,
    isPlaying: isPlayingRef.current,
  };
}
