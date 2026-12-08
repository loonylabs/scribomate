/**
 * useAdventureMusic
 *
 * Streaming background-music hook for the adventure runtime.
 *
 * Architecture (intentionally NOT mirroring useAdventureSfx):
 *   - SFX preload all 16 buffers via Web-Audio decode (small, low latency)
 *   - Music streams via HTMLAudioElement (3-5 MB per file — decode would blow
 *     memory and stall the main thread on slow phones)
 *
 * Two `<audio>` elements are created ONCE on mount and reused for the entire
 * adventure session:
 *   - bgm:      genre-track that loops for the whole game
 *   - minigame: skill-typed track that plays while a mini-game overlay is open
 *
 * Why "create once, reuse forever":
 *   iOS Safari + some Android browsers only allow `audio.play()` after the
 *   most-recent user gesture. Creating new `<audio>` elements per duck-cycle
 *   reactivates the gesture-lock and breaks mini-game music. Switching the
 *   `src` on an already-unlocked element keeps the unlock.
 *
 * Volume is set per-frame via `requestAnimationFrame` so fade / duck /
 * unduck transitions are smooth. The effective volume is always
 *   muted ? 0 : prefs.musicVolume * envelope (envelope 0..1, controlled
 *   by fade / duck state)
 * — so a user who slides the volume slider during a fade gets the right
 * applied volume on the next frame.
 *
 * Tab-visibility: pauses on `visibilitychange → hidden`, resumes on visible.
 *
 * Graceful degradation: if a track URL fails to load (404, network, missing
 * file), the audio element triggers `error`, the hook logs ONCE per key
 * (info-level, not error-level — files are uploaded manually by an admin
 * and may legitimately be missing during rollout) and stays silent.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import {
  MUSIC_BUCKET,
  genreMusicPath,
  minigameMusicPath,
  type MusicAgeBucket,
  type MusicSkillType,
} from '@/lib/services/adventure/musicRegistry';
import type { AdventureGenre } from '@/shared/types/adventure.types';
import type { AudioPreferences } from './useAudioPreferences';

const LOG_CTX = 'useAdventureMusic';

const DEFAULT_FADE_IN_MS = 1500;
const DEFAULT_FADE_OUT_MS = 2000;
const DUCK_TRANSITION_MS = 300;
const DUCK_VOLUME = 0.25;

export interface UseAdventureMusicArgs {
  /** Adventure-genre — selects the genre track. Null pauses the hook (still loading). */
  genre: AdventureGenre | null;
  /** Audio age-bucket (derived from BookType). */
  ageBucket: MusicAgeBucket;
  /** Mute + volume — read on every render so UI changes apply immediately. */
  prefs: AudioPreferences;
}

export interface UseAdventureMusicReturn {
  /** True once the audio elements have at least been created. */
  isReady: boolean;
  /** True if a play() promise was rejected and we're waiting for user gesture. */
  pendingUserGesture: boolean;
  /** Fade BGM from current volume to full envelope (1.0). */
  fadeIn: (ms?: number) => void;
  /** Fade BGM to silence + stop. */
  fadeOut: (ms?: number) => void;
  /** Duck BGM to {@link DUCK_VOLUME} and start the matching minigame track. */
  duckAndPlayMinigame: (skill: MusicSkillType) => void;
  /** Stop minigame track + unduck BGM. */
  endMinigame: () => void;
  /** Bare-bones manual play retry — useful after a user-gesture fallback. */
  resume: () => void;
}

interface ChannelState {
  envelope: number; // 0..1 logical level, BEFORE prefs are applied
  target: number;
  startTime: number;
  durationMs: number;
  startValue: number;
}

function applyEnvelope(state: ChannelState, now: number): number {
  if (state.durationMs <= 0) {
    state.envelope = state.target;
    return state.envelope;
  }
  const t = Math.min(1, (now - state.startTime) / state.durationMs);
  // Ease-in-out cubic for a natural fade curve.
  const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  state.envelope = state.startValue + (state.target - state.startValue) * eased;
  return state.envelope;
}

