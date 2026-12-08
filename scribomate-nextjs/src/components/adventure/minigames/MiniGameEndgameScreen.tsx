'use client';

/**
 * MiniGameEndgameScreen
 *
 * Generic post-run screen shown after a mini-game resolved. Two-phase
 * lifecycle:
 *   - 'outro' (1.2s) — animated outcome reveal (color-tinted pulse).
 *     Buttons are hidden during this phase to keep the moment intact.
 *   - 'idle' — outcome label + (for partial/fail) Retry/Accept buttons.
 *     Auto-accept timer for success starts here, not at mount.
 *
 * V1 keeps the animation unified per outcome (color + pulse) without
 * kind-specific SFX — the `useAdventureSfx` hook is performance-heavy
 * (preloads all SFX bursts) and adding it per-modal-open would slow
 * down the modal lifecycle. Kind-specific SFX is V2 follow-up; the
 * `kind` prop is wired through already so V2 can hook into it without
 * touching all 30 game components again.
 *
 * Used by every game component (SimonSaysGame, PendulumStrikeGame, …).
 */

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import type {
  MiniGameResult,
  MiniGameKind,
} from '@/shared/types/adventure.minigames.types';

const OUTRO_DURATION_MS = 1200;

interface Props {
  result: MiniGameResult;
  onAccept: (result: MiniGameResult) => void;
  onRetry: () => void;
  /**
   * Auto-accept delay for success in ms, counted from the END of the
   * outro (not from mount). Default 1600ms. Set 0 to disable — player
   * must then click Accept manually.
   */
  autoAcceptOnSuccessMs?: number;
  /**
   * The mini-game kind that produced this result. V1 doesn't render
   * differently per kind, but the prop exists so V2 can attach
   * kind-specific SFX / animations without another 30-file edit.
   */
  kind?: MiniGameKind;
}

export function MiniGameEndgameScreen({
  result,
  onAccept,
  onRetry,
  autoAcceptOnSuccessMs = 1600,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  kind: _kind,
}: Props) {
  const { t } = useTranslation('translation');
  const [phase, setPhase] = useState<'outro' | 'idle'>('outro');

  // Outro → idle transition. Single timer firing once on mount.
  useEffect(() => {
    const timer = setTimeout(() => setPhase('idle'), OUTRO_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  // Auto-accept on success runs AFTER the outro so the player sees the
  // animation before the modal closes. Earlier code kicked the timer at
  // mount; that meant on a tight `autoAcceptOnSuccessMs` the modal
  // could close mid-animation.
  useEffect(() => {
    if (phase !== 'idle') return;
    if (result.outcome !== 'success') return;
    if (autoAcceptOnSuccessMs <= 0) return;
    const timer = setTimeout(() => onAccept(result), autoAcceptOnSuccessMs);
    return () => clearTimeout(timer);
  }, [phase, result, onAccept, autoAcceptOnSuccessMs]);

  const outcomeLabel =
    result.outcome === 'success'
      ? t('adventure.minigames.common.outcomeSuccess')
      : result.outcome === 'partial'
        ? t('adventure.minigames.common.outcomePartial')
        : t('adventure.minigames.common.outcomeFail');

  const outcomeColor =
    result.outcome === 'success'
      ? 'text-green-500'
      : result.outcome === 'partial'
        ? 'text-amber-500'
        : 'text-red-500';

  const haloColor =
    result.outcome === 'success'
      ? 'bg-green-500/15 ring-green-500/40'
      : result.outcome === 'partial'
        ? 'bg-amber-500/15 ring-amber-500/40'
        : 'bg-red-500/15 ring-red-500/40';

  const outroAnimation =
    phase === 'outro'
      ? result.outcome === 'fail'
        ? 'animate-pulse'
        : 'animate-pulse-ring'
      : '';

  const showButtons = phase === 'idle' && result.outcome !== 'success';

  return (
    <div className="flex flex-col items-center gap-6 p-8 text-center">
      <div
        className={`relative flex items-center justify-center min-w-[10rem] min-h-[3.5rem] px-6 py-3 rounded-2xl ring-2 transition-transform duration-500 ${haloColor} ${outroAnimation} ${
          phase === 'outro' ? 'scale-110' : 'scale-100'
        }`}
      >
        <div className={`text-3xl font-bold ${outcomeColor}`}>{outcomeLabel}</div>
      </div>

      {result.metadata && (
        <div className="text-sm text-text-muted">
          {result.metadata.correctInputs !== undefined &&
            result.metadata.totalInputs !== undefined && (
              <span>
                {result.metadata.correctInputs} / {result.metadata.totalInputs}
              </span>
            )}
          {result.metadata.streakAchieved !== undefined && (
            <span className="ml-3">Streak: {result.metadata.streakAchieved}</span>
          )}
          {result.metadata.triesUsed !== undefined && (
            <span className="ml-3">Tries: {result.metadata.triesUsed}</span>
          )}
        </div>
      )}

      {showButtons && (
        <div className="flex gap-3">
          <Button variant="secondary" onClick={onRetry}>
            {t('adventure.minigames.common.retry')}
          </Button>
          <Button variant="cta" onClick={() => onAccept(result)}>
            {t('adventure.minigames.common.accept')}
          </Button>
        </div>
      )}
    </div>
  );
}
