'use client';

/**
 * Whisper Listen — Game Component
 *
 * Watch a waveform pattern animate, then pick the matching one from
 * candidates. Audio-free, asset-free; uses CSS bar-heights as visualization.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/whisper-listen/engine';
import type { WhisperPattern } from '@/lib/services/adventure/minigames/whisper-listen/types';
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

const WATCH_PER_BAR_MS = 400;

export function WhisperListenGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [watchIdx, setWatchIdx] = useState(0);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
    });
    setWatchIdx(0);
  }, [sessionId, difficulty, seed]);

  // Watching animation: progressively reveal bars
  useEffect(() => {
    if (state.phase !== 'watching') return;
    const currentPattern = state.patterns[state.round];
    if (!currentPattern) return;
    setWatchIdx(0);
    let idx = 0;
    const interval = setInterval(() => {
      idx++;
      setWatchIdx(idx);
      if (idx > currentPattern.bars.length) {
        clearInterval(interval);
        setTimeout(() => dispatch({ type: 'finishedWatching' }), 500);
      }
    }, WATCH_PER_BAR_MS);
    return () => clearInterval(interval);
  }, [state.phase, state.round, state.patterns]);

  const handlePick = useCallback((index: number) => {
    dispatch({ type: 'pick', index });
  }, []);

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const currentPattern = state.patterns[state.round];
  const candidates = state.candidates[state.round] ?? [];

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.whisperListen.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.whisperListen.instruction')}
        </p>
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.whisperListen.roundLabel', {
          current: state.round + 1,
          total: state.patterns.length,
        })}
      </div>

      {state.phase === 'watching' && currentPattern && (
        <div className="flex flex-col items-center gap-3">
          <div className="text-xs uppercase tracking-wide text-mint-400">
            {t('adventure.minigames.whisperListen.watching')}
          </div>
          <PatternView pattern={currentPattern} revealedUpTo={watchIdx} highlight />
        </div>
      )}

      {state.phase === 'picking' && (
        <div className="flex flex-col items-center gap-3">
          <div className="text-xs uppercase tracking-wide text-text-muted">
            {t('adventure.minigames.whisperListen.choose')}
          </div>
          <div className="flex flex-col gap-2">
            {candidates.map((pat, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handlePick(idx)}
                className="rounded-lg border border-border bg-panel p-3 transition-all hover:border-mint-500/50"
              >
                <PatternView pattern={pat} revealedUpTo={pat.bars.length} />
              </button>
            ))}
          </div>
        </div>
      )}

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}

function PatternView({
  pattern,
  revealedUpTo,
  highlight,
}: {
  pattern: WhisperPattern;
  revealedUpTo: number;
  highlight?: boolean;
}) {
  return (
    <div className="flex h-20 items-end gap-1.5">
      {pattern.bars.map((h, i) => {
        const visible = i < revealedUpTo;
        return (
          <div
            key={i}
            className={[
              'w-3 rounded-t transition-all duration-200',
              visible
                ? highlight
                  ? 'bg-mint-400'
                  : 'bg-mint-500/70'
                : 'bg-border',
            ].join(' ')}
            style={{ height: visible ? `${h * 100}%` : '8%' }}
          />
        );
      })}
    </div>
  );
}
