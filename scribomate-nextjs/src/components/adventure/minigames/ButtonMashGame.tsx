'use client';

/**
 * Button Mash — Game Component
 *
 * Hold-and-Release mechanic. Player presses-and-holds; power-meter fills
 * to 100% over fillDurationMs, then bounces (or stays at 100 — we
 * implement a one-shot fill). Player releases at the right moment to
 * land inside the sweet-spot zone in the meter.
 *
 * Multiple rounds per difficulty (1/2/3). Each round resets the meter.
 *
 * UI: vertical power meter with a centered green sweet-spot. Big
 * "HOLD" button; release reads current meter value and checks zone.
 */

import { useCallback, useEffect, useRef, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/button-mash/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  narrativeHook?: { de?: string; en?: string };
  onResolve: (result: MiniGameResult) => void;
}

export function ButtonMashGame({ difficulty, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  // Power meter level (0..1), driven by requestAnimationFrame while held
  const [meterLevel, setMeterLevel] = useState(0);
  const meterRef = useRef(0);
  const holdStartRef = useRef<number | null>(null);

  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty } });
    setMeterLevel(0);
    meterRef.current = 0;
    holdStartRef.current = null;
  }, [sessionId, difficulty]);

  // Reset meter at start of each round
  useEffect(() => {
    if (state.phase === 'round') {
      setMeterLevel(0);
      meterRef.current = 0;
      holdStartRef.current = null;
    }
  }, [state.phase, state.currentRound]);

  // Fill loop while held
  const tickRef = useRef<number | null>(null);
  useEffect(() => {
    if (tickRef.current !== null) return; // ignore re-init
    function loop() {
      if (holdStartRef.current !== null) {
        const elapsed = performance.now() - holdStartRef.current;
        // Bounce: 0 → 1 → 0 → 1 …
        const cycle = (elapsed / params.fillDurationMs) % 2;
        const level = cycle <= 1 ? cycle : 2 - cycle;
        meterRef.current = level;
        setMeterLevel(level);
      }
      tickRef.current = requestAnimationFrame(loop);
    }
    tickRef.current = requestAnimationFrame(loop);
    return () => {
      if (tickRef.current !== null) {
        cancelAnimationFrame(tickRef.current);
        tickRef.current = null;
      }
    };
  }, [params.fillDurationMs]);

  const handleHoldStart = useCallback(() => {
    if (state.phase !== 'round') return;
    holdStartRef.current = performance.now();
  }, [state.phase]);

  const handleHoldEnd = useCallback(() => {
    if (state.phase !== 'round') return;
    if (holdStartRef.current === null) return;
    const finalLevel = meterRef.current;
    holdStartRef.current = null;
    // Sweet-spot zone centered on 0.5
    const inZone = Math.abs(finalLevel - 0.5) <= params.zoneHalfWidth;
    dispatch({ type: 'releaseAttempt', isInZone: inZone });
  }, [state.phase, params.zoneHalfWidth]);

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

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.buttonMash.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.buttonMash.instruction')}
        </p>
      </div>

      <div className="text-sm font-medium text-text-secondary" aria-live="polite">
        {t('adventure.minigames.buttonMash.roundLabel', {
          current: state.currentRound + 1,
          total: state.totalRounds,
        })}
      </div>

      {/* Vertical power meter */}
      <div className="relative h-60 w-12 overflow-hidden rounded-full border border-border bg-black/40">
        {/* Sweet-spot zone (horizontal band, centered) */}
        <div
          className="absolute left-0 right-0 bg-green-500/40 border-y border-green-500"
          style={{
            bottom: `${(0.5 - params.zoneHalfWidth) * 100}%`,
            height: `${params.zoneHalfWidth * 2 * 100}%`,
          }}
        />
        {/* Fill */}
        <div
          className="absolute bottom-0 left-0 right-0 bg-mint-500 transition-all duration-50 ease-linear"
          style={{ height: `${meterLevel * 100}%` }}
        />
        {/* Center line */}
        <div className="absolute left-0 right-0 top-1/2 h-px bg-white/50" />
      </div>

      {/* Hold button */}
      <button
        type="button"
        onMouseDown={handleHoldStart}
        onMouseUp={handleHoldEnd}
        onMouseLeave={handleHoldEnd}
        onTouchStart={(e) => {
          e.preventDefault();
          handleHoldStart();
        }}
        onTouchEnd={(e) => {
          e.preventDefault();
          handleHoldEnd();
        }}
        disabled={state.phase !== 'round'}
        className="w-full max-w-xs select-none rounded-full bg-mint-500 px-6 py-6 text-2xl font-bold text-text-primary shadow-lg active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {holdStartRef.current !== null ? 'HOLDING …' : 'HOLD'}
      </button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
