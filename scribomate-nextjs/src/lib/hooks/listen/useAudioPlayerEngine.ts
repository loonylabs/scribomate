'use client';

/**
 * useAudioPlayerEngine — gapless 2×audio ping-pong playback for `/listen`.
 *
 * Two `<HTMLAudioElement>` instances are kept alive for the lifetime of the
 * hook. One is the "active" element (currently playing); the other is the
 * "next" element (preloading the upcoming track). When the active track's
 * `ended` event fires we swap roles instead of reloading — which gives
 * true gapless playback. Preload starts at 80 % of the current track.
 *
 * The hook is intentionally egress-agnostic: callers pass `blobUrl` per
 * track (resolved upstream via `useGDriveMedia`). The engine never knows
 * about MediaRef / OAuth / Google Drive — keeping it testable and the
 * audit-trail clean.
 *
 * Track-list changes are handled: when the active track's blob-url is
 * still present in the new list, playback continues with adjusted
 * `currentTrackIndex`; otherwise the engine resets to track 0.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface AudioTrack {
  id: string;
  /** Title used by MediaSession + UI. */
  name: string;
  /** Resolved blob: URL. Pass only ready-to-play tracks; the engine assumes hasAudio. */
  blobUrl: string;
  /** Duration in seconds. Falls back to live-loaded metadata if 0/missing. */
  duration: number;
}

export interface AudioPlayerEngineState {
  /** Index into the `tracks` array. -1 when no track is loaded. */
  currentTrackIndex: number;
  /** True while the active element is actively playing. */
  isPlaying: boolean;
  /** Current offset within the active track, seconds. */
  currentTime: number;
  /** Duration of the active track, seconds. */
  duration: number;
  /** Sum of all tracks' durations. Useful for an overall scrub bar. */
  totalDuration: number;
}

export interface UseAudioPlayerEngineOptions {
  tracks: AudioTrack[];
  /** Initial track + position (e.g. resume from DB). Optional. */
  initialTrackIndex?: number;
  initialPositionSeconds?: number;
  /** Called ~once per second with `(trackIndex, positionSeconds)`. Useful for resume-persist. */
  onPositionChange?: (trackIndex: number, positionSeconds: number) => void;
  /** Called when the active track changes (gapless or explicit seekToTrack). */
  onTrackChange?: (trackIndex: number) => void;
}

export interface UseAudioPlayerEngineResult extends AudioPlayerEngineState {
  play: () => Promise<void>;
  pause: () => void;
  seek: (seconds: number) => void;
  seekToTrack: (index: number, autoPlay?: boolean) => Promise<void>;
  setRate: (rate: number) => void;
  setVolume: (volume: number) => void;
}

const PRELOAD_THRESHOLD = 0.8;

function createAudio(): HTMLAudioElement {
  const el = new Audio();
  el.preload = 'metadata';
  return el;
}

