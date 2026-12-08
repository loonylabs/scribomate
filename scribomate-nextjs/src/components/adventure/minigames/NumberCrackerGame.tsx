'use client';

/**
 * Number Cracker — Game Component
 *
 * 3-digit code-guessing game. Per guess: per-digit hints (higher / lower /
 * correct). Limited tries by difficulty (easy=6, medium=4, hard=3).
 *
 * UI: 3 spin-style digit selectors (▲ / display / ▼) + Submit button.
 * History list shows previous guesses with color-coded hints.
 */

import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, ChevronDown } from 'lucide-react';
import {
  createInitialState,
  reduce,
} from '@/lib/services/adventure/minigames/number-cracker/engine';
import type {
  Digit,
  DigitTriple,
  HintTriple,
} from '@/lib/services/adventure/minigames/number-cracker/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  seed?: number;
  narrativeHook?: { de?: string; en?: string };
  onResolve: (result: MiniGameResult) => void;
}

export function NumberCrackerGame({ difficulty, seed, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  const [sessionId, setSessionId] = useState(0);
  const [draft, setDraft] = useState<DigitTriple>([0, 0, 0]);

  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined } });
    setDraft([0, 0, 0]);
  }, [sessionId, difficulty, seed]);

  const handleAdjust = useCallback((index: 0 | 1 | 2, delta: 1 | -1) => {
    setDraft((d) => {
      const next: DigitTriple = [...d] as DigitTriple;
      const raw = next[index] + delta;
      next[index] = ((raw + 10) % 10) as Digit;
      return next;
    });
  }, []);

  const handleSubmit = useCallback(() => {
    if (state.phase !== 'guessing') return;
    dispatch({ type: 'submitGuess', digits: draft });
  }, [state.phase, draft]);

  const handleRetry = useCallback(() => {
    setSessionId((id) => id + 1);
  }, []);

  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  const hookText =
    narrativeHook?.[i18n.language as 'de' | 'en'] ?? narrativeHook?.de ?? narrativeHook?.en ?? null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.numberCracker.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.numberCracker.instruction')}
        </p>
      </div>

      <div className="text-sm font-medium text-text-secondary" aria-live="polite">
        {t('adventure.minigames.numberCracker.triesLeft', { count: state.triesLeft })}
      </div>

      {/* Digit selectors */}
      <div className="flex items-center gap-3">
        {([0, 1, 2] as const).map((idx) => (
          <DigitSpinner
            key={idx}
            value={draft[idx]}
            onIncrement={() => handleAdjust(idx, 1)}
            onDecrement={() => handleAdjust(idx, -1)}
            disabled={state.phase !== 'guessing'}
          />
        ))}
      </div>

      <Button variant="cta" onClick={handleSubmit} disabled={state.phase !== 'guessing'}>
        {t('adventure.minigames.numberCracker.title')} →
      </Button>

      {/* Guess history */}
      {state.guesses.length > 0 && (
        <div className="w-full max-w-sm space-y-1 rounded-lg border border-border bg-black/20 p-3">
          {state.guesses.map((g, i) => (
            <GuessRow key={i} digits={g.digits} hints={g.hints} />
          ))}
        </div>
      )}

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}

// ============================================================================
// Sub-components
// ============================================================================

function DigitSpinner({
  value,
  onIncrement,
  onDecrement,
  disabled,
}: {
  value: Digit;
  onIncrement: () => void;
  onDecrement: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={onIncrement}
        disabled={disabled}
        className="rounded-md border border-border bg-panel p-1.5 text-text-primary hover:bg-highlight-hover disabled:cursor-not-allowed disabled:opacity-50"
        aria-label="Increment"
      >
        <ChevronUp className="h-5 w-5" />
      </button>
      <div className="flex h-16 w-12 items-center justify-center rounded-md border border-border bg-black/30 text-3xl font-bold text-text-primary">
        {value}
      </div>
      <button
        type="button"
        onClick={onDecrement}
        disabled={disabled}
        className="rounded-md border border-border bg-panel p-1.5 text-text-primary hover:bg-highlight-hover disabled:cursor-not-allowed disabled:opacity-50"
        aria-label="Decrement"
      >
        <ChevronDown className="h-5 w-5" />
      </button>
    </div>
  );
}

function GuessRow({ digits, hints }: { digits: DigitTriple; hints: HintTriple }) {
  return (
    <div className="flex items-center justify-between gap-3 font-mono text-sm">
      <div className="flex gap-2">
        {digits.map((d, i) => (
          <span
            key={i}
            className={[
              'inline-flex h-7 w-7 items-center justify-center rounded',
              hints[i] === 'correct'
                ? 'bg-green-500/30 text-green-300'
                : 'bg-black/30 text-text-primary',
            ].join(' ')}
          >
            {d}
          </span>
        ))}
      </div>
      <div className="flex gap-1.5">
        {hints.map((h, i) => (
          <span
            key={i}
            className={[
              'inline-block w-5 text-center text-xs',
              h === 'correct'
                ? 'text-green-500'
                : h === 'higher'
                  ? 'text-blue-400'
                  : 'text-amber-400',
            ].join(' ')}
            title={h}
          >
            {h === 'correct' ? '✓' : h === 'higher' ? '↑' : '↓'}
          </span>
        ))}
      </div>
    </div>
  );
}
