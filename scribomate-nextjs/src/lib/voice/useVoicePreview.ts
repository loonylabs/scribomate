/**
 * Multi-Voice V2 — Voice preview hook.
 *
 * Singleton-state hook: only one preview plays at a time across the entire app.
 * Replaces prop-drilled preview state in TTSVoiceSelectorSimple.
 *
 * Usage:
 *   const { playingKey, loadingKey, play, stop } = useVoicePreview();
 *   <Button onClick={() => play('voice-Aoede-de')}>Play</Button>
 */

'use client';

import { useCallback, useEffect, useReducer } from 'react';
import { createClient as createBrowserClient } from '@/lib/supabase/client';
import { VOICE_PREVIEW_BUCKET } from './constants';
import { logger } from '@/lib/logging';

// -- Module-scope singleton state ------------------------------------------
// One audio element across the entire app. Prevents multiple previews
// playing simultaneously even if multiple picker instances are mounted.

let audioEl: HTMLAudioElement | null = null;
const urlCache = new Map<string, { url: string; expiresAt: number }>();
const listeners = new Set<() => void>();
let _playingKey: string | null = null;
let _loadingKey: string | null = null;

/** Signed URL TTL — Supabase default is 5 minutes; we request 5 min and cache 4. */
const SIGNED_URL_TTL_SECONDS = 300;
const SIGNED_URL_CACHE_SECONDS = 240;

function notify(): void {
  listeners.forEach((l) => l());
}

async function fetchSignedUrl(key: string): Promise<string | null> {
  const cached = urlCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.url;

  const supabase = createBrowserClient();
  const { data, error } = await supabase.storage
    .from(VOICE_PREVIEW_BUCKET)
    .createSignedUrl(`${key}.mp3`, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    logger.warn('Failed to get signed URL for voice preview', {
      context: 'useVoicePreview',
      metadata: { key, error: error?.message },
    });
    return null;
  }

  urlCache.set(key, {
    url: data.signedUrl,
    expiresAt: Date.now() + SIGNED_URL_CACHE_SECONDS * 1000,
  });
  return data.signedUrl;
}

function internalStop(): void {
  if (audioEl) {
    audioEl.pause();
    audioEl.src = '';
    audioEl = null;
  }
  _playingKey = null;
  _loadingKey = null;
}

/**
 * Self-contained preview playback hook.
 * Subscribes component to singleton state changes.
 */
export function useVoicePreview() {
  const [, forceRender] = useReducer((x: number) => x + 1, 0);

  useEffect(() => {
    listeners.add(forceRender);
    return () => {
      listeners.delete(forceRender);
    };
  }, []);

  const play = useCallback(async (key: string) => {
    // If this key is already playing, toggle off
    if (_playingKey === key) {
      internalStop();
      notify();
      return;
    }

    // Stop any other playing preview
    internalStop();
    _loadingKey = key;
    notify();

    const url = await fetchSignedUrl(key);
    if (!url) {
      _loadingKey = null;
      notify();
      return;
    }

    // Check if user cancelled while loading
    if (_loadingKey !== key) return;

    const audio = new Audio(url);
    audioEl = audio;

    // Listeners guard on BOTH the key and the specific audio element. The
    // key check catches logical cancellation (user clicked another voice),
    // the audio-element check catches physical cancellation (a newer Audio
    // instance has replaced this one in the singleton slot).
    audio.addEventListener('canplaythrough', () => {
      if (audioEl !== audio || _loadingKey !== key) return;
      _loadingKey = null;
      _playingKey = key;
      notify();
      audio.play().catch(() => {
        if (audioEl === audio) {
          _playingKey = null;
          notify();
        }
      });
    }, { once: true });

    audio.addEventListener('ended', () => {
      if (audioEl === audio) {
        _playingKey = null;
        audioEl = null;
        notify();
      }
    }, { once: true });

    audio.addEventListener('error', () => {
      if (audioEl !== audio) return;
      _loadingKey = null;
      _playingKey = null;
      audioEl = null;
      notify();
    }, { once: true });

    audio.load();
  }, []);

  const stop = useCallback(() => {
    internalStop();
    notify();
  }, []);

  return {
    playingKey: _playingKey,
    loadingKey: _loadingKey,
    play,
    stop,
  };
}
