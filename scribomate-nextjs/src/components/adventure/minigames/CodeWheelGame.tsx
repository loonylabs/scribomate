'use client';

/**
 * Code Wheel — Game Component
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/code-wheel/engine';
import type { CodeWheelRing } from '@/lib/services/adventure/minigames/code-wheel/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty, LocaleString } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  hintLyric: LocaleString;
  rings: [CodeWheelRing, CodeWheelRing, CodeWheelRing];
  narrativeHook?: LocaleString;
  onResolve: (result: MiniGameResult) => void;
}

export function CodeWheelGame({ difficulty, hintLyric, rings, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, hintLyric, rings } });
  }, [sessionId, difficulty, hintLyric, rings]);

  const handleRotate = useCallback((ring: 0 | 1 | 2, direction: 'cw' | 'ccw') => {
    dispatch({ type: 'rotateRing', ring, direction });
  }, []);

  const handleSubmit = useCallback(() => dispatch({ type: 'submit' }), []);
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
          {t('adventure.minigames.codeWheel.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.codeWheel.instruction')}
        </p>
      </div>

      <div className="w-full max-w-md rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 italic text-text-primary text-center">
        <div className="text-xs uppercase not-italic text-amber-300">
          {t('adventure.minigames.codeWheel.hintLabel')}
        </div>
        <div className="mt-1 text-sm">{pickLocale(hintLyric)}</div>
      </div>

      <div className="flex flex-col gap-3">
        {([0, 1, 2] as const).map((idx) => {
          const ring = state.rings[idx]!;
          const pos = state.positions[idx]!;
          const symbol = ring.symbols[pos];
          return (
            <div key={idx} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleRotate(idx, 'ccw')}
                className="rounded border border-border bg-panel p-2 hover:bg-highlight-hover"
              >
                ←
              </button>
              <div className="flex h-14 w-20 items-center justify-center rounded-lg border-2 border-mint-500 bg-panel text-2xl">
                {symbol ? pickLocale(symbol) : '?'}
              </div>
              <button
                type="button"
                onClick={() => handleRotate(idx, 'cw')}
                className="rounded border border-border bg-panel p-2 hover:bg-highlight-hover"
              >
                →
              </button>
              <span className="ml-2 text-xs text-text-muted">
                {t('adventure.minigames.codeWheel.ringLabel', { n: idx + 1 })}
              </span>
            </div>
          );
        })}
      </div>

      <Button variant="cta" onClick={handleSubmit} disabled={state.phase !== 'rotating'}>
        {t('adventure.minigames.codeWheel.submit')}
      </Button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}
