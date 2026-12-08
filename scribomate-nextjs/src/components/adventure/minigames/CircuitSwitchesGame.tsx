'use client';

/**
 * Circuit Switches — Game Component
 *
 * Row of toggles + Submit. Hint comes via narrativeHook in the panel above.
 * Engine-generated target pattern revealed only via correct/wrong feedback.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/circuit-switches/engine';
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

export function CircuitSwitchesGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
    });
  }, [sessionId, difficulty, seed]);

  const handleToggle = useCallback((index: number) => {
    dispatch({ type: 'toggle', index });
  }, []);

  const handleSubmit = useCallback(() => dispatch({ type: 'submit' }), []);
  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const triesLeft = params.attempts - state.attemptsUsed;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.circuitSwitches.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.circuitSwitches.instruction')}
        </p>
      </div>

      <div className="text-xs text-text-secondary">
        Versuche: {triesLeft}/{params.attempts}
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        {state.switches.map((on, i) => (
          <button
            key={i}
            type="button"
            onClick={() => handleToggle(i)}
            className={[
              'flex h-20 w-14 flex-col items-center justify-center rounded-lg border-2 transition-all',
              on
                ? 'border-mint-500 bg-mint-500/30 text-mint-200'
                : 'border-border bg-panel text-text-muted',
            ].join(' ')}
          >
            <div className={['h-3 w-3 rounded-full', on ? 'bg-mint-300' : 'bg-text-muted'].join(' ')} />
            <span className="mt-2 text-xs">{i + 1}</span>
          </button>
        ))}
      </div>

      <Button variant="cta" onClick={handleSubmit} disabled={state.phase !== 'playing'}>
        {t('adventure.minigames.circuitSwitches.submit')}
      </Button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
