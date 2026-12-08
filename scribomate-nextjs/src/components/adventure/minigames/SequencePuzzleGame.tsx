'use client';

/**
 * Sequence Puzzle — Game Component
 *
 * Simple ordered list with up/down arrows per item (instead of full
 * drag-and-drop, for mobile reliability).
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/sequence-puzzle/engine';
import type { SequenceStep } from '@/lib/services/adventure/minigames/sequence-puzzle/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  prompt: LocaleString;
  steps: SequenceStep[];
  narrativeHook?: LocaleString;
  seed?: number;
  onResolve: (result: MiniGameResult) => void;
}

export function SequencePuzzleGame({ difficulty, prompt, steps, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, prompt, steps, seed: seed !== undefined ? seed + sessionId : undefined },
    });
  }, [sessionId, difficulty, prompt, steps, seed]);

  const moveUp = useCallback((idx: number) => {
    if (idx <= 0) return;
    dispatch({ type: 'reorder', from: idx, to: idx - 1 });
  }, []);
  const moveDown = useCallback((idx: number) => {
    if (idx >= state.arrangement.length - 1) return;
    dispatch({ type: 'reorder', from: idx, to: idx + 1 });
  }, [state.arrangement.length]);

  const handleSubmit = useCallback(() => dispatch({ type: 'submit' }), []);
  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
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
          {t('adventure.minigames.sequencePuzzle.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.sequencePuzzle.instruction')}
        </p>
      </div>

      <div className="w-full max-w-md rounded-lg border border-mint-500/30 bg-mint-500/10 p-3">
        <div className="text-xs uppercase tracking-wide text-mint-300">
          {t('adventure.minigames.sequencePuzzle.promptLabel')}
        </div>
        <div className="mt-1 text-sm font-medium text-text-primary">{pickLocale(prompt)}</div>
      </div>

      <div className="flex w-full max-w-md flex-col gap-2">
        {state.arrangement.map((step, idx) => (
          <div key={step.id} className="flex items-center gap-2 rounded-lg border border-border bg-panel p-3">
            <span className="text-xs font-bold text-text-muted">{idx + 1}.</span>
            <span className="flex-1 text-sm text-text-primary">{pickLocale(step.text)}</span>
            <button
              type="button"
              onClick={() => moveUp(idx)}
              disabled={idx === 0}
              className="rounded p-1 text-text-muted hover:bg-highlight-hover disabled:opacity-30"
              aria-label="move up"
            >↑</button>
            <button
              type="button"
              onClick={() => moveDown(idx)}
              disabled={idx === state.arrangement.length - 1}
              className="rounded p-1 text-text-muted hover:bg-highlight-hover disabled:opacity-30"
              aria-label="move down"
            >↓</button>
          </div>
        ))}
      </div>

      <Button variant="cta" onClick={handleSubmit} disabled={state.phase !== 'arranging'}>
        {t('adventure.minigames.sequencePuzzle.submit')}
      </Button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
