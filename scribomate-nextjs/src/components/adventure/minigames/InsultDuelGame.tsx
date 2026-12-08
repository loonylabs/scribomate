'use client';

/**
 * Insult Duel — Game Component
 *
 * Class C wit-based game. Opponent throws an insult; player picks the
 * correct comeback among 4 options under per-exchange time pressure.
 *
 * UI: opponent's insult prominent, 4 lettered option-buttons stacked
 * vertically. Progress dots show round X / total. Per-exchange timer.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/insult-duel/engine';
import type {
  InsultDuelExchange,
} from '@/lib/services/adventure/minigames/insult-duel/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  exchanges: InsultDuelExchange[];
  narrativeHook?: LocaleString;
  seed?: number;
  onResolve: (result: MiniGameResult) => void;
}

export function InsultDuelGame({ difficulty, exchanges, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [timeLeftMs, setTimeLeftMs] = useState<number>(0);

  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, exchanges, seed: seed !== undefined ? seed + sessionId : undefined },
    });
    setTimeLeftMs(params.timePerExchangeMs);
  }, [sessionId, difficulty, exchanges, seed, params.timePerExchangeMs]);

  // Per-exchange timer — resets on each currentIndex bump
  useEffect(() => {
    if (state.phase !== 'exchange') return;
    setTimeLeftMs(params.timePerExchangeMs);
    const startedAt = performance.now();
    const interval = setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const remaining = Math.max(0, params.timePerExchangeMs - elapsed);
      setTimeLeftMs(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        dispatch({ type: 'timeoutExchange' });
      }
    }, 100);
    return () => clearInterval(interval);
  }, [state.phase, state.currentIndex, params.timePerExchangeMs]);

  const handleSelect = useCallback((index: 0 | 1 | 2 | 3) => {
    dispatch({ type: 'selectOption', index });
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

  const pickLocale = (s: LocaleString): string => {
    const lang = i18n.language as 'de' | 'en';
    return s[lang] ?? s.de ?? s.en ?? '';
  };

  const hookText = narrativeHook ? pickLocale(narrativeHook) : null;
  const currentExchange = state.exchanges[state.currentIndex];
  const currentOptions = state.shuffledOptions[state.currentIndex];

  if (!currentExchange || !currentOptions) {
    return null;
  }

  const timePct = (timeLeftMs / params.timePerExchangeMs) * 100;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.insultDuel.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.insultDuel.exchangeLabel', {
          current: state.currentIndex + 1,
          total: state.exchanges.length,
        })}
      </div>

      {/* Round progress dots */}
      <div className="flex gap-1">
        {state.exchanges.map((_, i) => {
          const status =
            i < state.selections.length
              ? state.selections[i] === state.correctIndices[i]
                ? 'success'
                : 'fail'
              : i === state.currentIndex
                ? 'current'
                : 'pending';
          return (
            <div
              key={i}
              className={[
                'h-2 w-6 rounded-full transition-colors',
                status === 'success'
                  ? 'bg-green-500'
                  : status === 'fail'
                    ? 'bg-red-500'
                    : status === 'current'
                      ? 'bg-mint-500 animate-pulse'
                      : 'bg-border',
              ].join(' ')}
            />
          );
        })}
      </div>

      {/* Timer */}
      <div className="w-full max-w-md">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/30">
          <div
            className={[
              'h-full transition-all duration-100',
              timeLeftMs < 2000 ? 'bg-red-500' : timeLeftMs < 4000 ? 'bg-amber-500' : 'bg-green-500',
            ].join(' ')}
            style={{ width: `${timePct}%` }}
          />
        </div>
      </div>

      {/* Opponent insult */}
      <div className="w-full max-w-md rounded-lg border border-red-500/30 bg-red-500/10 p-4">
        <div className="text-xs font-bold uppercase text-red-400">
          {t('adventure.minigames.insultDuel.opponentSays')}
        </div>
        <div className="mt-1 text-base text-text-primary">{pickLocale(currentExchange.insult)}</div>
      </div>

      {/* Option buttons */}
      <div className="flex w-full max-w-md flex-col gap-2">
        {([0, 1, 2, 3] as const).map((idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleSelect(idx)}
            disabled={state.phase !== 'exchange'}
            className="rounded-lg border border-border bg-panel p-3 text-left text-sm text-text-primary transition-all hover:border-mint-500/50 hover:bg-highlight-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="mr-2 text-xs font-bold text-text-muted">{'ABCD'[idx]}</span>
            {pickLocale(currentOptions[idx])}
          </button>
        ))}
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
