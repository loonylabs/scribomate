'use client';

/**
 * Pipe Routing — Game Component
 *
 * 4x4 grid; tap a path cell to rotate 90°. Submit before timer runs out.
 * Cells visualised as CSS-only pipe segments (straight bar or L-elbow).
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  isCellCorrect,
  reduce,
} from '@/lib/services/adventure/minigames/pipe-routing/engine';
import type { PipeCell } from '@/lib/services/adventure/minigames/pipe-routing/types';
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

export function PipeRoutingGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
      nowMs: performance.now(),
    });
    setTimeLeft(params.timeMs);
  }, [sessionId, difficulty, seed, params.timeMs]);

  // Countdown
  useEffect(() => {
    if (state.phase !== 'playing') return;
    const startedAt = performance.now();
    const interval = setInterval(() => {
      const remaining = Math.max(0, params.timeMs - (performance.now() - startedAt));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        dispatch({ type: 'timeout' });
      }
    }, 100);
    return () => clearInterval(interval);
  }, [state.phase, params.timeMs]);

  const handleRotate = useCallback((row: number, col: number) => {
    dispatch({ type: 'rotate', row, col });
  }, []);

  const handleSubmit = useCallback(() => {
    dispatch({ type: 'submit', nowMs: performance.now() });
  }, []);

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen result={state.result} onAccept={onResolve} onRetry={handleRetry} />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const seconds = Math.ceil(timeLeft / 1000);

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.pipeRouting.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.pipeRouting.instruction')}
        </p>
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.pipeRouting.timeLabel', { seconds })}
      </div>

      <div className="grid gap-1 rounded-lg border border-border bg-panel/40 p-2"
           style={{ gridTemplateColumns: `repeat(${state.cells[0]?.length ?? 5}, minmax(0, 1fr))` }}>
        {state.cells.flatMap((row, r) =>
          row.map((cell, c) => (
            <PipeCellView
              key={`${r}-${c}`}
              cell={cell}
              onClick={() => handleRotate(r, c)}
              showCorrectHighlight={difficulty === 'easy'}
            />
          )),
        )}
      </div>

      <Button variant="cta" onClick={handleSubmit} disabled={state.phase !== 'playing'}>
        {t('adventure.minigames.pipeRouting.submit')}
      </Button>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}

function PipeCellView({
  cell,
  onClick,
  showCorrectHighlight,
}: {
  cell: PipeCell;
  onClick: () => void;
  /** Easy difficulty highlights correctly-rotated cells in green; medium/hard hide it so the player figures it out themselves. */
  showCorrectHighlight: boolean;
}) {
  if (!cell.isOnPath) {
    return <div className="h-14 w-14 rounded bg-black/20" />;
  }
  // Straight pipes are 180°-symmetric — rotation 0/2 (horiz) and 1/3 (vert)
  // are visually equivalent. Use the shared correctness predicate.
  const correct = showCorrectHighlight && isCellCorrect(cell);
  const rotationDeg = cell.rotation * 90;

  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'relative h-14 w-14 rounded transition-all',
        correct ? 'bg-green-500/20 ring-1 ring-green-500/50' : 'bg-mint-500/10 ring-1 ring-mint-500/40 hover:bg-mint-500/30',
      ].join(' ')}
    >
      <div
        className="absolute inset-0 flex items-center justify-center transition-transform"
        style={{ transform: `rotate(${rotationDeg}deg)` }}
      >
        {cell.shape === 'straight' && (
          <div className="h-1 w-full bg-mint-300" />
        )}
        {cell.shape === 'elbow' && (
          <>
            <div className="absolute left-1/2 top-1/2 h-1 w-1/2 -translate-y-1/2 bg-mint-300" />
            <div className="absolute left-1/2 top-1/2 h-1/2 w-1 -translate-x-1/2 bg-mint-300" />
          </>
        )}
      </div>
      {cell.isStart && <span className="absolute left-0 top-0 text-[10px] text-green-400">S</span>}
      {cell.isEnd && <span className="absolute bottom-0 right-0 text-[10px] text-red-400">E</span>}
    </button>
  );
}
