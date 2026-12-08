'use client';

/**
 * Pendulum Strike — Game Component
 *
 * Reflex mini-game: a horizontal pendulum swings left ↔ right above a
 * green sweet-spot. Player taps the "Strike" button at the right moment.
 * Score N consecutive hits (N=2/3/4 by difficulty) → success.
 *
 * Position-at-click is computed from `event.timeStamp` (DOMHighResTimeStamp)
 * via the same sin-formula as the animation, eliminating browser event-
 * dispatch latency. Marker + zone-glow are updated via direct DOM refs
 * from inside requestAnimationFrame, bypassing React's render cycle so the
 * visual position stays perfectly synced with the position used for hit
 * detection.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/pendulum-strike/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  /** Optional narrative-hook shown above the game (Class A typically has none). */
  narrativeHook?: { de?: string; en?: string };
  onResolve: (result: MiniGameResult) => void;
}

interface HitDebugMarker {
  id: number;
  pos: number;
  hit: boolean;
}

const ZONE_BG_DEFAULT = 'rgba(34, 197, 94, 0.3)';
const ZONE_BG_ACTIVE = 'rgba(74, 222, 128, 0.7)';
const ZONE_SHADOW_ACTIVE = 'inset 0 0 20px rgba(74, 222, 128, 0.8)';

