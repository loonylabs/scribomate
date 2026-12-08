'use client';

/**
 * Mind Meld — Game Component
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/mind-meld/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  prompt: LocaleString;
  hints: [LocaleString, LocaleString, LocaleString];
  candidates: [LocaleString, LocaleString, LocaleString, LocaleString];
  correctIndex: 0 | 1 | 2 | 3;
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function MindMeldGame({ difficulty, prompt, hints, candidates, correctIndex, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, prompt, hints, candidates, correctIndex } });
  }, [sessionId, difficulty, prompt, hints, candidates, correctIndex]);

  const handleGuess = useCallback((idx: 0 | 1 | 2 | 3) => dispatch({ type: 'guess', index: idx }), []);
  const handleReveal = useCallback(() => dispatch({ type: 'revealNextHint' }), []);
  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />;
  }

  const pickLocale = (s: LocaleString): string => {
    const lang = i18n.language as 'de' | 'en';
    return s[lang] ?? s.de ?? s.en ?? '';
  };

  const hookText = narrativeHook ? pickLocale(narrativeHook) : null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.mindMeld.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.mindMeld.instruction')}
        </p>
      </div>

      <div className="w-full max-w-md rounded-lg border border-mint-500/30 bg-mint-500/10 p-3 text-center">
        <div className="text-sm font-medium text-text-primary">{pickLocale(prompt)}</div>
      </div>

      <div className="flex w-full max-w-md flex-col gap-2">
        {state.hints.slice(0, state.hintsRevealed).map((hint, i) => (
          <div key={i} className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
            <div className="text-xs uppercase text-amber-300">
              {t('adventure.minigames.mindMeld.hintLabel', { current: i + 1 })}
            </div>
            <div className="mt-1 text-sm text-text-primary">{pickLocale(hint)}</div>
          </div>
        ))}
      </div>

      {state.hintsRevealed < 3 && (
        <Button variant="secondary" onClick={handleReveal}>
          {t('adventure.minigames.mindMeld.waitForHint')}
        </Button>
      )}

      <div className="flex w-full max-w-md flex-col gap-2">
        {([0, 1, 2, 3] as const).map((idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleGuess(idx)}
            className="rounded-lg border border-border bg-panel p-3 text-left text-sm text-text-primary hover:border-mint-500/50"
          >
            <span className="mr-2 text-xs font-bold text-text-muted">{'ABCD'[idx]}</span>
            {pickLocale(candidates[idx])}
          </button>
        ))}
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
