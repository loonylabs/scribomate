'use client';

/**
 * Simon Says — Game Component
 *
 * Memory-sequence mini-game. UI drives the showing-phase timing via
 * setInterval (the engine itself is pure reducer with no internal
 * timers). When the engine reaches phase==='done', the endgame screen
 * appears with Accept/Retry buttons.
 *
 * Lifecycle:
 *   1. Mount → engine in 'idle'. Component dispatches 'start' on mount.
 *   2. 'showing' phase: setInterval steps through sequence (lit / gap / lit / …).
 *   3. 'input' phase: 4 colored buttons; player taps sequence.
 *   4. 'done' phase: MiniGameEndgameScreen with Accept/Retry.
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createInitialState,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/simon-says/engine';
import type {
  SimonSaysButton,
} from '@/lib/services/adventure/minigames/simon-says/types';
import type { MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty } from '@/shared/types/adventure.types';
import { MiniGameEndgameScreen } from './MiniGameEndgameScreen';
import { Button } from '@/components/design-system/Button';

interface Props {
  difficulty: DareDifficulty;
  /** Optional fixed seed (sandbox / replay determinism). */
  seed?: number;
  /** Optional narrative-hook shown above the game. */
  narrativeHook?: { de?: string; en?: string };
  /** Called once the player accepts an outcome or cancels. */
  onResolve: (result: MiniGameResult) => void;
}

const BUTTON_COLORS: Record<SimonSaysButton, { bg: string; lit: string; label: string }> = {
  red:    { bg: 'bg-red-500/40',    lit: 'bg-red-500 ring-4 ring-red-300 scale-110',    label: 'adventure.minigames.simonSays.colorRed' },
  blue:   { bg: 'bg-blue-500/40',   lit: 'bg-blue-500 ring-4 ring-blue-300 scale-110',   label: 'adventure.minigames.simonSays.colorBlue' },
  green:  { bg: 'bg-green-500/40',  lit: 'bg-green-500 ring-4 ring-green-300 scale-110',  label: 'adventure.minigames.simonSays.colorGreen' },
  yellow: { bg: 'bg-yellow-500/40', lit: 'bg-yellow-500 ring-4 ring-yellow-300 scale-110', label: 'adventure.minigames.simonSays.colorYellow' },
};

const ALL_BUTTONS: SimonSaysButton[] = ['red', 'blue', 'green', 'yellow'];

export function SimonSaysGame({ difficulty, seed, narrativeHook, onResolve }: Props) {
  const { t, i18n } = useTranslation('translation');
  const [state, dispatch] = useReducer(reduce, createInitialState());
  // Sandbox session counter — bumped on retry to force a re-run.
  const [sessionId, setSessionId] = useState(0);
  // Player-tap flash — mirrors the showing-phase lit visual for the same duration.
  const [flashedButton, setFlashedButton] = useState<SimonSaysButton | null>(null);
  const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
    };
  }, []);

  // Bootstrap: dispatch 'start' on mount + retry
  useEffect(() => {
    dispatch({ type: 'start', config: { difficulty, seed: seed !== undefined ? seed + sessionId : undefined } });
  }, [sessionId, difficulty, seed]);

  // Showing phase scheduler — steps through the sequence with lit/gap/lit/…
  useEffect(() => {
    if (state.phase !== 'showing') return;

    const params = getDifficultyParams(difficulty);
    const totalSteps = state.sequence.length;
    let cancelled = false;

    async function play() {
      // Initial pause (let the UI settle)
      await delay(400);
      if (cancelled) return;

      for (let i = 0; i < totalSteps; i++) {
        if (cancelled) return;
        dispatch({ type: 'showStep', index: i });
        await delay(params.showTimeMs);
        if (cancelled) return;
        dispatch({ type: 'showGap' });
        await delay(params.gapTimeMs);
      }
      if (cancelled) return;
      dispatch({ type: 'beginInput' });
    }

    play();

    return () => {
      cancelled = true;
    };
    // We want a one-time scheduler per 'showing' entry — sessionId proxies that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, sessionId]);

  const handleButtonClick = useCallback(
    (button: SimonSaysButton) => {
      if (state.phase !== 'input') return;
      const params = getDifficultyParams(difficulty);
      if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
      setFlashedButton(button);
      flashTimeoutRef.current = setTimeout(() => {
        setFlashedButton(null);
        flashTimeoutRef.current = null;
      }, params.showTimeMs);
      dispatch({ type: 'input', button });
    },
    [state.phase, difficulty],
  );

  const handleRetry = useCallback(() => {
    if (flashTimeoutRef.current) {
      clearTimeout(flashTimeoutRef.current);
      flashTimeoutRef.current = null;
    }
    setFlashedButton(null);
    setSessionId((id) => id + 1);
  }, []);

  // ---------------------------------------------------------------------------
  // Done phase: endgame screen
  // ---------------------------------------------------------------------------
  if (state.phase === 'done' && state.result) {
    return (
      <MiniGameEndgameScreen
        result={state.result}
        onAccept={onResolve}
        onRetry={handleRetry}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // Active phase: title, hook, status, button-grid
  // ---------------------------------------------------------------------------
  const phaseLabel =
    state.phase === 'showing'
      ? t('adventure.minigames.simonSays.watch')
      : state.phase === 'input'
        ? t('adventure.minigames.simonSays.yourTurn')
        : '';

  const hookText =
    narrativeHook?.[i18n.language as 'de' | 'en'] ?? narrativeHook?.de ?? narrativeHook?.en ?? null;

  return (
    <div className="flex flex-col items-center gap-5 p-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-text-primary">
          {t('adventure.minigames.simonSays.title')}
        </h2>
        {hookText && (
          <p className="mt-2 max-w-md text-sm italic text-text-muted">{hookText}</p>
        )}
        <p className="mt-2 text-sm text-text-secondary">
          {t('adventure.minigames.simonSays.instruction')}
        </p>
      </div>

      <div className="text-base font-medium text-text-secondary" aria-live="polite">
        {phaseLabel}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {ALL_BUTTONS.map((button) => {
          const meta = BUTTON_COLORS[button];
          const isLit =
            (state.phase === 'showing' &&
              state.showingIndex >= 0 &&
              state.sequence[state.showingIndex] === button) ||
            (state.phase === 'input' && flashedButton === button);

          return (
            <button
              key={button}
              type="button"
              onClick={() => handleButtonClick(button)}
              disabled={state.phase !== 'input'}
              aria-label={t(meta.label)}
              className={[
                'h-24 w-24 rounded-2xl transition-all duration-150 ease-out sm:h-28 sm:w-28',
                isLit ? meta.lit : meta.bg,
                state.phase === 'input' ? 'cursor-pointer hover:brightness-110 active:scale-95' : 'cursor-default',
                'disabled:cursor-not-allowed',
              ].join(' ')}
            />
          );
        })}
      </div>

      <Button variant="secondary" onClick={() => onResolve({ outcome: 'cancel' })} disabled={state.phase === 'showing'}>
        {t('adventure.minigames.common.cancel')}
      </Button>
    </div>
  );
}

// ============================================================================
// Helpers
// ============================================================================

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
