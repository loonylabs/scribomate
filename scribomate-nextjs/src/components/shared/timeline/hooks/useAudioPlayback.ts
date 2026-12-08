/**
 * useAudioPlayback Hook
 *
 * Web Audio API timeline playback for AudioTimeline.
 * Schedules AudioBufferSourceNodes per segment for gapless playback.
 * Integrates with timelineAudioManager for exclusive playback.
 */

import { useRef, useState, useCallback, useEffect } from 'react';
import type { AudioTimelineSegment } from '@/lib/voice-assignment/audioTimeline.types';
import { getSegmentEffectiveDuration, getSegmentTimelineEnd } from '@/lib/voice-assignment/audioTimeline.types';
import { playExclusive, stopAll } from '../utils/timelineAudioManager';

interface UseAudioPlaybackProps {
  /** Decoded audio buffers per voice key */
  voiceAudioBuffers: Map<string, AudioBuffer>;
  /** Timeline segments to play */
  segments: AudioTimelineSegment[];
  /** Total timeline duration in seconds */
  duration: number;
}

interface UseAudioPlaybackReturn {
  /** Whether playback is active */
  isPlaying: boolean;
  /** Current playback time in seconds */
  currentTime: number;
  /** Start playback from current position */
  play: () => void;
  /** Pause playback */
  pause: () => void;
  /** Seek to a specific time */
  seekTo: (time: number) => void;
  /** Stop playback and reset to 0 */
  stop: () => void;
}

/**
 * Hook for playing audio timeline segments using Web Audio API.
 *
 * Schedules each segment as a separate AudioBufferSourceNode with precise
 * timing (source.start(when, offset, duration)). Uses requestAnimationFrame
 * for smooth currentTime updates.
 *
 * @example
 * ```tsx
 * const { isPlaying, currentTime, play, pause, seekTo } = useAudioPlayback({
 *   voiceAudioBuffers,
 *   segments,
 *   duration: 30,
 * });
 * ```
 */
export function useAudioPlayback({
  voiceAudioBuffers,
  segments,
  duration,
}: UseAudioPlaybackProps): UseAudioPlaybackReturn {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const startTimeRef = useRef<number>(0); // AudioContext.currentTime at play start
  const offsetTimeRef = useRef<number>(0); // Timeline position at play start
  const rafRef = useRef<number | null>(null);

  // Initialize AudioContext lazily
  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    return audioContextRef.current;
  }, []);

  // Stop all currently playing nodes
  const stopAllNodes = useCallback(() => {
    for (const node of sourceNodesRef.current) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore errors from already-stopped nodes
      }
    }
    sourceNodesRef.current = [];

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // Animation loop for currentTime updates
  const startAnimationLoop = useCallback(() => {
    const tick = () => {
      if (!audioContextRef.current) return;

      const elapsed = audioContextRef.current.currentTime - startTimeRef.current;
      const time = offsetTimeRef.current + elapsed;

      if (time >= duration) {
        // Playback finished
        setCurrentTime(duration);
        setIsPlaying(false);
        stopAllNodes();
        return;
      }

      setCurrentTime(time);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [duration, stopAllNodes]);

  // Schedule all segments from a given start time
  const scheduleSegments = useCallback(
    (fromTime: number) => {
      const ctx = getAudioContext();

      // Sort segments by timelineStart
      const sortedSegments = [...segments].sort((a, b) => a.timelineStart - b.timelineStart);

      for (const segment of sortedSegments) {
        const buffer = voiceAudioBuffers.get(segment.voiceKey);
        if (!buffer) continue;

        const effectiveDuration = getSegmentEffectiveDuration(segment);
        const segEnd = getSegmentTimelineEnd(segment);

        // Skip segments that have already ended
        if (segEnd <= fromTime) continue;

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = segment.playbackRate;
        source.connect(ctx.destination);

        // Calculate when to start this node relative to AudioContext time
        const segStartsAt = segment.timelineStart - fromTime;

        if (segStartsAt >= 0) {
          // Segment starts in the future — schedule it
          const when = ctx.currentTime + segStartsAt;
          source.start(when, segment.sourceStart, segment.sourceEnd - segment.sourceStart);
        } else {
          // Segment already started — play from the middle
          const offset = fromTime - segment.timelineStart;
          const sourceOffset = segment.sourceStart + (offset * segment.playbackRate);
          const remainingSourceDuration = segment.sourceEnd - sourceOffset;

          if (remainingSourceDuration > 0) {
            source.start(0, sourceOffset, remainingSourceDuration);
          }
        }

        sourceNodesRef.current.push(source);

        // Clean up when this node finishes
        source.onended = () => {
          const idx = sourceNodesRef.current.indexOf(source);
          if (idx >= 0) {
            sourceNodesRef.current.splice(idx, 1);
          }
        };
      }
    },
    [segments, voiceAudioBuffers, getAudioContext]
  );

  // Play from current position
  const play = useCallback(() => {
    if (voiceAudioBuffers.size === 0 || segments.length === 0) return;

    // Stop any other timeline audio
    playExclusive(() => {
      stopAllNodes();
      setIsPlaying(false);
    });

    const ctx = getAudioContext();

    // If at end, restart from beginning
    const startFrom = currentTime >= duration ? 0 : currentTime;

    stopAllNodes();
    offsetTimeRef.current = startFrom;
    startTimeRef.current = ctx.currentTime;

    scheduleSegments(startFrom);
    setIsPlaying(true);
    startAnimationLoop();
  }, [
    voiceAudioBuffers,
    segments,
    currentTime,
    duration,
    getAudioContext,
    stopAllNodes,
    scheduleSegments,
    startAnimationLoop,
  ]);

  // Pause
  const pause = useCallback(() => {
    if (!isPlaying) return;

    // Save current position
    if (audioContextRef.current) {
      const elapsed = audioContextRef.current.currentTime - startTimeRef.current;
      const time = Math.min(offsetTimeRef.current + elapsed, duration);
      setCurrentTime(time);
    }

    stopAllNodes();
    setIsPlaying(false);
  }, [isPlaying, duration, stopAllNodes]);

  // Seek to a specific time
  const seekTo = useCallback(
    (time: number) => {
      const clampedTime = Math.max(0, Math.min(time, duration));
      setCurrentTime(clampedTime);

      if (isPlaying) {
        // Reschedule from new position
        stopAllNodes();

        const ctx = getAudioContext();
        offsetTimeRef.current = clampedTime;
        startTimeRef.current = ctx.currentTime;

        scheduleSegments(clampedTime);
        startAnimationLoop();
      }
    },
    [duration, isPlaying, stopAllNodes, getAudioContext, scheduleSegments, startAnimationLoop]
  );

  // Stop and reset
  const stop = useCallback(() => {
    stopAllNodes();
    setIsPlaying(false);
    setCurrentTime(0);
  }, [stopAllNodes]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAllNodes();
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close();
        audioContextRef.current = null;
      }
    };
  }, [stopAllNodes]);

  return {
    isPlaying,
    currentTime,
    play,
    pause,
    seekTo,
    stop,
  };
}