function startTween(
  state: ChannelState,
  target: number,
  durationMs: number,
): void {
  state.startValue = state.envelope;
  state.target = target;
  state.startTime = performance.now();
  state.durationMs = durationMs;
}

export function useAdventureMusic({
  genre,
  ageBucket,
  prefs,
}: UseAdventureMusicArgs): UseAdventureMusicReturn {
  const bgmRef = useRef<HTMLAudioElement | null>(null);
  const minigameRef = useRef<HTMLAudioElement | null>(null);
  const bgmStateRef = useRef<ChannelState>({
    envelope: 0,
    target: 0,
    startTime: 0,
    durationMs: 0,
    startValue: 0,
  });
  const minigameStateRef = useRef<ChannelState>({
    envelope: 0,
    target: 0,
    startTime: 0,
    durationMs: 0,
    startValue: 0,
  });
  const animationFrameRef = useRef<number | null>(null);
  const prefsRef = useRef(prefs);
  const missingTracksRef = useRef(new Set<string>());
  const currentGenreKeyRef = useRef<string | null>(null);
  const currentMinigameKeyRef = useRef<string | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [pendingUserGesture, setPendingUserGesture] = useState(false);

  // Keep latest prefs accessible inside the rAF loop without restarting it.
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  // Create elements once, run rAF volume loop, listen for visibility changes.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const bgm = new Audio();
    bgm.loop = true;
    bgm.preload = 'auto';
    bgm.volume = 0;
    bgmRef.current = bgm;

    const minigame = new Audio();
    minigame.loop = true;
    minigame.preload = 'auto';
    minigame.volume = 0;
    minigameRef.current = minigame;

    const tick = () => {
      const now = performance.now();
      const bgmEnv = applyEnvelope(bgmStateRef.current, now);
      const mgEnv = applyEnvelope(minigameStateRef.current, now);
      const p = prefsRef.current;
      bgm.volume = p.musicMuted ? 0 : Math.max(0, Math.min(1, bgmEnv * p.musicVolume));
      minigame.volume = p.musicMuted ? 0 : Math.max(0, Math.min(1, mgEnv * p.musicVolume));
      animationFrameRef.current = window.requestAnimationFrame(tick);
    };
    animationFrameRef.current = window.requestAnimationFrame(tick);

    const onVisibility = () => {
      if (document.hidden) {
        bgm.pause();
        minigame.pause();
      } else {
        // Only resume what was logically playing — minigame envelope > 0 means
        // a mini-game is active; otherwise resume BGM.
        if (minigameStateRef.current.envelope > 0 || minigameStateRef.current.target > 0) {
          void minigame.play().catch(() => undefined);
        }
        if (bgmStateRef.current.envelope > 0 || bgmStateRef.current.target > 0) {
          void bgm.play().catch(() => undefined);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    setIsReady(true);

    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      bgm.pause();
      minigame.pause();
      bgm.src = '';
      minigame.src = '';
      bgmRef.current = null;
      minigameRef.current = null;
    };
  }, []);

  // Resolve the BGM track when (genre, ageBucket) becomes available or changes.
  // Picking a new track triggers `src` switch + play(). Volume stays at 0 until
  // `fadeIn` is called from the consumer.
  useEffect(() => {
    if (!isReady || !genre) return;
    const path = genreMusicPath(genre, ageBucket);
    if (currentGenreKeyRef.current === path) return;
    const audio = bgmRef.current;
    if (!audio) return;

    const supabase = createClient();
    const { data } = supabase.storage.from(MUSIC_BUCKET).getPublicUrl(path);
    if (!data?.publicUrl) {
      logger.info(`[${LOG_CTX}] no public url for ${path}`, { context: LOG_CTX });
      return;
    }

    currentGenreKeyRef.current = path;

    const onError = () => {
      if (missingTracksRef.current.has(path)) return;
      missingTracksRef.current.add(path);
      logger.info(`[${LOG_CTX}] bgm track missing: ${path}`, { context: LOG_CTX });
    };
    audio.addEventListener('error', onError, { once: true });

    audio.src = data.publicUrl;
    audio.load();
    // play() starts silent (volume 0); fadeIn ramps the envelope.
    audio.play().catch(() => {
      // Autoplay blocked — surface for UI fallback. Consumer can call resume()
      // after the user's first click.
      setPendingUserGesture(true);
    });

    return () => {
      audio.removeEventListener('error', onError);
    };
  }, [isReady, genre, ageBucket]);

  const fadeIn = useCallback((ms = DEFAULT_FADE_IN_MS) => {
    startTween(bgmStateRef.current, 1, ms);
    const audio = bgmRef.current;
    if (audio && audio.paused) {
      audio.play().catch(() => setPendingUserGesture(true));
    }
  }, []);

  const fadeOut = useCallback((ms = DEFAULT_FADE_OUT_MS) => {
    startTween(bgmStateRef.current, 0, ms);
    // Pause is handled lazily — the next visibility-resume or duck call will
    // re-play if needed. Letting it run to silence avoids a click sound on
    // some browsers when paused mid-buffer.
  }, []);

  const duckAndPlayMinigame = useCallback(
    (skill: MusicSkillType) => {
      const minigame = minigameRef.current;
      if (!minigame) return;
      const path = minigameMusicPath(skill, ageBucket);

      // Always duck BGM, even if the minigame file is missing — keeps SFX
      // audible and the visual cue consistent.
      startTween(bgmStateRef.current, DUCK_VOLUME, DUCK_TRANSITION_MS);

      if (currentMinigameKeyRef.current !== path) {
        const supabase = createClient();
        const { data } = supabase.storage.from(MUSIC_BUCKET).getPublicUrl(path);
        if (data?.publicUrl) {
          currentMinigameKeyRef.current = path;
          const onError = () => {
            if (missingTracksRef.current.has(path)) return;
            missingTracksRef.current.add(path);
            logger.info(`[${LOG_CTX}] minigame track missing: ${path}`, {
              context: LOG_CTX,
            });
          };
          minigame.addEventListener('error', onError, { once: true });
          minigame.src = data.publicUrl;
          minigame.load();
        }
      }
      startTween(minigameStateRef.current, 1, DUCK_TRANSITION_MS);
      minigame.play().catch(() => setPendingUserGesture(true));
    },
    [ageBucket],
  );

  const endMinigame = useCallback(() => {
    startTween(minigameStateRef.current, 0, DUCK_TRANSITION_MS);
    startTween(bgmStateRef.current, 1, DUCK_TRANSITION_MS);
    // Pause the minigame element a tick after fade-out completes so the
    // envelope animation can finish without abrupt cut. Use a timeout that
    // matches the transition.
    const minigame = minigameRef.current;
    if (!minigame) return;
    window.setTimeout(() => {
      if (minigameStateRef.current.target === 0 && minigameStateRef.current.envelope <= 0.01) {
        minigame.pause();
      }
    }, DUCK_TRANSITION_MS + 50);
  }, []);

  const resume = useCallback(() => {
    setPendingUserGesture(false);
    const bgm = bgmRef.current;
    if (bgm && bgm.paused && (bgmStateRef.current.target > 0 || bgmStateRef.current.envelope > 0)) {
      bgm.play().catch(() => setPendingUserGesture(true));
    }
    const minigame = minigameRef.current;
    if (
      minigame &&
      minigame.paused &&
      (minigameStateRef.current.target > 0 || minigameStateRef.current.envelope > 0)
    ) {
      minigame.play().catch(() => setPendingUserGesture(true));
    }
  }, []);

  return {
    isReady,
    pendingUserGesture,
    fadeIn,
    fadeOut,
    duckAndPlayMinigame,
    endMinigame,
    resume,
  };
}
