'use client';

/**
 * Lockbox Dial — Game Component
 *
 * Classic combination dial — but radial. The dial is a circular ring of
 * tick marks; player presses-and-drags around it to rotate the indicator,
 * then releases. Release inside the green target zone clears the stage
 * and advances to the next target. Each stage has its own hard timer
 * (5/4/3s). On timeout the stage counts as failed and the next target
 * appears anyway.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  isInTolerance,
  reduce,
} from '@/lib/services/adventure/minigames/lockbox-dial/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  narrativeHook?: LocaleString;
  seed?: number;
  onResolve: (result: MiniGameResult) => void;
}

// SVG geometry — viewBox 200×200, center (100, 100).
const CENTER_X = 100;
const CENTER_Y = 100;
const RING_RADIUS = 84;
const TICK_INNER = 76;
const TICK_OUTER = 84;
const NUMBER_RADIUS = 64;
const POINTER_LENGTH = 70;
const ZONE_ARC_RADIUS = 88;

/** Convert a dial value [0..rangeMax) to an angle in radians (0 at top, clockwise). */
function valueToAngleRad(value: number, rangeMax: number): number {
  return (value / rangeMax) * Math.PI * 2 - Math.PI / 2;
}

/** Convert a screen position relative to the center into a dial value. */
function pointerToValue(dx: number, dy: number, rangeMax: number): number {
  // atan2(dx, -dy) puts 0 at top (12 o'clock) and increases clockwise.
  const angle = Math.atan2(dx, -dy); // -π..π
  const normalized = ((angle / (Math.PI * 2)) + 1) % 1; // 0..1
  return Math.round(normalized * rangeMax) % rangeMax;
}

