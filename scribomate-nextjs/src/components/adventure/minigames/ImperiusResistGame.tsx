'use client';

/**
 * Imperius Resist — Game Component
 *
 * Anti-Simon. Signals appear one by one for a window; player must tap
 * normal signals and resist (NOT tap) trap signals.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/imperius-resist/engine';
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

const SHOW_DELAY_MS = 350;

export function ImperiusResistGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const params = getDifficultyParams(difficulty);

  // Start engine
  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
    });
  }, [sessionId, difficulty, seed]);

  // Schedule showNext after each "showing" period
  useEffect(() => {
    if (state.phase !== 'showing') return;
    const t = setTimeout(() => dispatch({ type: 'showNext' }), SHOW_DELAY_MS);
    return () => clearTimeout(t);
  }, [state.phase, state.currentIndex]);

  // Window timer in 'awaiting'
  useEffect(() => {
    if (state.phase !== 'awaiting') return;
    const t = setTimeout(() => dispatch({ type: 'timeout' }), params.windowMs);
    return () => clearTimeout(t);
  }, [state.phase, state.currentIndex, params.windowMs]);

  const handleTap = useCallback(() => {
    if (state.phase !== 'awaiting') return;
    dispatch({ type: 'tap' });
  }, [state.phase]);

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

  const currentSignal = state.currentIndex >= 0 ? state.signals[state.currentIndex] : null;
  const isAwaiting = state.phase === 'awaiting';
  const isTrap = currentSignal === 'trap';

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.imperiusResist.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.imperiusResist.instruction')}
        </p>
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.imperiusResist.signalLabel', {
          current: Math.max(1, state.currentIndex + 1),
          total: state.signals.length,
        })}
      </div>

      {/* Progress dots */}
      <div className="flex gap-1">
        {state.signals.map((_, i) => {
          const status = state.results[i];
          return (
            <div
              key={i}
              className={[
                'h-2 w-6 rounded-full transition-colors',
                status === 'correct'
                  ? 'bg-green-500'
                  : status === 'wrong'
                    ? 'bg-red-500'
                    : i === state.currentIndex && isAwaiting
                      ? 'bg-mint-500 animate-pulse'
                      : 'bg-border',
              ].join(' ')}
            />
          );
        })}
      </div>

      {/* Signal indicator */}
      <button
        type="button"
        onClick={handleTap}
        disabled={!isAwaiting}
        aria-label={isTrap ? t('adventure.minigames.imperiusResist.doNotTap') : t('adventure.minigames.imperiusResist.tapNow')}
        className={[
          'flex h-44 w-44 items-center justify-center rounded-full text-2xl font-bold transition-all',
          'border-4',
          isAwaiting
            ? isTrap
              ? 'border-red-500 bg-red-500/20 text-red-300 animate-pulse'
              : 'border-mint-500 bg-mint-500/20 text-mint-300 animate-pulse'
            : 'border-border bg-panel text-text-muted',
        ].join(' ')}
      >
        {isAwaiting
          ? isTrap
            ? t('adventure.minigames.imperiusResist.doNotTap')
            : t('adventure.minigames.imperiusResist.tapNow')
          : '…'}
      </button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
