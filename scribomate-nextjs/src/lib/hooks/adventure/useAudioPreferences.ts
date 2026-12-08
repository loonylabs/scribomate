/**
 * useAudioPreferences
 *
 * Persistent audio settings shared by SFX + Music hooks and UI controls.
 *
 *   - 4 values: music mute + volume, sfx mute + volume
 *   - localStorage-only (no API sync — explicit decision; device-local UX)
 *   - SSR-safe: defaults render on first paint, real values hydrate in useEffect
 *   - Cross-tab sync via `storage` event so both header popover and settings
 *     page see the same state
 *
 * Storage key carries a `version` so future schema changes can migrate.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'adventure.audio.v1';

export interface AudioPreferences {
  version: 1;
  musicMuted: boolean;
  /** 0..1 — multiplier applied to track volume */
  musicVolume: number;
  sfxMuted: boolean;
  /** 0..1 — multiplier applied to SFX GainNode */
  sfxVolume: number;
}

export const DEFAULT_AUDIO_PREFS: AudioPreferences = {
  version: 1,
  musicMuted: false,
  musicVolume: 0.4,
  sfxMuted: false,
  sfxVolume: 0.7,
};

function clampVolume(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function parsePrefs(raw: string | null): AudioPreferences {
  if (!raw) return DEFAULT_AUDIO_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<AudioPreferences>;
    if (parsed?.version !== 1) return DEFAULT_AUDIO_PREFS;
    return {
      version: 1,
      musicMuted: Boolean(parsed.musicMuted),
      musicVolume: clampVolume(parsed.musicVolume ?? DEFAULT_AUDIO_PREFS.musicVolume),
      sfxMuted: Boolean(parsed.sfxMuted),
      sfxVolume: clampVolume(parsed.sfxVolume ?? DEFAULT_AUDIO_PREFS.sfxVolume),
    };
  } catch {
    return DEFAULT_AUDIO_PREFS;
  }
}

export interface UseAudioPreferencesReturn {
  prefs: AudioPreferences;
  /** True once the hook has read localStorage (post-mount). */
  hydrated: boolean;
  setMusicMuted: (v: boolean) => void;
  setMusicVolume: (v: number) => void;
  setSfxMuted: (v: boolean) => void;
  setSfxVolume: (v: number) => void;
}

export function useAudioPreferences(): UseAudioPreferencesReturn {
  // Render defaults on SSR / first client paint to avoid hydration mismatch.
  const [prefs, setPrefs] = useState<AudioPreferences>(DEFAULT_AUDIO_PREFS);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from localStorage on mount + subscribe to cross-tab updates.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setPrefs(parsePrefs(window.localStorage.getItem(STORAGE_KEY)));
    setHydrated(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      setPrefs(parsePrefs(e.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const persist = useCallback((next: AudioPreferences) => {
    setPrefs(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Quota / privacy mode — swallow; in-memory state still updates.
      }
    }
  }, []);

  const setMusicMuted = useCallback(
    (v: boolean) => persist({ ...prefs, musicMuted: v }),
    [prefs, persist],
  );
  const setMusicVolume = useCallback(
    (v: number) => persist({ ...prefs, musicVolume: clampVolume(v) }),
    [prefs, persist],
  );
  const setSfxMuted = useCallback(
    (v: boolean) => persist({ ...prefs, sfxMuted: v }),
    [prefs, persist],
  );
  const setSfxVolume = useCallback(
    (v: number) => persist({ ...prefs, sfxVolume: clampVolume(v) }),
    [prefs, persist],
  );

  return {
    prefs,
    hydrated,
    setMusicMuted,
    setMusicVolume,
    setSfxMuted,
    setSfxVolume,
  };
}
