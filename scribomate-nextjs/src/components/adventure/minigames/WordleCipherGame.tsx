'use client';

/**
 * Wordle Cipher — Game Component
 *
 * Type 5-letter word + submit. Engine returns per-letter feedback.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/wordle-cipher/engine';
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

export function WordleCipherGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [input, setInput] = useState('');
  const params = getDifficultyParams(difficulty);
  const locale: 'de' | 'en' = (i18n.language as 'de' | 'en') === 'de' ? 'de' : 'en';

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, locale, seed: seed !== undefined ? seed + sessionId : undefined },
    });
    setInput('');
  }, [sessionId, difficulty, locale, seed]);

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    const word = input.trim().toLowerCase();
    if (word.length !== 5) return;
    dispatch({ type: 'guess', word });
    setInput('');
  }, [input]);

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const hookText = narrativeHook ? narrativeHook[locale] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const triesLeft = params.triesPerWord - state.guesses.length;

  const FEEDBACK_COLOR: Record<string, string> = {
    green: 'bg-green-500 text-white border-green-500',
    yellow: 'bg-amber-500 text-white border-amber-500',
    gray: 'bg-gray-600 text-gray-200 border-gray-600',
  };

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.wordleCipher.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.wordleCipher.instruction')}
        </p>
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.wordleCipher.triesLeft', { count: triesLeft })}
      </div>

      <div className="flex flex-col gap-1">
        {Array.from({ length: params.triesPerWord }).map((_, row) => {
          const guess = state.guesses[row];
          return (
            <div key={row} className="flex gap-1">
              {Array.from({ length: 5 }).map((__, col) => {
                const letter = guess?.word[col] ?? '';
                const fb = guess?.feedback[col];
                return (
                  <div
                    key={col}
                    className={[
                      'flex h-10 w-10 items-center justify-center rounded border-2 text-base font-bold uppercase',
                      fb ? FEEDBACK_COLOR[fb] : 'border-border bg-panel text-text-primary',
                    ].join(' ')}
                  >
                    {letter}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {state.phase === 'guessing' && (
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, 5))}
            maxLength={5}
            className="w-32 rounded border border-border bg-panel px-2 py-2 text-center font-mono uppercase text-text-primary"
            placeholder="?????"
            autoFocus
          />
          <Button variant="cta" type="submit" disabled={input.length !== 5}>
            {t('adventure.minigames.wordleCipher.submit')}
          </Button>
        </form>
      )}

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
