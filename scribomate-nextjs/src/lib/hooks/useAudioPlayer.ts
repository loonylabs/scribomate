/**
 * useAudioPlayer Hook
 *
 * Manages audio playback state for a single audio URL.
 * Provides play/pause functionality with error handling.
 *
 * When used within AudioPlayerProvider (page-level), audio persists across
 * sidepanel tab switches but stops on page navigation.
 *
 * When used outside AudioPlayerProvider, falls back to local audio element
 * that stops when component unmounts.
 *
 * @since Audio Export Feature v1.1
 * @updated v1.2 - Added AudioPlayerContext integration for tab-switch persistence
 */

'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useOptionalPageAudioPlayer } from '@/lib/contexts/AudioPlayerContext';
import { logger } from '@/lib/logging';

/**
 * Hook return type
 */
export interface UseAudioPlayerReturn {
  /** Whether audio is currently playing */
  isPlaying: boolean;
  /** Error message if playback failed */
  audioError: string | null;
  /** Toggle play/pause */
  togglePlay: () => Promise<void>;
  /** Stop playback */
  stop: () => void;
  /** Clear error state */
  clearError: () => void;
}

/**
 * useAudioPlayer Hook
 *
 * @param audioUrl - URL of the audio file to play
 * @returns Audio player state and control functions
 */
export function useAudioPlayer(audioUrl: string | null | undefined): UseAudioPlayerReturn {
  // Try to use page-level audio player context (survives tab switches)
  const pageAudioPlayer = useOptionalPageAudioPlayer();

  // Fallback: local audio element (original behavior)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [localIsPlaying, setLocalIsPlaying] = useState(false);
  const [localAudioError, setLocalAudioError] = useState<string | null>(null);

  // If context is available, use it
  const useContext = !!pageAudioPlayer;

  // Cleanup local audio on unmount or URL change (only when not using context)
  useEffect(() => {
    if (useContext) return; // Context handles its own cleanup

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [audioUrl, useContext]);

  // Toggle play/pause - context version
  const togglePlayWithContext = useCallback(async () => {
    if (!audioUrl || !pageAudioPlayer) return;
    await pageAudioPlayer.togglePlay(audioUrl);
  }, [audioUrl, pageAudioPlayer]);

  // Toggle play/pause - local fallback version
  const togglePlayLocal = useCallback(async () => {
    if (!audioUrl) return;

    try {
      setLocalAudioError(null);

      if (localIsPlaying && audioRef.current) {
        audioRef.current.pause();
        setLocalIsPlaying(false);
        return;
      }

      // Create new audio element if needed or URL changed
      if (!audioRef.current || audioRef.current.src !== audioUrl) {
        if (audioRef.current) {
          audioRef.current.pause();
        }
        audioRef.current = new Audio(audioUrl);
        audioRef.current.onended = () => setLocalIsPlaying(false);
        audioRef.current.onerror = () => {
          setLocalAudioError('Failed to load audio');
          setLocalIsPlaying(false);
        };
      }

      await audioRef.current.play();
      setLocalIsPlaying(true);
    } catch (err) {
      logger.error('Playback error', { context: 'useAudioPlayer', error: String(err) });
      setLocalAudioError('Failed to play audio');
      setLocalIsPlaying(false);
    }
  }, [audioUrl, localIsPlaying]);

  // Stop playback - context version
  const stopWithContext = useCallback(() => {
    pageAudioPlayer?.stop();
  }, [pageAudioPlayer]);

  // Stop playback - local fallback version
  const stopLocal = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setLocalIsPlaying(false);
    }
  }, []);

  // Clear error - context version
  const clearErrorWithContext = useCallback(() => {
    pageAudioPlayer?.clearError();
  }, [pageAudioPlayer]);

  // Clear error - local fallback version
  const clearErrorLocal = useCallback(() => {
    setLocalAudioError(null);
  }, []);

  // Return context-based or local-based implementation
  if (useContext && pageAudioPlayer) {
    return {
      isPlaying: pageAudioPlayer.isUrlPlaying(audioUrl || ''),
      audioError: pageAudioPlayer.state.error,
      togglePlay: togglePlayWithContext,
      stop: stopWithContext,
      clearError: clearErrorWithContext,
    };
  }

  // Fallback to local implementation
  return {
    isPlaying: localIsPlaying,
    audioError: localAudioError,
    togglePlay: togglePlayLocal,
    stop: stopLocal,
    clearError: clearErrorLocal,
  };
}
