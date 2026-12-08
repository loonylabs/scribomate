'use client';

/**
 * Deduction — Game Component
 *
 * Class C 3-option-choice game. Player picks the actual KnowledgeFact
 * among 2 LLM-distractor texts. Optional time-limit per difficulty
 * (none/30s/15s) — timer ticks in the UI, dispatches 'timeout' to engine.
 *
 * In production (AdventureGameShell), `correctFactText` is looked up from
 * skeleton.knowledgeFacts[config.correctFactId]. In sandbox, mock-data
 * provides it directly.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/deduction/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  correctFactText: LocaleString;
  distractorTexts: [LocaleString, LocaleString];
  narrativeHook?: LocaleString;
  seed?: number;
  onResolve: (result: MiniGameResult) => void;
}

export function DeductionGame({
  difficulty,
  correctFactText,
  distractorTexts,
  narrativeHook,
  seed,
  onResolve,
}: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [timeLeftMs, setTimeLeftMs] = useState<number | null>(null);

  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
      correctFactText,
      distractorTexts,
    });
    setTimeLeftMs(params.timeLimitMs);
  }, [sessionId, difficulty, seed, correctFactText, distractorTexts, params.timeLimitMs]);

  // Timer tick — only when time-limited and still choosing
  useEffect(() => {
    if (state.phase !== 'choosing') return;
    if (params.timeLimitMs === null) return;
    const startedAt = performance.now();
    const interval = setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const remaining = Math.max(0, (params.timeLimitMs ?? 0) - elapsed);
      setTimeLeftMs(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        dispatch({ type: 'timeout' });
      }
    }, 100);
    return () => clearInterval(interval);
  }, [state.phase, params.timeLimitMs]);

  const handleSelect = useCallback((index: 0 | 1 | 2) => {
    dispatch({ type: 'selectOption', index });
  }, []);

  const handleRetry = useCallback(() => {
    setSessionId((id) => id + 1);
  }, []);

  const pickLocale = useCallback(
    (s: LocaleString): string => {
      const lang = i18n.language as 'de' | 'en';
      return s[lang] ?? s.de ?? s.en ?? '';
    },
    [i18n.language],
  );

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  const hookText = narrativeHook ? pickLocale(narrativeHook) : null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.deduction.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-base text-text-primary">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.deduction.instruction')}
        </p>
      </div>

      {/* Timer */}
      {timeLeftMs !== null && params.timeLimitMs !== null && (
        <div className="w-full max-w-md">
          <div className="mb-1 text-xs text-text-muted text-right">
            {Math.ceil(timeLeftMs / 1000)}s
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/30">
            <div
              className={[
                'h-full transition-all duration-100',
                timeLeftMs < 5000 ? 'bg-red-500' : timeLeftMs < 15000 ? 'bg-amber-500' : 'bg-green-500',
              ].join(' ')}
              style={{ width: `${(timeLeftMs / params.timeLimitMs) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Options */}
      <div className="flex w-full max-w-md flex-col gap-2">
        {([0, 1, 2] as const).map((idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleSelect(idx)}
            disabled={state.phase !== 'choosing'}
            className="rounded-lg border border-border bg-panel p-4 text-left text-sm text-text-primary transition-all hover:border-mint-500/50 hover:bg-highlight-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="mr-2 text-xs font-bold text-text-muted">{'ABC'[idx]}</span>
            {pickLocale(state.options[idx])}
          </button>
        ))}
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
