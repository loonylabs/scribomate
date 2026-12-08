'use client';

/**
 * Frequency Scan — Game Component
 *
 * Slide the marker across the track to find hidden sweet-spots. Lock each
 * spot (hold in zone for `lockDurationMs`), then advance to the next one.
 * 4/6/8 spots in sequence per difficulty.
 *
 * Visualization: Geiger-counter-style half-dial. Needle deflection grows
 * with proximity to the (hidden) target plus a small ambient jitter that
 * gives the instrument a "live" feel. Needle is updated directly on the
 * DOM via RAF (no React re-render in the hot loop).
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/frequency-scan/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  seed?: number;
  narrativeHook?: { de?: string; en?: string };
  onResolve: (result: MiniGameResult) => void;
}

const TICK_MS = 100;

// Dial geometry — half-circle from -90° (left) to +90° (right).
const DIAL_MIN_ANGLE = -90;
const DIAL_MAX_ANGLE = 90;
const DIAL_RANGE = DIAL_MAX_ANGLE - DIAL_MIN_ANGLE;

export function FrequencyScanGame({ difficulty, seed, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [timeLeftMs, setTimeLeftMs] = useState<number>(0);

  const params = getDifficultyParams(difficulty);

  // Refs so the RAF needle-loop can read the latest signal without re-mounting.
  const signalRef = useRef(0);
  const inZoneRef = useRef(false);
  const needleRef = useRef<SVGLineElement | null>(null);
  const arcGlowRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
    });
    setTimeLeftMs(params.timeLimitMs);
  }, [sessionId, difficulty, seed, params.timeLimitMs]);

  // Tick loop — feeds the engine + decrements the timer
  useEffect(() => {
    if (state.phase !== 'scanning') return;
    const interval = window.setInterval(() => {
      dispatch({ type: 'tick', deltaMs: TICK_MS });
      setTimeLeftMs((tLeft) => {
        const next = Math.max(0, tLeft - TICK_MS);
        if (next === 0) dispatch({ type: 'timeout' });
        return next;
      });
    }, TICK_MS);
    return () => window.clearInterval(interval);
  }, [state.phase]);

  // Geiger-needle RAF loop — runs once, reads signalRef each frame.
  // Direct-DOM update via ref → no React re-render storm.
  //
  // Two animation behaviours:
  //  1. Smooth lerp between signal levels → needle GLIDES from one target's
  //     position to the next instead of snapping, after a lock-complete.
  //  2. When the player is parked inside a zone (lock in progress), the
  //     needle pulses between amber and red — read as "locking, hold!"
  useEffect(() => {
    let raf = 0;
    let jitter = 0;
    let displayedSignal = 0;
    const loop = () => {
      // Lerp the displayed signal toward the real signal. Factor 0.18 ≈
      // 90% convergence in ~12 frames (~200ms) → smooth but responsive.
      const targetSig = signalRef.current;
      displayedSignal += (targetSig - displayedSignal) * 0.18;

      const baseAngle = DIAL_MIN_ANGLE + displayedSignal * DIAL_RANGE;
      // Damped random walk → smooth wobble around the base angle.
      jitter = jitter * 0.88 + (Math.random() - 0.5) * 2.4;
      const angle = baseAngle + jitter;
      if (needleRef.current) {
        needleRef.current.setAttribute('transform', `rotate(${angle}, 100, 105)`);
        // Pulse colour while in zone (= during lock-hold), static red otherwise.
        if (inZoneRef.current) {
          const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.012);
          const r = Math.round(245 + (239 - 245) * pulse);
          const g = Math.round(158 + (68 - 158) * pulse);
          const b = Math.round(11 + (68 - 11) * pulse);
          needleRef.current.setAttribute('stroke', `rgb(${r}, ${g}, ${b})`);
        } else {
          needleRef.current.setAttribute('stroke', 'rgb(239, 68, 68)');
        }
      }
      if (arcGlowRef.current) {
        // Arc opacity scales with signal — gets more "hot" as you close in.
        arcGlowRef.current.setAttribute('opacity', String(0.15 + displayedSignal * 0.7));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = Number(e.target.value) / 1000;
    dispatch({ type: 'setPosition', position: value });
  }, []);

  const handleRetry = useCallback(() => {
    setSessionId((id) => id + 1);
  }, []);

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

  // Signal strength: 1 at zone center, falls off linearly across 2*zoneHalfWidth window
  const distance = Math.abs(state.targetPosition - state.currentPosition);
  const signal =
    distance <= state.zoneHalfWidth
      ? 1 - distance / state.zoneHalfWidth // 1.0 at center, 0.0 at zone edge
      : Math.max(0, 1 - distance / (state.zoneHalfWidth * 4)); // soft falloff outside

  // Keep refs synced — RAF reads these each frame.
  signalRef.current = signal;
  inZoneRef.current = distance <= state.zoneHalfWidth;

  const lockPct = (state.lockProgressMs / state.lockDurationMs) * 100;
  const inZone = distance <= state.zoneHalfWidth;
  const targetsTotal = state.targets.length;
  const spotsLocked = state.currentTargetIndex;

  const signalLabel =
    !inZone && signal < 0.3
      ? t('adventure.minigames.frequencyScan.signalWeak')
      : !inZone
        ? t('adventure.minigames.frequencyScan.signalMedium')
        : t('adventure.minigames.frequencyScan.signalStrong');

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.frequencyScan.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.frequencyScan.instruction')}
        </p>
      </div>

      <div className="flex w-full max-w-md items-center justify-between gap-4">
        <span className="text-sm font-bold text-text-primary">
          Spot {Math.min(spotsLocked + 1, targetsTotal)} / {targetsTotal}
        </span>
        <span
          className={[
            'rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
            timeLeftMs <= 5000
              ? 'bg-red-600 text-white'
              : timeLeftMs <= 10000
                ? 'bg-amber-500 text-black'
                : 'bg-black/30 text-text-secondary',
          ].join(' ')}
        >
          ⏱ {Math.floor(timeLeftMs / 60000)}:{Math.floor((timeLeftMs % 60000) / 1000).toString().padStart(2, '0')}
        </span>
      </div>

      {/* Geiger-counter dial */}
      <div className="relative w-full max-w-md">
        <svg
          viewBox="0 0 200 130"
          className="w-full"
          aria-hidden="true"
        >
          {/* Dial body */}
          <defs>
            <radialGradient id="fs-dial-bg" cx="50%" cy="100%" r="80%">
              <stop offset="0%" stopColor="rgb(20, 30, 40)" />
              <stop offset="100%" stopColor="rgb(8, 12, 18)" />
            </radialGradient>
          </defs>
          <rect x="2" y="2" width="196" height="126" rx="12" fill="url(#fs-dial-bg)" stroke="rgb(60, 70, 85)" />

          {/* Heat-arc glow — opacity managed by RAF based on signal */}
          <path
            ref={arcGlowRef}
            d="M 30 105 A 70 70 0 0 1 170 105"
            fill="none"
            stroke="rgb(74, 222, 128)"
            strokeWidth="14"
            strokeLinecap="round"
            opacity="0.15"
          />

          {/* Scale ticks */}
          {Array.from({ length: 11 }).map((_, i) => {
            const a = (DIAL_MIN_ANGLE + (i / 10) * DIAL_RANGE) * (Math.PI / 180);
            const inner = 60;
            const outer = i % 5 === 0 ? 72 : 68;
            const x1 = 100 + Math.sin(a) * inner;
            const y1 = 105 - Math.cos(a) * inner;
            const x2 = 100 + Math.sin(a) * outer;
            const y2 = 105 - Math.cos(a) * outer;
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={i >= 8 ? 'rgb(239, 68, 68)' : i >= 5 ? 'rgb(245, 158, 11)' : 'rgb(180, 200, 220)'}
                strokeWidth={i % 5 === 0 ? 2 : 1}
              />
            );
          })}

          {/* Needle pivot */}
          <circle cx="100" cy="105" r="6" fill="rgb(180, 200, 220)" />

          {/* Needle — RAF-driven transform attribute */}
          <line
            ref={needleRef}
            x1="100"
            y1="105"
            x2="100"
            y2="40"
            stroke="rgb(239, 68, 68)"
            strokeWidth="3"
            strokeLinecap="round"
            transform="rotate(-90, 100, 105)"
          />

          {/* Label */}
          <text
            x="100"
            y="122"
            textAnchor="middle"
            fill="rgb(120, 140, 160)"
            fontSize="10"
            fontFamily="monospace"
          >
            SIGNAL
          </text>
        </svg>
      </div>

      <div className="text-sm font-medium" aria-live="polite">
        <span className={inZone ? 'text-green-400' : 'text-text-secondary'}>{signalLabel}</span>
      </div>

      {/* Slider — full track, target position invisible */}
      <input
        type="range"
        min={0}
        max={1000}
        value={state.currentPosition * 1000}
        onChange={handleSliderChange}
        disabled={state.phase !== 'scanning'}
        className="w-full max-w-md accent-mint-500"
      />

      {/* Lock progress for the active spot */}
      <div className="w-full max-w-md">
        <div className="mb-1 flex items-center justify-between text-xs text-text-muted">
          <span>
            {inZone
              ? t('adventure.minigames.frequencyScan.lockingIn', {
                  seconds: Math.max(0, (state.lockDurationMs - state.lockProgressMs) / 1000).toFixed(1),
                })
              : '—'}
          </span>
          <span>{Math.round(lockPct)}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-black/30">
          <div
            className={[
              'h-full transition-[width] duration-100',
              inZone ? 'bg-mint-500' : 'bg-mint-500/30',
            ].join(' ')}
            style={{ width: `${lockPct}%` }}
          />
        </div>
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
