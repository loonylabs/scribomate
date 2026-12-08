/**
 * AudioComparePlayer — sample-accurate A/B compare player.
 *
 * Loads BOTH the original and the mastered audio as blobs (via the
 * existing `useGDriveMedia` hook — zero Railway egress), decodes them
 * into a single shared `AudioContext`, and starts two paired
 * `AudioBufferSourceNode`s at the SAME `currentTime`. The A/B toggle
 * flips the gain values of two `GainNode`s in opposite directions, so
 * the user hears whichever track is active at the exact same playhead
 * position — no re-seek, no fade, no drift.
 *
 * Lifecycle:
 *  1. `useGDriveMedia` resolves both blobs (skeleton until both are ready).
 *  2. `decodeAudioData` runs once per blob → two `AudioBuffer`s + two
 *     `GainNode`s wired to `audioCtx.destination`.
 *  3. `playFromOffset(offset)` builds two fresh source nodes, connects
 *     them through the gain nodes, and starts both at the same
 *     `audioCtx.currentTime + lookahead`.
 *  4. Pause = stop sources + remember offset. Resume = `playFromOffset`
 *     with the saved offset.
 *  5. Toggle A↔B flips `gain.value` on both nodes; sources keep running.
 *  6. Cleanup on unmount: stop sources, `audioCtx.close()`.
 *
 * Web Audio API is NOT directly testable in Vitest (no AudioContext in
 * jsdom) — this component is verified manually in browsers; the render
 * paths (null props, loading, error) ARE covered by component tests.
 *
 * @since AM04 (A/B Compare Player)
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { ABToggle, type ActiveTrack } from './ABToggle';
import { PlayerControls } from './PlayerControls';

export interface AudioComparePlayerProps {
  originalRef: MediaRef | null;
  masteredRef: MediaRef | null;
  className?: string;
}

export function AudioComparePlayer({
  originalRef,
  masteredRef,
  className,
}: AudioComparePlayerProps) {
  const { t } = useTranslation();

  // ── Refs holding the live Web Audio graph ────────────────────────────────
  const audioCtxRef = useRef<AudioContext | null>(null);
  const buffersRef = useRef<{ a?: AudioBuffer; b?: AudioBuffer }>({});
  const gainsRef = useRef<{ a?: GainNode; b?: GainNode }>({});
  const sourcesRef = useRef<{ a?: AudioBufferSourceNode; b?: AudioBufferSourceNode }>({});
  // `startTime` is the audioCtx.currentTime value at which playback would
  // have started from offset=0. Subtracting it from the live currentTime
  // gives the displayed playhead position.
  const startTimeRef = useRef<number>(0);
  // Offset to resume from after pause.
  const pauseOffsetRef = useRef<number>(0);
  const activeTrackRef = useRef<ActiveTrack>('A');

  // ── React state for UI rendering ─────────────────────────────────────────
  const [active, setActive] = useState<ActiveTrack>('A');
  const [playing, setPlaying] = useState(false);
  const [decoded, setDecoded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // ── Blob fetch via existing GDrive hook (zero Railway egress) ────────────
  const origMedia = useGDriveMedia(originalRef);
  const mastMedia = useGDriveMedia(masteredRef);

  const stopSources = useCallback(() => {
    try { sourcesRef.current.a?.stop(); } catch { /* already stopped */ }
    try { sourcesRef.current.b?.stop(); } catch { /* already stopped */ }
    sourcesRef.current = {};
  }, []);

  // ── Decode both blobs to AudioBuffers once both are ready ────────────────
  useEffect(() => {
    if (origMedia.state !== 'ready' || mastMedia.state !== 'ready') return;
    if (!origMedia.blobUrl || !mastMedia.blobUrl) return;

    let cancelled = false;
    // Use the WebKit-prefixed fallback for older Safari builds.
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    audioCtxRef.current = ctx;

    (async () => {
      try {
        const [origBuf, mastBuf] = await Promise.all([
          fetch(origMedia.blobUrl!).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab)),
          fetch(mastMedia.blobUrl!).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab)),
        ]);
        if (cancelled) return;

        buffersRef.current = { a: origBuf, b: mastBuf };
        setDuration(Math.max(origBuf.duration, mastBuf.duration));

        const gA = ctx.createGain();
        const gB = ctx.createGain();
        gA.gain.value = 1;
        gB.gain.value = 0;
        gA.connect(ctx.destination);
        gB.connect(ctx.destination);
        gainsRef.current = { a: gA, b: gB };

        setDecoded(true);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Decode failed');
      }
    })();

    return () => {
      cancelled = true;
      stopSources();
      ctx.close().catch(() => { /* already closed */ });
      buffersRef.current = {};
      gainsRef.current = {};
      audioCtxRef.current = null;
      setDecoded(false);
    };
  }, [origMedia.state, mastMedia.state, origMedia.blobUrl, mastMedia.blobUrl, stopSources]);

  // ── Toggle A/B (instant gain switch, no re-seek) ─────────────────────────
  const handleToggle = useCallback((track: ActiveTrack) => {
    activeTrackRef.current = track;
    setActive(track);
    const gA = gainsRef.current.a;
    const gB = gainsRef.current.b;
    if (gA && gB) {
      gA.gain.value = track === 'A' ? 1 : 0;
      gB.gain.value = track === 'B' ? 1 : 0;
    }
  }, []);

  const playFromOffset = useCallback((offset: number) => {
    const ctx = audioCtxRef.current;
    const bufA = buffersRef.current.a;
    const bufB = buffersRef.current.b;
    const gainA = gainsRef.current.a;
    const gainB = gainsRef.current.b;
    if (!ctx || !bufA || !bufB || !gainA || !gainB) return;

    stopSources();

    // Web Audio resumes a suspended context on first user-gesture-driven
    // play (Safari/iOS autoplay policy). Awaiting `resume()` is async but
    // we don't need to gate on it — `start()` queues correctly even if
    // resume hasn't completed yet.
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { /* non-fatal */ });
    }

    const sA = ctx.createBufferSource();
    const sB = ctx.createBufferSource();
    sA.buffer = bufA;
    sB.buffer = bufB;
    sA.connect(gainA);
    sB.connect(gainB);

    const lookahead = 0.02;
    const t0 = ctx.currentTime + lookahead;
    sA.start(t0, offset);
    sB.start(t0, offset);

    startTimeRef.current = t0 - offset;
    pauseOffsetRef.current = offset;

    sA.onended = () => {
      // The `stop()` call inside stopSources also fires onended — only flip
      // playing→false if we hit the natural end (currentTime >= duration).
      const ctxNow = audioCtxRef.current;
      if (!ctxNow) return;
      const elapsed = ctxNow.currentTime - startTimeRef.current;
      if (elapsed >= duration - 0.05) {
        setPlaying(false);
        pauseOffsetRef.current = 0;
        setCurrentTime(0);
      }
    };

    sourcesRef.current = { a: sA, b: sB };
    setPlaying(true);
  }, [stopSources, duration]);

  const togglePlayPause = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    if (playing) {
      const elapsed = ctx.currentTime - startTimeRef.current;
      pauseOffsetRef.current = Math.min(Math.max(0, elapsed), duration);
      stopSources();
      setPlaying(false);
    } else {
      playFromOffset(pauseOffsetRef.current);
    }
  }, [playing, duration, stopSources, playFromOffset]);

  const seek = useCallback((offset: number) => {
    const clamped = Math.min(Math.max(0, offset), duration);
    pauseOffsetRef.current = clamped;
    if (playing) {
      playFromOffset(clamped);
    } else {
      setCurrentTime(clamped);
    }
  }, [playing, duration, playFromOffset]);

  // ── currentTime tick via rAF while playing ───────────────────────────────
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const ctx = audioCtxRef.current;
      if (ctx) {
        const t = ctx.currentTime - startTimeRef.current;
        setCurrentTime(Math.min(Math.max(0, t), duration));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration]);

  // ── Render ───────────────────────────────────────────────────────────────
  if (!originalRef || !masteredRef) return null;

  const hasMediaError =
    origMedia.state === 'error' || mastMedia.state === 'error' || error;

  if (hasMediaError) {
    return (
      <div
        className={`flex items-center gap-2 p-3 rounded-md bg-panel border border-red-500/40 ${className ?? ''}`}
      >
        <AlertTriangle className="h-4 w-4 text-red-500 flex-shrink-0" />
        <span className="text-sm text-text-muted">
          {t('audioCompare.error', 'Vergleich konnte nicht geladen werden')}
        </span>
      </div>
    );
  }

  if (origMedia.state === 'needsAuth' || mastMedia.state === 'needsAuth') {
    return (
      <div
        className={`flex items-center gap-2 p-3 rounded-md bg-panel border border-border ${className ?? ''}`}
      >
        <span className="text-sm text-text-muted">
          {t('audioCompare.needsAuth', 'Google Drive verbinden, um den Vergleich zu laden')}
        </span>
      </div>
    );
  }

  if (!decoded) {
    return (
      <div
        role="status"
        aria-label={t('audioCompare.loading', 'Vergleich wird vorbereitet…')}
        className={`bg-surface animate-pulse rounded-md h-16 w-full ${className ?? ''}`}
      />
    );
  }

  return (
    <div
      className={`flex flex-col gap-2 p-3 rounded-md bg-panel border border-border ${className ?? ''}`}
    >
      <ABToggle active={active} onChange={handleToggle} />
      <PlayerControls
        playing={playing}
        currentTime={currentTime}
        duration={duration}
        onTogglePlay={togglePlayPause}
        onSeek={seek}
      />
    </div>
  );
}