/** Build an SVG arc path from `startAngleDeg` to `endAngleDeg` (clockwise). */
function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const startRad = ((startDeg - 90) * Math.PI) / 180;
  const endRad = ((endDeg - 90) * Math.PI) / 180;
  const x1 = cx + Math.cos(startRad) * r;
  const y1 = cy + Math.sin(startRad) * r;
  const x2 = cx + Math.cos(endRad) * r;
  const y2 = cy + Math.sin(endRad) * r;
  let sweep = endDeg - startDeg;
  if (sweep < 0) sweep += 360;
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`;
}

export function LockboxDialGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [dialValue, setDialValue] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
    });
    setDialValue(0);
    setIsDragging(false);
  }, [sessionId, difficulty, seed]);

  // Reset dial value when stage advances (visual cue that it's a new target).
  useEffect(() => {
    setDialValue(0);
    setIsDragging(false);
  }, [state.currentTargetIndex]);

  // Per-stage countdown. Restarts on stage advance.
  useEffect(() => {
    if (state.phase !== 'dialing' || state.timeLimitMsPerStage <= 0) {
      setRemainingMs(state.timeLimitMsPerStage);
      return;
    }
    const startTs = performance.now();
    const tick = () => {
      const elapsed = performance.now() - startTs;
      const leftMs = state.timeLimitMsPerStage - elapsed;
      setRemainingMs(Math.max(0, leftMs));
      if (leftMs <= 0) dispatch({ type: 'timeout' });
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [state.phase, state.currentTargetIndex, state.timeLimitMsPerStage, sessionId]);

  const updateDialFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      // Map screen position into viewBox coordinates centred on the dial.
      const dx = ((clientX - rect.left) / rect.width) * 200 - CENTER_X;
      const dy = ((clientY - rect.top) / rect.height) * 200 - CENTER_Y;
      setDialValue(pointerToValue(dx, dy, params.rangeMax));
    },
    [params.rangeMax],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (state.phase !== 'dialing') return;
      svgRef.current?.setPointerCapture(e.pointerId);
      setIsDragging(true);
      updateDialFromPointer(e.clientX, e.clientY);
    },
    [state.phase, updateDialFromPointer],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging) return;
      updateDialFromPointer(e.clientX, e.clientY);
    },
    [isDragging, updateDialFromPointer],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging) return;
      svgRef.current?.releasePointerCapture(e.pointerId);
      setIsDragging(false);
      if (state.phase === 'dialing') {
        dispatch({ type: 'releaseAt', value: dialValue });
      }
    },
    [isDragging, state.phase, dialValue],
  );

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const target = state.targets[state.currentTargetIndex] ?? 0;
  const stagesTotal = params.stagesTotal;
  const stagesCompleted = state.stagesCompleted;
  const inZone = isInTolerance(dialValue, target, params.tolerance, params.rangeMax);

  // Target zone arc — sweep ±tolerance around the target value.
  const targetCentreDeg = (target / params.rangeMax) * 360;
  const toleranceDeg = (params.tolerance / params.rangeMax) * 360;
  const zoneStartDeg = targetCentreDeg - toleranceDeg;
  const zoneEndDeg = targetCentreDeg + toleranceDeg;

  // Pointer indicator end-point.
  const pointerAngleRad = valueToAngleRad(dialValue, params.rangeMax);
  const pointerX = CENTER_X + Math.cos(pointerAngleRad) * POINTER_LENGTH;
  const pointerY = CENTER_Y + Math.sin(pointerAngleRad) * POINTER_LENGTH;

  const remainingSec = Math.ceil(remainingMs / 1000);

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.lockboxDial.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.lockboxDial.instruction')}
        </p>
      </div>

      <div className="flex w-full max-w-md items-center justify-between gap-4">
        <span className="text-sm font-bold text-text-primary">
          Stage {Math.min(stagesCompleted + 1, stagesTotal)} / {stagesTotal}
        </span>
        <span
          className={[
            'rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
            remainingMs <= 1000
              ? 'bg-red-600 text-white'
              : remainingMs <= 2000
                ? 'bg-amber-500 text-black'
                : 'bg-black/30 text-text-secondary',
          ].join(' ')}
        >
          ⏱ {remainingSec}s
        </span>
      </div>

      {/* Cleared/pending markers */}
      <div className="flex gap-1">
        {Array.from({ length: stagesTotal }).map((_, i) => (
          <div
            key={i}
            className={[
              'h-2 w-6 rounded-full transition-colors',
              i < stagesCompleted
                ? 'bg-green-500'
                : i === state.currentTargetIndex
                  ? 'bg-mint-500 animate-pulse'
                  : 'bg-border',
            ].join(' ')}
          />
        ))}
      </div>

      {/* Target value readout */}
      <div className="text-center">
        <div className="text-xs text-text-muted">
          {t('adventure.minigames.lockboxDial.targetLabel', { value: target })}
        </div>
        <div className="mt-2 text-5xl font-bold text-mint-300 tabular-nums">{dialValue}</div>
      </div>

      {/* Radial dial */}
      <svg
        ref={svgRef}
        viewBox="0 0 200 200"
        className="h-72 w-72 touch-none select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Outer ring */}
        <circle cx={CENTER_X} cy={CENTER_Y} r={RING_RADIUS} fill="rgba(0,0,0,0.30)" stroke="rgb(60, 70, 85)" strokeWidth="2" />

        {/* Tick marks */}
        {Array.from({ length: params.rangeMax }).map((_, i) => {
          const ang = valueToAngleRad(i, params.rangeMax);
          const inner = TICK_INNER + (i % 5 === 0 ? -4 : 0);
          const outer = TICK_OUTER;
          return (
            <line
              key={i}
              x1={CENTER_X + Math.cos(ang) * inner}
              y1={CENTER_Y + Math.sin(ang) * inner}
              x2={CENTER_X + Math.cos(ang) * outer}
              y2={CENTER_Y + Math.sin(ang) * outer}
              stroke={i % 5 === 0 ? 'rgb(180, 200, 220)' : 'rgb(120, 140, 160)'}
              strokeWidth={i % 5 === 0 ? 1.5 : 0.8}
            />
          );
        })}

        {/* Number labels at multiples of 5 */}
        {Array.from({ length: Math.floor(params.rangeMax / 5) }).map((_, i) => {
          const value = i * 5;
          const ang = valueToAngleRad(value, params.rangeMax);
          const x = CENTER_X + Math.cos(ang) * NUMBER_RADIUS;
          const y = CENTER_Y + Math.sin(ang) * NUMBER_RADIUS;
          return (
            <text
              key={value}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="8"
              fontFamily="monospace"
              fill="rgb(180, 200, 220)"
            >
              {value}
            </text>
          );
        })}

        {/* Target zone arc — only when tolerance covers more than a single tick. */}
        {params.tolerance > 0 && (
          <path
            d={describeArc(CENTER_X, CENTER_Y, ZONE_ARC_RADIUS, zoneStartDeg, zoneEndDeg)}
            fill="none"
            stroke={inZone ? 'rgb(74, 222, 128)' : 'rgb(34, 197, 94)'}
            strokeWidth="6"
            strokeLinecap="round"
            opacity={inZone ? 0.95 : 0.6}
          />
        )}

        {/* Target tick — always visible. A bold green line at the exact target
            value. With tolerance=0 this is the ONLY hit indicator. */}
        {(() => {
          const targetAng = valueToAngleRad(target, params.rangeMax);
          const inner = TICK_INNER - 6;
          const outer = TICK_OUTER + 6;
          return (
            <line
              x1={CENTER_X + Math.cos(targetAng) * inner}
              y1={CENTER_Y + Math.sin(targetAng) * inner}
              x2={CENTER_X + Math.cos(targetAng) * outer}
              y2={CENTER_Y + Math.sin(targetAng) * outer}
              stroke={inZone ? 'rgb(74, 222, 128)' : 'rgb(34, 197, 94)'}
              strokeWidth="4"
              strokeLinecap="round"
            />
          );
        })()}

        {/* Pointer indicator */}
        <line
          x1={CENTER_X}
          y1={CENTER_Y}
          x2={pointerX}
          y2={pointerY}
          stroke={inZone ? 'rgb(74, 222, 128)' : 'rgb(239, 68, 68)'}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx={pointerX} cy={pointerY} r="5" fill={inZone ? 'rgb(74, 222, 128)' : 'rgb(239, 68, 68)'} />
        <circle cx={CENTER_X} cy={CENTER_Y} r="8" fill="rgb(140, 160, 180)" />
      </svg>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