export function useAudioPlayerEngine({
  tracks,
  initialTrackIndex = 0,
  initialPositionSeconds = 0,
  onPositionChange,
  onTrackChange,
}: UseAudioPlayerEngineOptions): UseAudioPlayerEngineResult {
  // Two audio elements — one active, one preloading. Created lazily on the
  // client (SSR guard).
  const audiosRef = useRef<[HTMLAudioElement, HTMLAudioElement] | null>(null);
  const ensureAudios = useCallback((): [HTMLAudioElement, HTMLAudioElement] => {
    if (!audiosRef.current) {
      audiosRef.current = [createAudio(), createAudio()];
    }
    return audiosRef.current;
  }, []);

  const activeIndexRef = useRef<0 | 1>(0);
  const lastReportedSecondRef = useRef<number>(-1);

  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Refs for callbacks so the effect setup is stable across rerenders.
  const onPositionChangeRef = useRef(onPositionChange);
  const onTrackChangeRef = useRef(onTrackChange);
  useEffect(() => {
    onPositionChangeRef.current = onPositionChange;
  }, [onPositionChange]);
  useEffect(() => {
    onTrackChangeRef.current = onTrackChange;
  }, [onTrackChange]);

  // Keep the latest tracks list reachable from event handlers without
  // re-binding listeners on every render.
  const tracksRef = useRef<AudioTrack[]>(tracks);
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  const totalDuration = useMemo(
    () => tracks.reduce((sum, t) => sum + (t.duration || 0), 0),
    [tracks],
  );

  const getActive = useCallback((): HTMLAudioElement => ensureAudios()[activeIndexRef.current], [ensureAudios]);
  const getInactive = useCallback((): HTMLAudioElement => ensureAudios()[(activeIndexRef.current ^ 1) as 0 | 1], [ensureAudios]);

  /**
   * Load a track into the *active* element. Does NOT auto-play; caller picks.
   */
  const loadActive = useCallback(
    (index: number, position = 0) => {
      const list = tracksRef.current;
      if (index < 0 || index >= list.length) return;
      const track = list[index];
      const active = getActive();
      if (active.src !== track.blobUrl) {
        active.src = track.blobUrl;
      }
      // Clamp position — duration may be 0 here if metadata isn't loaded yet;
      // browsers ignore currentTime sets beyond duration anyway.
      const clamped = Math.max(0, position);
      try {
        active.currentTime = clamped;
      } catch {
        // Some browsers throw if the element isn't ready to seek — ignore;
        // we'll re-seek when loadedmetadata fires below.
      }
      setCurrentTrackIndex(index);
      setCurrentTime(clamped);
      setDuration(track.duration || active.duration || 0);
    },
    [getActive],
  );

  /**
   * Preload the next track into the inactive element if it's not already
   * there. Idempotent.
   */
  const preloadNext = useCallback(() => {
    const list = tracksRef.current;
    const nextIndex = currentTrackIndex + 1;
    if (nextIndex >= list.length) return;
    const next = list[nextIndex];
    const inactive = getInactive();
    if (inactive.src !== next.blobUrl) {
      inactive.src = next.blobUrl;
      inactive.preload = 'auto';
      try {
        inactive.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  }, [currentTrackIndex, getInactive]);

  /**
   * Swap to the inactive element (which has the next track preloaded) and
   * start it. Called on the active element's `ended` event.
   */
  const advanceToNext = useCallback(() => {
    const list = tracksRef.current;
    const nextIndex = currentTrackIndex + 1;
    if (nextIndex >= list.length) {
      setIsPlaying(false);
      return;
    }
    const upcoming = list[nextIndex];
    const newActive = getInactive();
    // If preload didn't run for any reason, set src now.
    if (newActive.src !== upcoming.blobUrl) {
      newActive.src = upcoming.blobUrl;
    }
    try {
      newActive.currentTime = 0;
    } catch {
      /* ignore */
    }
    activeIndexRef.current = (activeIndexRef.current ^ 1) as 0 | 1;
    setCurrentTrackIndex(nextIndex);
    setCurrentTime(0);
    setDuration(upcoming.duration || newActive.duration || 0);
    onTrackChangeRef.current?.(nextIndex);
    void newActive.play().then(
      () => setIsPlaying(true),
      () => setIsPlaying(false),
    );
  }, [currentTrackIndex, getInactive]);

  // Bind listeners on the *currently active* element. Re-binds whenever
  // `currentTrackIndex` changes (because activeIndexRef may have flipped).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    ensureAudios();
    const active = getActive();

    const handleTimeUpdate = () => {
      const t = active.currentTime;
      setCurrentTime(t);
      // Report once per integer second.
      const sec = Math.floor(t);
      if (sec !== lastReportedSecondRef.current) {
        lastReportedSecondRef.current = sec;
        onPositionChangeRef.current?.(currentTrackIndex, sec);
      }
      // 80 %-preload trigger.
      const d = active.duration;
      if (d > 0 && t / d >= PRELOAD_THRESHOLD) {
        preloadNext();
      }
    };

    const handleLoadedMetadata = () => {
      setDuration(active.duration || 0);
    };

    const handleEnded = () => {
      advanceToNext();
    };

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    active.addEventListener('timeupdate', handleTimeUpdate);
    active.addEventListener('loadedmetadata', handleLoadedMetadata);
    active.addEventListener('ended', handleEnded);
    active.addEventListener('play', handlePlay);
    active.addEventListener('pause', handlePause);

    return () => {
      active.removeEventListener('timeupdate', handleTimeUpdate);
      active.removeEventListener('loadedmetadata', handleLoadedMetadata);
      active.removeEventListener('ended', handleEnded);
      active.removeEventListener('play', handlePlay);
      active.removeEventListener('pause', handlePause);
    };
  }, [currentTrackIndex, ensureAudios, getActive, preloadNext, advanceToNext]);

  // Cleanup on unmount: pause both, drop sources, drop refs.
  useEffect(() => {
    return () => {
      const pair = audiosRef.current;
      if (!pair) return;
      for (const a of pair) {
        try {
          a.pause();
          a.removeAttribute('src');
          a.load();
        } catch {
          /* ignore */
        }
      }
      audiosRef.current = null;
    };
  }, []);

  // Initial load when first track list arrives. Skips if we've already
  // loaded once (e.g. tracks prop changed mid-playback — that's handled
  // separately below).
  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    if (tracks.length === 0) return;
    const idx = Math.min(Math.max(initialTrackIndex, 0), tracks.length - 1);
    loadActive(idx, initialPositionSeconds);
    didInitialLoadRef.current = true;
  }, [tracks, initialTrackIndex, initialPositionSeconds, loadActive]);

  // Tracks-prop-change handling for an active engine. If the active track
  // is still present (by id) update its index; otherwise reset to track 0.
  // When the SAME track's blobUrl changes (token-refresh re-issued the
  // GDrive blob, old one was revoked), force-reload the active element so
  // the next seek/play doesn't choke on a stale src.
  const lastTracksRef = useRef<AudioTrack[]>(tracks);
  useEffect(() => {
    if (!didInitialLoadRef.current) return;
    const prev = lastTracksRef.current;
    lastTracksRef.current = tracks;
    if (prev === tracks) return;
    if (currentTrackIndex < 0) return;
    const activeId = prev[currentTrackIndex]?.id;
    if (!activeId) return;
    const newIndex = tracks.findIndex((t) => t.id === activeId);
    if (newIndex === -1) {
      // Active track was removed — reset.
      setCurrentTrackIndex(-1);
      didInitialLoadRef.current = false;
      return;
    }

    if (newIndex !== currentTrackIndex) {
      setCurrentTrackIndex(newIndex);
    }

    // Blob-URL re-issue guard. Persist current position + play-state across
    // the reload so the user doesn't notice the refresh. The cleanup
    // detaches any pending `loadedmetadata` listener BEFORE the next effect
    // pass attaches a new one — without this, rapid blob-URL changes
    // (cascading token-refresh) would stack restore handlers and the wrong
    // wasPlaying snapshot would win.
    const newBlobUrl = tracks[newIndex]?.blobUrl;
    const oldBlobUrl = prev[currentTrackIndex]?.blobUrl;
    if (!newBlobUrl || !oldBlobUrl || newBlobUrl === oldBlobUrl || !audiosRef.current) {
      return;
    }
    const active = audiosRef.current[activeIndexRef.current];
    const resumeAt = active.currentTime;
    const wasPlaying = !active.paused;
    active.src = newBlobUrl;
    const restorePosition = () => {
      try {
        active.currentTime = resumeAt;
      } catch {
        /* element not ready yet — loadedmetadata will be fired again on next set */
      }
      if (wasPlaying) {
        void active.play().catch(() => undefined);
      }
    };
    active.addEventListener('loadedmetadata', restorePosition, { once: true });
    return () => {
      active.removeEventListener('loadedmetadata', restorePosition);
    };
  }, [tracks, currentTrackIndex]);

  // Public API ---------------------------------------------------------------

  const play = useCallback(async () => {
    if (tracks.length === 0) return;
    const active = getActive();
    if (!active.src && currentTrackIndex >= 0) {
      active.src = tracks[currentTrackIndex].blobUrl;
    }
    try {
      await active.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [getActive, currentTrackIndex, tracks]);

  const pause = useCallback(() => {
    const active = getActive();
    active.pause();
    setIsPlaying(false);
  }, [getActive]);

  const seek = useCallback(
    (seconds: number) => {
      const active = getActive();
      const target = Math.max(0, seconds);
      try {
        active.currentTime = target;
        setCurrentTime(target);
      } catch {
        /* ignore */
      }
    },
    [getActive],
  );

  const seekToTrack = useCallback(
    async (index: number, autoPlay = true) => {
      if (index < 0 || index >= tracks.length) return;
      // Pause current.
      const active = getActive();
      try {
        active.pause();
      } catch {
        /* ignore */
      }
      loadActive(index, 0);
      onTrackChangeRef.current?.(index);
      if (autoPlay) {
        await play();
      }
    },
    [tracks, getActive, loadActive, play],
  );

  const setRate = useCallback(
    (rate: number) => {
      const pair = ensureAudios();
      pair[0].playbackRate = rate;
      pair[1].playbackRate = rate;
    },
    [ensureAudios],
  );

  const setVolume = useCallback(
    (volume: number) => {
      const clamped = Math.max(0, Math.min(1, volume));
      const pair = ensureAudios();
      pair[0].volume = clamped;
      pair[1].volume = clamped;
    },
    [ensureAudios],
  );

  return {
    currentTrackIndex,
    isPlaying,
    currentTime,
    duration,
    totalDuration,
    play,
    pause,
    seek,
    seekToTrack,
    setRate,
    setVolume,
  };
}
