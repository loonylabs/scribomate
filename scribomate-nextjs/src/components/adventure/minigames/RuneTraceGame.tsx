'use client';

/**
 * Rune Trace — Game Component
 *
 * Touch/mouse drag across waypoints. Uses pointer events to track finger
 * position; dispatches `enterWaypoint` when finger enters a waypoint's
 * hit radius (in normalized coords).
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/rune-trace/engine';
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

export function RuneTraceGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
    });
  }, [sessionId, difficulty, seed]);

  // Countdown — runs only while tracing (gives the player time to orient on idle).
  // performance.now() based to avoid setInterval drift.
  const [remainingMs, setRemainingMs] = useState(0);
  useEffect(() => {
    if (state.phase !== 'tracing' || state.timeLimitMs <= 0) {
      setRemainingMs(state.timeLimitMs);
      return;
    }
    const startTs = performance.now();
    const tick = () => {
      const elapsed = performance.now() - startTs;
      const leftMs = state.timeLimitMs - elapsed;
      setRemainingMs(Math.max(0, leftMs));
      if (leftMs <= 0) dispatch({ type: 'timeout' });
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [state.phase, state.timeLimitMs, sessionId]);

  const checkWaypoint = useCallback((clientX: number, clientY: number) => {
    const board = boardRef.current;
    if (!board) return;
    const rect = board.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width;
    const y = (clientY - rect.top) / rect.height;
    // Only test the NEXT expected waypoint. Drive-throughs across unrelated
    // waypoints (the finger naturally crosses them on the way to its target
    // since they're randomly placed) are ignored by the engine anyway, but
    // testing here saves dispatches and matches the engine contract.
    const wp = state.waypoints[state.nextIndex];
    if (!wp) return;
    const dx = wp.x - x;
    const dy = wp.y - y;
    if (Math.hypot(dx, dy) <= params.hitRadius) {
      dispatch({ type: 'enterWaypoint', index: state.nextIndex });
    }
  }, [state.waypoints, state.nextIndex, params.hitRadius]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (state.phase === 'idle') dispatch({ type: 'beginTrace' });
    boardRef.current?.setPointerCapture(e.pointerId);
    checkWaypoint(e.clientX, e.clientY);
  }, [state.phase, checkWaypoint]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (state.phase !== 'tracing') return;
    checkWaypoint(e.clientX, e.clientY);
  }, [state.phase, checkWaypoint]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    boardRef.current?.releasePointerCapture(e.pointerId);
    if (state.phase === 'tracing') dispatch({ type: 'lift' });
  }, [state.phase]);

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.runeTrace.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.runeTrace.instruction')}
        </p>
      </div>

      <div className="flex w-full max-w-md items-center justify-between gap-4">
        <span className="text-sm font-bold text-text-primary">
          {t('adventure.minigames.runeTrace.waypointLabel', {
            current: state.nextIndex,
            total: state.waypoints.length,
          })}
        </span>
        <span
          className={[
            'rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
            remainingMs <= 5000
              ? 'bg-red-600 text-white'
              : remainingMs <= 10000
                ? 'bg-amber-500 text-black'
                : 'bg-black/30 text-text-secondary',
          ].join(' ')}
        >
          ⏱ {Math.floor(remainingMs / 60000)}:{Math.floor((remainingMs % 60000) / 1000).toString().padStart(2, '0')}
        </span>
      </div>

      <div
        ref={boardRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-80 w-80 select-none rounded-2xl border-2 border-border bg-panel/40 touch-none"
      >
        {state.waypoints.map((wp, idx) => {
          const hit = idx < state.nextIndex;
          // Highlight the next-expected waypoint only on easy — medium/hard
          // force the player to remember the order by reading the numbers.
          const isNext =
            idx === state.nextIndex && state.phase === 'tracing' && difficulty === 'easy';
          return (
            <div
              key={idx}
              className={[
                'absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-all',
                hit
                  ? 'h-6 w-6 border-green-500 bg-green-500/50'
                  : isNext
                    ? 'h-8 w-8 border-mint-500 bg-mint-500/30 animate-pulse'
                    : 'h-6 w-6 border-border bg-panel',
              ].join(' ')}
              style={{ left: `${wp.x * 100}%`, top: `${wp.y * 100}%` }}
            >
              <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-text-primary">
                {idx + 1}
              </span>
            </div>
          );
        })}
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
