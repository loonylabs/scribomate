'use client';

/**
 * useMediaSession — wires `navigator.mediaSession` for system-level
 * playback metadata + action handlers (lockscreen / bluetooth / browser
 * tab-bar). All optional; no-ops where unsupported (iOS partial, etc.).
 *
 * Cover-art URL is optional — pass a blob: URL once `useGDriveMedia`
 * resolves the cover, or leave undefined to show title-only metadata.
 *
 * Action handlers are unset when the matching callback prop is undefined,
 * giving us "feature-flagged" controls (e.g. don't surface prev-track on
 * the very first track).
 */

import { useEffect } from 'react';

export interface UseMediaSessionOptions {
  title: string;
  artist?: string;
  album?: string;
  /** Cover artwork URL — typically a blob: URL from `useGDriveMedia`. */
  artworkUrl?: string;
  /** Bound to engine `play()`. */
  onPlay?: () => void;
  /** Bound to engine `pause()`. */
  onPause?: () => void;
  /** Bound to engine `seekToTrack(prev)`. */
  onPrevTrack?: () => void;
  /** Bound to engine `seekToTrack(next)`. */
  onNextTrack?: () => void;
  /** Seek backward N seconds (typically 15). */
  onSeekBackward?: (seconds: number) => void;
  /** Seek forward N seconds (typically 15). */
  onSeekForward?: (seconds: number) => void;
  /** Reflect playback state to the system UI. */
  isPlaying?: boolean;
}

function isSupported(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator;
}

function setHandlerSafe(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch {
    // setActionHandler throws on unsupported actions in some browsers.
    // Silent — feature degrades gracefully.
  }
}

export function useMediaSession({
  title,
  artist,
  album,
  artworkUrl,
  onPlay,
  onPause,
  onPrevTrack,
  onNextTrack,
  onSeekBackward,
  onSeekForward,
  isPlaying,
}: UseMediaSessionOptions): void {
  // Metadata
  useEffect(() => {
    if (!isSupported()) return;
    const artwork = artworkUrl
      ? [{ src: artworkUrl, sizes: '512x512', type: 'image/png' }]
      : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: artist ?? '',
      album: album ?? '',
      artwork,
    });
  }, [title, artist, album, artworkUrl]);

  // Playback-state reflection
  useEffect(() => {
    if (!isSupported()) return;
    if (typeof isPlaying === 'boolean') {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } else {
      navigator.mediaSession.playbackState = 'none';
    }
  }, [isPlaying]);

  // Action handlers — bound to live refs so handler identity doesn't drift.
  useEffect(() => {
    if (!isSupported()) return;
    setHandlerSafe('play', onPlay ? () => onPlay() : null);
    setHandlerSafe('pause', onPause ? () => onPause() : null);
    setHandlerSafe('previoustrack', onPrevTrack ? () => onPrevTrack() : null);
    setHandlerSafe('nexttrack', onNextTrack ? () => onNextTrack() : null);
    setHandlerSafe(
      'seekbackward',
      onSeekBackward
        ? (details: MediaSessionActionDetails) => onSeekBackward(details.seekOffset ?? 15)
        : null,
    );
    setHandlerSafe(
      'seekforward',
      onSeekForward
        ? (details: MediaSessionActionDetails) => onSeekForward(details.seekOffset ?? 15)
        : null,
    );

    return () => {
      if (!isSupported()) return;
      setHandlerSafe('play', null);
      setHandlerSafe('pause', null);
      setHandlerSafe('previoustrack', null);
      setHandlerSafe('nexttrack', null);
      setHandlerSafe('seekbackward', null);
      setHandlerSafe('seekforward', null);
    };
  }, [onPlay, onPause, onPrevTrack, onNextTrack, onSeekBackward, onSeekForward]);
}
