'use client';

/**
 * Crank Pump — Game Component
 *
 * Energy bar decays; tap to add energy. Hold inside the green band for
 * the required duration. Overshoot above red line = overheat = fail.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/crank-pump/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function CrankPumpGame({ difficulty, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty }, nowMs: performance.now() });
  }, [sessionId, difficulty]);

  // Animation tick
  useEffect(() => {
    if (state.phase !== 'pumping') return;
    let raf = 0;
    const loop = () => {
      dispatch({ type: 'tick', nowMs: performance.now() });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state.phase]);

  const handleTap = useCallback(() => {
    if (state.phase !== 'pumping') return;
    dispatch({ type: 'tap', nowMs: performance.now() });
  }, [state.phase]);

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const energyPct = state.energy * 100;
  // Read current stage band from state (multi-stage: band shifts after each
  // completed hold).
  const stage = state.stages[state.currentStageIndex];
  const bandMin = stage?.bandMin ?? 0;
  const bandMax = stage?.bandMax ?? 0;
  const bandTop = (1 - bandMin) * 100;
  const bandBottom = (1 - bandMax) * 100;
  const overheatLine = (1 - params.overheatLevel) * 100;
  const holdSec = Math.max(0, Math.ceil((params.holdMsPerStage - state.inBandMs) / 1000));

  const inBand = !!stage && state.energy >= bandMin && state.energy <= bandMax;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.crankPump.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.crankPump.instruction')}
        </p>
      </div>

      <div className="flex w-full max-w-md items-center justify-between gap-4">
        <span className="text-sm font-bold text-text-primary">
          Stage {Math.min(state.currentStageIndex + 1, params.stagesTotal)} / {params.stagesTotal}
        </span>
        <span className="text-xs text-text-secondary">
          {t('adventure.minigames.crankPump.holdLabel', { seconds: holdSec })}
        </span>
      </div>

      {/* Vertical energy bar */}
      <div className="relative h-64 w-16 overflow-hidden rounded border border-border bg-black/40">
        {/* Band overlay — position transitions smoothly when the stage shifts. */}
        <div
          className="absolute left-0 right-0 bg-green-500/20 border-y border-green-500/60 transition-all duration-300"
          style={{ top: `${bandBottom}%`, height: `${(bandMax - bandMin) * 100}%` }}
        />
        {/* Overheat line */}
        <div
          className="absolute left-0 right-0 border-t-2 border-red-500"
          style={{ top: `${overheatLine}%` }}
        />
        {/* Energy fill */}
        <div
          className={[
            'absolute bottom-0 left-0 right-0 transition-all duration-100',
            inBand ? 'bg-mint-500' : state.energy > bandMax ? 'bg-red-500' : 'bg-amber-500',
          ].join(' ')}
          style={{ height: `${energyPct}%` }}
        />
      </div>

      <button
        type="button"
        onClick={handleTap}
        disabled={state.phase !== 'pumping'}
        className="rounded-full border-4 border-mint-500 bg-mint-500/20 px-12 py-4 text-lg font-bold text-mint-300 active:scale-95 disabled:opacity-50"
      >
        {t('adventure.minigames.common.intro')}
      </button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
