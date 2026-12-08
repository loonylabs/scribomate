'use client';

/**
 * Sword Parry — Game Component
 *
 * Opponent swings from a direction; player taps the opposite direction button.
 * Wind-up timer telegraphs the swing direction, then a short reaction window.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/sword-parry/engine';
import type { Direction } from '@/lib/services/adventure/minigames/sword-parry/types';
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

const DIRECTION_ARROWS: Record<Direction, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
};

const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export function SwordParryGame({ difficulty, narrativeHook, seed, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const params = getDifficultyParams(difficulty);

  useEffect(() => {
    dispatch({
      type: 'start',
      config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined },
    });
  }, [sessionId, difficulty, seed]);

  // wind-up timer
  useEffect(() => {
    if (state.phase !== 'wind-up') return;
    const t = setTimeout(() => dispatch({ type: 'windUpEnd' }), params.windUpMs);
    return () => clearTimeout(t);
  }, [state.phase, state.currentIndex, params.windUpMs]);

  // reaction window
  useEffect(() => {
    if (state.phase !== 'window') return;
    const t = setTimeout(() => dispatch({ type: 'timeout' }), params.reactionMs);
    return () => clearTimeout(t);
  }, [state.phase, state.currentIndex, params.reactionMs]);

  const handleSwipe = useCallback((direction: Direction) => {
    if (state.phase !== 'window') return;
    dispatch({ type: 'swipe', direction });
  }, [state.phase]);

  const handleRetry = useCallback(() => setSessionId((id) => id + 1), []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  const lang = i18n.language as 'de' | 'en';
  const hookText = narrativeHook ? narrativeHook[lang] ?? narrativeHook.de ?? narrativeHook.en ?? null : null;
  const currentSwing = state.swings[state.currentIndex] ?? null;
  const isWindow = state.phase === 'window';
  const isWindUp = state.phase === 'wind-up';

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.swordParry.title')}
        </h2>
        {hookText && <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.swordParry.instruction')}
        </p>
      </div>

      <div className="text-xs text-text-secondary">
        {t('adventure.minigames.swordParry.swingLabel', {
          current: state.currentIndex + 1,
          total: state.swings.length,
        })}
      </div>

      <div className="flex gap-1">
        {state.swings.map((_, i) => {
          const status = state.results[i];
          return (
            <div
              key={i}
              className={[
                'h-2 w-6 rounded-full',
                status === 'parried' ? 'bg-green-500' : status === 'missed' ? 'bg-red-500' : i === state.currentIndex ? 'bg-mint-500 animate-pulse' : 'bg-border',
              ].join(' ')}
            />
          );
        })}
      </div>

      {/* Incoming swing arrow */}
      <div className={[
        'flex h-32 w-32 items-center justify-center rounded-full border-4 text-6xl',
        isWindUp
          ? 'border-red-500 bg-red-500/20 text-red-300 animate-pulse'
          : isWindow
            ? 'border-amber-500 bg-amber-500/30 text-amber-200'
            : 'border-border bg-panel text-text-muted',
      ].join(' ')}>
        {currentSwing ? DIRECTION_ARROWS[currentSwing] : '?'}
      </div>

      <div className="text-xs uppercase tracking-wide text-text-muted">
        {isWindUp
          ? t('adventure.minigames.swordParry.incoming')
          : isWindow
            ? t('adventure.minigames.swordParry.parry')
            : ''}
      </div>

      {/* Direction buttons (player should pick opposite of currentSwing) */}
      <div className="grid grid-cols-3 gap-2">
        <div />
        <ParryButton dir="up" onClick={handleSwipe} disabled={!isWindow} />
        <div />
        <ParryButton dir="left" onClick={handleSwipe} disabled={!isWindow} />
        <div />
        <ParryButton dir="right" onClick={handleSwipe} disabled={!isWindow} />
        <div />
        <ParryButton dir="down" onClick={handleSwipe} disabled={!isWindow} />
        <div />
      </div>

      <p className="text-xs text-text-muted">
        Tipp: Swipe in Gegenrichtung — {currentSwing && isWindow ? DIRECTION_ARROWS[OPPOSITE[currentSwing]] : '?'}
      </p>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}

function ParryButton({
  dir,
  onClick,
  disabled,
}: {
  dir: Direction;
  onClick: (d: Direction) => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onClick(dir)}
      disabled={disabled}
      aria-label={`parry ${dir}`}
      className={[
        'flex h-14 w-14 items-center justify-center rounded-lg border-2 text-3xl font-bold transition-all',
        disabled
          ? 'border-border bg-panel text-text-muted opacity-50'
          : 'border-mint-500 bg-mint-500/20 text-mint-300 hover:bg-mint-500/40',
      ].join(' ')}
    >
      {DIRECTION_ARROWS[dir]}
    </button>
  );
}
