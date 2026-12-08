'use client';

/**
 * useSleepTimer — countdown timer that fires `onExpire` (typically engine
 * `pause()`) after N minutes. State is in-memory: navigating away or
 * unmounting cancels the timer.
 *
 * UI typically offers 15 / 30 / 60-minute presets (Spotify-style).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseSleepTimerOptions {
  /** Called when the timer reaches zero (typically the engine's pause). */
  onExpire: () => void;
}

export interface UseSleepTimerResult {
  /** Remaining ms until expiry, or null when no timer is running. */
  remainingMs: number | null;
  /** True iff a timer is running. */
  isActive: boolean;
  /** Start (or replace) a timer for N minutes. */
  start: (minutes: number) => void;
  /** Cancel the running timer (if any). */
  cancel: () => void;
}

const TICK_MS = 1_000;

export function useSleepTimer({ onExpire }: UseSleepTimerOptions): UseSleepTimerResult {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const expiresAtRef = useRef<number | null>(null);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const clear = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    expiresAtRef.current = null;
  }, []);

  const cancel = useCallback(() => {
    clear();
    setRemainingMs(null);
  }, [clear]);

  const tick = useCallback(() => {
    const expiresAt = expiresAtRef.current;
    if (!expiresAt) return;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      clear();
      setRemainingMs(null);
      onExpireRef.current();
      return;
    }
    setRemainingMs(remaining);
  }, [clear]);

  const start = useCallback(
    (minutes: number) => {
      clear();
      if (minutes <= 0) {
        setRemainingMs(null);
        return;
      }
      const totalMs = minutes * 60 * 1000;
      expiresAtRef.current = Date.now() + totalMs;
      setRemainingMs(totalMs);
      intervalRef.current = setInterval(tick, TICK_MS);
    },
    [clear, tick],
  );

  // Cleanup on unmount.
  useEffect(() => {
    return clear;
  }, [clear]);

  return {
    remainingMs,
    isActive: remainingMs !== null,
    start,
    cancel,
  };
}