export function PendulumStrikeGame({ difficulty, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  // Pendulum position in [-1, 1]. Mutable ref — animation loop never triggers React renders.
  const positionRef = useRef(0);
  // Animation start timestamp (performance.now / event.timeStamp domain).
  const startTsRef = useRef(0);
  // Direct DOM refs — animation loop writes to these, bypasses React render.
  const markerDomRef = useRef<HTMLDivElement | null>(null);
  const zoneDomRef = useRef<HTMLDivElement | null>(null);
  const lastZoneActiveRef = useRef<boolean>(false);

  // Debug hit markers — visible green/red sticks where the player tapped.
  const hitMarkerIdRef = useRef(0);
  const [hitMarkers, setHitMarkers] = useState<HitDebugMarker[]>([]);

  // Slow tick — only drives the dev debug-overlay readout (~12 Hz, not the animation).
  const [, setOverlayTick] = useState(0);

  const params = getDifficultyParams(difficulty);

  // Start engine on mount + retry
  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty } });
  }, [sessionId, difficulty]);

  // Pendulum animation loop — directly updates DOM, no React renders.
  useEffect(() => {
    if (state.phase !== 'swinging') return;
    let cancelled = false;
    startTsRef.current = performance.now();

    function loop(now: number) {
      if (cancelled) return;
      const elapsed = now - startTsRef.current;
      const pos = Math.sin((2 * Math.PI * elapsed) / params.periodMs);
      positionRef.current = pos;

      // Marker — write left% directly. No React render involved.
      if (markerDomRef.current) {
        const positionPct = ((pos + 1) / 2) * 100;
        markerDomRef.current.style.left = `${positionPct}%`;
      }

      // Zone-highlight — only on transition (avoid pointless style writes).
      if (zoneDomRef.current) {
        const inZone = Math.abs(pos) <= params.zoneHalfWidth;
        if (inZone !== lastZoneActiveRef.current) {
          if (inZone) {
            zoneDomRef.current.style.backgroundColor = ZONE_BG_ACTIVE;
            zoneDomRef.current.style.boxShadow = ZONE_SHADOW_ACTIVE;
          } else {
            zoneDomRef.current.style.backgroundColor = ZONE_BG_DEFAULT;
            zoneDomRef.current.style.boxShadow = 'none';
          }
          lastZoneActiveRef.current = inZone;
        }
      }

      requestAnimationFrame(loop);
    }

    const rafId = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [state.phase, params.periodMs, params.zoneHalfWidth]);

  // Throttled tick for dev-only debug overlay (every 80ms is plenty).
  useEffect(() => {
    if (state.phase !== 'swinging') return;
    if (process.env.NODE_ENV !== 'development') return;
    const id = window.setInterval(() => setOverlayTick((n) => (n + 1) % 1_000_000), 80);
    return () => window.clearInterval(id);
  }, [state.phase]);

  const handleStrike = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (state.phase !== 'swinging') return;

      // Reconstruct pendulum position at the EXACT click-time.
      // event.timeStamp is a DOMHighResTimeStamp (same clock as performance.now()),
      // so it can be subtracted directly from startTsRef. This removes the
      // event-dispatch-to-handler delay from the position calculation.
      const clickTime = e.timeStamp;
      const elapsedAtClick = clickTime - startTsRef.current;
      const posAtClick = Math.sin((2 * Math.PI * elapsedAtClick) / params.periodMs);
      const isInZone = Math.abs(posAtClick) <= params.zoneHalfWidth;

      if (process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.log('[pendulum]', {
          posAtClick: posAtClick.toFixed(3),
          posAtHandler: positionRef.current.toFixed(3),
          delta: (positionRef.current - posAtClick).toFixed(3),
          zoneHalfWidth: params.zoneHalfWidth,
          isInZone,
          streakBefore: state.currentStreak,
          target: state.targetStreak,
        });
      }

      // Debug hit-marker — visible 1.5s.
      const marker: HitDebugMarker = {
        id: hitMarkerIdRef.current++,
        pos: posAtClick,
        hit: isInZone,
      };
      setHitMarkers((prev) => [...prev, marker]);
      window.setTimeout(() => {
        setHitMarkers((prev) => prev.filter((m) => m.id !== marker.id));
      }, 1500);

      dispatch({ type: 'attemptHit', isInZone });
    },
    [state.phase, state.currentStreak, state.targetStreak, params.zoneHalfWidth, params.periodMs],
  );

  const handleRetry = useCallback(() => {
    setHitMarkers([]);
    setSessionId((id) => id + 1);
  }, []);

  // ---------------------------------------------------------------------------
  // Done phase
  // ---------------------------------------------------------------------------
  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  const hookText =
    narrativeHook?.[i18n.language as 'de' | 'en'] ?? narrativeHook?.de ?? narrativeHook?.en ?? null;

  // Zone half-width in percentage of track (static, derived from difficulty)
  const zonePct = params.zoneHalfWidth * 50;
  const isInZoneNow = Math.abs(positionRef.current) <= params.zoneHalfWidth;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.pendulumStrike.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.pendulumStrike.instruction')}
        </p>
      </div>

      <div className="text-base font-bold text-text-primary" aria-live="polite">
        {t('adventure.minigames.pendulumStrike.streakLabel', {
          current: state.currentStreak,
          target: state.targetStreak,
        })}
      </div>

      {/* Pendulum track */}
      <div className="relative h-12 w-full max-w-md overflow-hidden rounded-full border border-border bg-black/40">
        {/* Sweet-spot zone (centered) — background + shadow set by RAF loop. */}
        <div
          ref={zoneDomRef}
          className="absolute top-0 h-full border-l border-r border-green-500"
          style={{
            left: `${50 - zonePct}%`,
            width: `${zonePct * 2}%`,
            backgroundColor: ZONE_BG_DEFAULT,
          }}
        />
        {/* Pendulum marker — `left` is updated by RAF directly on the DOM node. */}
        <div
          ref={markerDomRef}
          className="absolute top-1/2 h-8 w-2 -translate-x-1/2 -translate-y-1/2 rounded bg-mint-500 shadow-lg shadow-mint-500/50"
          style={{ left: '50%' }}
        />
        {/* Hit feedback markers — visible 1.5s where the player actually tapped.
            Player-facing feature, not dev-only. */}
        {hitMarkers.map((m) => {
          const pct = ((m.pos + 1) / 2) * 100;
          return (
            <div
              key={m.id}
              className={[
                'pointer-events-none absolute top-0 h-full w-1',
                m.hit ? 'bg-green-300' : 'bg-red-500',
              ].join(' ')}
              style={{ left: `${pct}%`, transform: 'translateX(-50%)' }}
            />
          );
        })}
      </div>

      {process.env.NODE_ENV === 'development' && (
        <div className="w-full max-w-md rounded-md border border-border bg-black/30 px-3 py-2 font-mono text-xs text-text-secondary">
          <div>position: {positionRef.current.toFixed(3)}</div>
          <div>
            zoneHalfWidth: ±{params.zoneHalfWidth.toFixed(2)} &nbsp;|&nbsp; periodMs: {params.periodMs}
          </div>
          <div>
            in zone NOW:{' '}
            <span className={isInZoneNow ? 'font-bold text-green-400' : 'text-red-400'}>
              {isInZoneNow ? 'YES' : 'no'}
            </span>
          </div>
        </div>
      )}

      <Button variant="cta" size="lg" onClick={handleStrike} className="w-full max-w-md">
        STRIKE
      </Button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
