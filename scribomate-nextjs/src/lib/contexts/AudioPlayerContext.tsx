/**
 * AudioPlayerContext
 *
 * Provides centralized audio playback management at page level.
 * Audio continues playing when switching sidepanel tabs but stops on page navigation.
 *
 * Usage:
 * 1. Wrap page with <AudioPlayerProvider>
 * 2. Use usePageAudioPlayer() in components for playback control
 *
 * @since Audio Export Feature v1.2 - Fix for tab-switch audio interruption
 */

'use client';

import React, {
  createContext,
  useContext,
  useRef,
  useState,
  useCallback,
  useEffect,
} from 'react';
import { usePathname } from 'next/navigation';
import { logger } from '@/lib/logging';

/**
 * Extract stable path from URL (without query parameters)
 * This allows comparison of signed URLs that may have different tokens
 */
function getStablePath(url: string): string {
  try {
    const urlObj = new URL(url);
    return urlObj.pathname;
  } catch {
    // If URL parsing fails, return the original
    return url;
  }
}

/**
 * Audio player state
 */
interface AudioPlayerState {
  /** URL of currently loaded audio */
  currentUrl: string | null;
  /** Stable path of current URL (for comparison) */
  currentPath: string | null;
  /** Whether audio is currently playing */
  isPlaying: boolean;
  /** Error message if playback failed */
  error: string | null;
}

/**
 * Context value interface
 */
interface AudioPlayerContextValue {
  /** Current player state */
  state: AudioPlayerState;
  /** Play audio from URL */
  play: (url: string) => Promise<void>;
  /** Pause current audio */
  pause: () => void;
  /** Stop and reset audio */
  stop: () => void;
  /** Toggle play/pause for a specific URL */
  togglePlay: (url: string) => Promise<void>;
  /** Check if a specific URL is currently playing */
  isUrlPlaying: (url: string) => boolean;
  /** Clear error state */
  clearError: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

/**
 * AudioPlayerProvider Props
 */
interface AudioPlayerProviderProps {
  children: React.ReactNode;
}

/**
 * AudioPlayerProvider Component
 *
 * Provides audio playback context. Audio element is managed at this level,
 * surviving child component unmounts (like sidepanel tab switches).
 * Automatically stops audio on page navigation.
 */
export function AudioPlayerProvider({ children }: AudioPlayerProviderProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<AudioPlayerState>({
    currentUrl: null,
    currentPath: null,
    isPlaying: false,
    error: null,
  });

  // Track pathname for navigation detection
  const pathname = usePathname();
  const prevPathnameRef = useRef(pathname);

  // Stop audio on page navigation
  // Note: setState within effect is intentional here - navigation events are external
  // triggers that require immediate state reset. This is a valid use case per React docs.
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      // Page changed - stop audio
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({
        currentUrl: null,
        currentPath: null,
        isPlaying: false,
        error: null,
      });
      prevPathnameRef.current = pathname;
    }
  }, [pathname]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    };
  }, []);

  // Play audio from URL
  const play = useCallback(async (url: string) => {
    try {
      setState((prev) => ({ ...prev, error: null }));

      // If different URL, create new audio element
      if (!audioRef.current || audioRef.current.src !== url) {
        if (audioRef.current) {
          audioRef.current.pause();
        }

        audioRef.current = new Audio(url);

        audioRef.current.onended = () => {
          setState((prev) => ({ ...prev, isPlaying: false }));
        };

        audioRef.current.onerror = () => {
          setState((prev) => ({
            ...prev,
            isPlaying: false,
            error: 'Failed to load audio',
          }));
        };
      }

      await audioRef.current.play();
      setState({
        currentUrl: url,
        currentPath: getStablePath(url),
        isPlaying: true,
        error: null,
      });
    } catch (err) {
      logger.error('Playback error', { context: 'AudioPlayerContext', error: err instanceof Error ? err.message : String(err) });
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        error: 'Failed to play audio',
      }));
    }
  }, []);

  // Pause current audio
  const pause = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      setState((prev) => ({ ...prev, isPlaying: false }));
    }
  }, []);

  // Stop and reset audio
  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setState((prev) => ({ ...prev, isPlaying: false }));
  }, []);

  // Toggle play/pause for a specific URL
  // Uses path comparison to handle signed URLs with different tokens
  const togglePlay = useCallback(
    async (url: string) => {
      if (!url) return;

      const urlPath = getStablePath(url);

      // If this URL (by path) is playing, pause it
      if (state.currentPath === urlPath && state.isPlaying) {
        pause();
        return;
      }

      // Otherwise play this URL (will stop any other playing audio)
      await play(url);
    },
    [state.currentPath, state.isPlaying, pause, play]
  );

  // Check if a specific URL is currently playing
  // Uses path comparison to handle signed URLs with different tokens
  const isUrlPlaying = useCallback(
    (url: string) => {
      if (!url || !state.currentPath) return false;
      const urlPath = getStablePath(url);
      return state.currentPath === urlPath && state.isPlaying;
    },
    [state.currentPath, state.isPlaying]
  );

  // Clear error state
  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  const value: AudioPlayerContextValue = {
    state,
    play,
    pause,
    stop,
    togglePlay,
    isUrlPlaying,
    clearError,
  };

  return <AudioPlayerContext.Provider value={value}>{children}</AudioPlayerContext.Provider>;
}

/**
 * Hook to access the page-level audio player
 *
 * Must be used within an AudioPlayerProvider.
 * For components that need audio playback that survives tab switches.
 *
 * @throws Error if used outside AudioPlayerProvider
 */
export function usePageAudioPlayer(): AudioPlayerContextValue {
  const context = useContext(AudioPlayerContext);
  if (!context) {
    throw new Error('usePageAudioPlayer must be used within an AudioPlayerProvider');
  }
  return context;
}

/**
 * Hook to check if AudioPlayerProvider is available
 *
 * Returns null if not within provider (for graceful degradation).
 */
export function useOptionalPageAudioPlayer(): AudioPlayerContextValue | null {
  return useContext(AudioPlayerContext);
}
