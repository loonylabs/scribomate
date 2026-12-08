/**
 * useAdventureSfx
 *
 * Pre-loads all adventure SFX files from the Supabase `sound-effects` bucket
 * on mount and exposes a synchronous `play(key)` method. Uses Web Audio API
 * for zero-latency playback after the initial burst.
 *
 * Volume + mute are driven by the `prefs` argument so a shared
 * `useAudioPreferences()` store can control both SFX and Music from one
 * place (header popover + settings page). The hook reads `prefs.sfxMuted`
 * and `prefs.sfxVolume` and applies them via a master `GainNode` between
 * each one-shot `AudioBufferSourceNode` and the destination.
 *
 * Graceful degradation:
 *   - Missing files in the bucket → single info log, then no-op (admin will
 *     upload manually; absence during rollout is non-fatal).
 *   - Browsers without `AudioContext` → no-op everywhere.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { ALL_SFX_KEYS, sfxPath } from '@/lib/services/adventure/sfxRegistry';
import type { SfxKey } from '@/shared/types/adventure.types';
import type { AudioPreferences } from './useAudioPreferences';

export interface UseAdventureSfxReturn {
  /** True once preload has completed (success or partial-failure both count). */
  isReady: boolean;
  /** Play a sound. No-op if muted or not loaded. */
  play: (key: SfxKey) => void;
}

export function useAdventureSfx(prefs: AudioPreferences): UseAdventureSfxReturn {
  const [isReady, setIsReady] = useState(false);
  const buffersRef = useRef<Partial<Record<SfxKey, AudioBuffer>>>({});
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);

  // Keep the latest prefs reachable from `play` without re-decoding on changes.
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;
    const ctx = Ctor ? new Ctor() : null;
    audioCtxRef.current = ctx;

    if (ctx) {
      const gain = ctx.createGain();
      gain.gain.value = prefsRef.current.sfxMuted ? 0 : prefsRef.current.sfxVolume;
      gain.connect(ctx.destination);
      gainNodeRef.current = gain;
    }

    async function preload() {
      if (!ctx) {
        setIsReady(true);
        return;
      }

      const results = await Promise.allSettled(
        ALL_SFX_KEYS.map(async (key) => {
          const { data, error } = await supabase.storage
            .from('sound-effects')
            .download(sfxPath(key));

          if (error || !data) {
            // Most likely file not uploaded yet — info log once, not an error.
            logger.info(`[useAdventureSfx] sfx missing: ${key}`, {
              context: 'useAdventureSfx',
            });
            return null;
          }

          const arrayBuffer = await data.arrayBuffer();
          const buffer = await ctx.decodeAudioData(arrayBuffer);
          return { key, buffer };
        }),
      );

      if (cancelled) return;

      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          buffersRef.current[r.value.key] = r.value.buffer;
        }
      }
      setIsReady(true);
    }

    void preload();

    return () => {
      cancelled = true;
      audioCtxRef.current?.close().catch(() => undefined);
      audioCtxRef.current = null;
      gainNodeRef.current = null;
    };
  }, []);

  // Update the master gain when mute / volume change. Cheap — no buffer touch.
  useEffect(() => {
    const gain = gainNodeRef.current;
    if (!gain) return;
    const target = prefs.sfxMuted ? 0 : prefs.sfxVolume;
    // Small ramp avoids audible click on slider drag.
    const ctx = audioCtxRef.current;
    if (ctx) {
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.linearRampToValueAtTime(target, ctx.currentTime + 0.04);
    } else {
      gain.gain.value = target;
    }
  }, [prefs.sfxMuted, prefs.sfxVolume]);

  const play = useCallback((key: SfxKey) => {
    const ctx = audioCtxRef.current;
    const buffer = buffersRef.current[key];
    const gain = gainNodeRef.current;
    if (!ctx || !buffer || !gain) return;
    if (prefsRef.current.sfxMuted) return;
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.start(0);
    } catch (err) {
      logger.warn('[useAdventureSfx] play failed', {
        context: 'useAdventureSfx',
        metadata: { key, err: (err as Error).message },
      });
    }
  }, []);

  return { isReady, play };
}
