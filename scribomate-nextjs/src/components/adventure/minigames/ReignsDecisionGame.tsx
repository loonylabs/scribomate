'use client';

/**
 * Reigns Decision — Game Component
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/reigns-decision/engine';
import type { ReignsDecision } from '@/lib/services/adventure/minigames/reigns-decision/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  decisions: ReignsDecision[];
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function ReignsDecisionGame({ difficulty, decisions, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, decisions } });
  }, [sessionId, difficulty, decisions]);

  const handleChoose = useCallback((side: 'left' | 'right') => dispatch({ type: 'choose', side }), []);
  const handleAdvance = useCallback(() => dispatch({ type: 'advance' }), []);
  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />;
  }

  const pickLocale = (s: LocaleString): string => {
    const lang = i18n.language as 'de' | 'en';
    return s[lang] ?? s.de ?? s.en ?? '';
  };
  const hookText = narrativeHook ? pickLocale(narrativeHook) : null;
  const current = state.decisions[state.currentIndex];
  if (!current) return null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.reignsDecision.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.reignsDecision.decisionLabel', {
          current: state.currentIndex + 1,
          total: state.decisions.length,
        })}
      </div>

      <div className="flex gap-1">
        {state.choices.map((c, i) => (
          <div
            key={i}
            className={[
              'h-2 w-6 rounded-full',
              !c ? (i === state.currentIndex ? 'bg-mint-500 animate-pulse' : 'bg-border')
                : c.correct ? 'bg-green-500' : 'bg-red-500',
            ].join(' ')}
          />
        ))}
      </div>

      <div className="w-full max-w-md rounded-lg border border-border bg-panel p-4 text-center">
        <div className="text-base text-text-primary">{pickLocale(current.question)}</div>
      </div>

      {state.phase === 'deciding' && (
        <div className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => handleChoose('left')}
            className="flex-1 rounded-lg border-2 border-red-500 bg-red-500/10 p-4 text-left hover:bg-red-500/30"
          >
            <div className="text-xs uppercase text-red-300">{t('adventure.minigames.swipeJudgement.swipeLeft')}</div>
            <div className="mt-1 text-sm font-medium text-text-primary">{pickLocale(current.leftChoice)}</div>
          </button>
          <button
            type="button"
            onClick={() => handleChoose('right')}
            className="flex-1 rounded-lg border-2 border-green-500 bg-green-500/10 p-4 text-left hover:bg-green-500/30"
          >
            <div className="text-xs uppercase text-green-300">{t('adventure.minigames.swipeJudgement.swipeRight')}</div>
            <div className="mt-1 text-sm font-medium text-text-primary">{pickLocale(current.rightChoice)}</div>
          </button>
        </div>
      )}

      {state.phase === 'showOutcome' && (
        <div className="flex flex-col items-center gap-3">
          <div className="w-full max-w-md rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-center text-sm text-text-primary">
            <div className="text-xs uppercase text-amber-300">{t('adventure.minigames.reignsDecision.outcomeLabel')}</div>
            <div className="mt-1">{pickLocale(current.outcomeText)}</div>
          </div>
          <Button variant="cta" onClick={handleAdvance}>
            {t('adventure.minigames.common.accept')}
          </Button>
        </div>
      )}

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
