'use client';

/**
 * Valve Pressure — Game Component
 *
 * 3 op buttons (e.g. +20 / -10 / +5). Player taps them to reach the target.
 * Overshoot too far = overheat = fail.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/valve-pressure/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function ValvePressureGame({ difficulty, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty } });
  }, [sessionId, difficulty]);

  const handlePress = useCallback((opIndex: 0 | 1 | 2) => {
    dispatch({ type: 'press', opIndex });
  }, []);

  const handleSubmit = useCallback(() => dispatch({ type: 'submit' }), []);
  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const clicksLeft = params.maxClicks - state.clicksUsed;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.valvePressure.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.valvePressure.instruction')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 text-center">
        <div>
          <div className="text-xs text-text-muted">{t('adventure.minigames.valvePressure.targetLabel', { value: params.target })}</div>
        </div>
        <div>
          <div className="text-xs text-text-muted">{t('adventure.minigames.valvePressure.clicksLeft', { count: clicksLeft })}</div>
        </div>
      </div>

      {/* Pressure gauge */}
      <div className="w-full max-w-md">
        <div className="mb-1 flex justify-between text-xs text-text-muted">
          <span>0</span>
          <span className="font-bold text-mint-300">{params.target} ←</span>
          <span>{params.target + params.overheatThreshold}</span>
        </div>
        <div className="relative h-6 w-full overflow-hidden rounded-full bg-black/40 border border-border">
          <div
            className={[
              'h-full transition-all duration-200',
              state.pressure > params.target + params.overheatThreshold
                ? 'bg-red-500'
                : Math.abs(state.pressure - params.target) <= 1
                  ? 'bg-green-500'
                  : 'bg-mint-500',
            ].join(' ')}
            style={{
              width: `${Math.min(100, Math.max(0, (state.pressure / (params.target + params.overheatThreshold + 10)) * 100))}%`,
            }}
          />
        </div>
        <div className="mt-2 text-center text-3xl font-bold text-text-primary tabular-nums">
          {state.pressure}
        </div>
      </div>

      <div className="flex gap-2">
        {([0, 1, 2] as const).map((idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handlePress(idx)}
            disabled={state.phase !== 'playing'}
            className="rounded-lg border-2 border-mint-500 bg-mint-500/20 px-5 py-3 text-lg font-bold text-mint-300 transition-all hover:bg-mint-500/40 disabled:opacity-50"
          >
            {params.ops[idx]! > 0 ? '+' : ''}{params.ops[idx]}
          </button>
        ))}
      </div>

      <Button variant="cta" onClick={handleSubmit} disabled={state.phase !== 'playing'}>
        {t('adventure.minigames.common.accept')}
      </Button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
