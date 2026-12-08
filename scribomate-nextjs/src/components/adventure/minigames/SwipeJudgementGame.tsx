'use client';

/**
 * Swipe Judgement — Game Component
 *
 * Cards: current statement on top. Two buttons (← / →) below — swipe
 * gestures optional, buttons always work.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/swipe-judgement/engine';
import type { SwipeStatement } from '@/lib/services/adventure/minigames/swipe-judgement/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  rulePrompt: LocaleString;
  statements: SwipeStatement[];
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function SwipeJudgementGame({ difficulty, rulePrompt, statements, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, rulePrompt, statements } });
  }, [sessionId, difficulty, rulePrompt, statements]);

  const handleSwipe = useCallback((direction: 'left' | 'right') => {
    dispatch({ type: 'swipe', direction });
  }, []);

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
  const current = state.statements[state.currentIndex];

  if (!current) return null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.swipeJudgement.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
      </div>

      <div className="w-full max-w-md rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
        <div className="text-xs uppercase tracking-wide text-amber-400">
          {t('adventure.minigames.swipeJudgement.ruleLabel')}
        </div>
        <div className="mt-1 text-sm font-medium text-text-primary">{pickLocale(rulePrompt)}</div>
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.swipeJudgement.statementLabel', {
          current: state.currentIndex + 1,
          total: state.statements.length,
        })}
      </div>

      <div className="flex gap-1">
        {state.decisions.map((d, i) => (
          <div
            key={i}
            className={[
              'h-2 w-6 rounded-full',
              !d ? (i === state.currentIndex ? 'bg-mint-500 animate-pulse' : 'bg-border')
                : d.correct ? 'bg-green-500' : 'bg-red-500',
            ].join(' ')}
          />
        ))}
      </div>

      <div className="flex h-44 w-full max-w-md items-center justify-center rounded-2xl border-2 border-border bg-panel p-6 text-center text-lg text-text-primary shadow-lg">
        {pickLocale(current.text)}
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => handleSwipe('left')}
          className="rounded-lg border-2 border-red-500 bg-red-500/20 px-6 py-3 text-base font-bold text-red-300 hover:bg-red-500/40"
        >
          {t('adventure.minigames.swipeJudgement.swipeLeft')}
        </button>
        <button
          type="button"
          onClick={() => handleSwipe('right')}
          className="rounded-lg border-2 border-green-500 bg-green-500/20 px-6 py-3 text-base font-bold text-green-300 hover:bg-green-500/40"
        >
          {t('adventure.minigames.swipeJudgement.swipeRight')}
        </button>
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
