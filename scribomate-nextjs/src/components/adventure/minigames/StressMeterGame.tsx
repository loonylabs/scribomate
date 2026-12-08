'use client';

/**
 * Stress Meter — Game Component
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/stress-meter/engine';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  npcName: LocaleString;
  sentences: LocaleString[];
  liarIndices: number[];
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function StressMeterGame({ difficulty, npcName, sentences, liarIndices, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [pulse, setPulse] = useState(0);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, npcName, sentences, liarIndices } });
  }, [sessionId, difficulty, npcName, sentences, liarIndices]);

  // Auto-advance sentence + simulate stress pulse for current sentence
  useEffect(() => {
    if (state.phase !== 'listening') return;
    const isLie = state.liarIndices.includes(state.currentIndex);
    // Simulate stress visualization: high for lies, low otherwise
    setPulse(isLie ? 0.85 : 0.30);
    const t = setTimeout(() => dispatch({ type: 'advanceSentence' }), params.perSentenceMs);
    return () => clearTimeout(t);
  }, [state.phase, state.currentIndex, state.liarIndices, params.perSentenceMs]);

  const handleTap = useCallback(() => dispatch({ type: 'tap' }), []);
  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />;
  }

  const pickLocale = (s: LocaleString): string => {
    const lang = i18n.language as 'de' | 'en';
    return s[lang] ?? s.de ?? s.en ?? '';
  };

  const hookText = narrativeHook ? pickLocale(narrativeHook) : null;
  const currentSentence = state.sentences[state.currentIndex];
  const alreadyTapped = state.tapped.includes(state.currentIndex);

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.stressMeter.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.stressMeter.instruction')}
        </p>
      </div>

      <div className="text-xs text-mint-300 font-bold">
        {pickLocale(npcName)}
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.stressMeter.sentenceLabel', {
          current: Math.max(1, state.currentIndex + 1),
          total: state.sentences.length,
        })}
      </div>

      {/* Stress visualization (heart rate / pulse bar) */}
      <div className="w-full max-w-md">
        <div className="h-2 w-full overflow-hidden rounded-full bg-black/30">
          <div
            className={[
              'h-full transition-all duration-200',
              pulse > 0.5 ? 'bg-red-500 animate-pulse' : 'bg-mint-500',
            ].join(' ')}
            style={{ width: `${pulse * 100}%` }}
          />
        </div>
      </div>

      {/* Current sentence */}
      <div className="min-h-[6rem] w-full max-w-md rounded-lg border border-border bg-panel p-4 text-center">
        {currentSentence ? (
          <p className="text-sm text-text-primary">"{pickLocale(currentSentence)}"</p>
        ) : (
          <p className="text-xs text-text-muted">…</p>
        )}
      </div>

      <button
        type="button"
        onClick={handleTap}
        disabled={state.phase !== 'listening' || alreadyTapped}
        className={[
          'rounded-full border-4 px-10 py-4 text-lg font-bold transition-all active:scale-95',
          alreadyTapped
            ? 'border-amber-500 bg-amber-500/20 text-amber-200'
            : 'border-red-500 bg-red-500/20 text-red-300 hover:bg-red-500/40',
        ].join(' ')}
      >
        {t('adventure.minigames.stressMeter.tapNow')}
      </button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
