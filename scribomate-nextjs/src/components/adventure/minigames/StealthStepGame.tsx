'use client';

/**
 * Stealth Step — Game Component
 *
 * Tap to step. Gap between taps must stay in a target band.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/stealth-step/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function StealthStepGame({ difficulty, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty } });
  }, [sessionId, difficulty]);

  const handleTap = useCallback(() => {
    if (state.phase !== 'walking') return;
    dispatch({ type: 'tap', at: performance.now() });
  }, [state.phase]);

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const lastResult = state.stepsTaken > 0 ? state.results[state.stepsTaken - 1] : 'pending';

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.stealthStep.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.stealthStep.instruction')}
        </p>
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.stealthStep.stepLabel', {
          current: state.stepsTaken,
          total: params.stepCount,
        })}
      </div>

      <div className="flex gap-1">
        {state.results.map((r, i) => (
          <div
            key={i}
            className={[
              'h-2 w-6 rounded-full',
              r === 'good' ? 'bg-green-500' : r === 'too-fast' || r === 'too-slow' ? 'bg-red-500' : 'bg-border',
            ].join(' ')}
          />
        ))}
      </div>

      {lastResult !== 'pending' && (
        <div className="text-xs uppercase tracking-wide text-text-muted">
          {lastResult === 'good'
            ? t('adventure.minigames.stealthStep.perfect')
            : lastResult === 'too-fast'
              ? t('adventure.minigames.stealthStep.tooFast')
              : t('adventure.minigames.stealthStep.tooSlow')}
        </div>
      )}

      <button
        type="button"
        onClick={handleTap}
        disabled={state.phase !== 'walking'}
        className="flex h-40 w-40 items-center justify-center rounded-full border-4 border-mint-500 bg-mint-500/20 text-2xl font-bold text-mint-300 transition-all hover:bg-mint-500/40 active:scale-95 disabled:opacity-50"
      >
        {t('adventure.minigames.stealthStep.tap')}
      </button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
