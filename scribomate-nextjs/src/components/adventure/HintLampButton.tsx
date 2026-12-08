'use client';

/**
 * HintLampButton — light-bulb icon in the Adventure Mode header.
 *
 * Wraps:
 *   - useAdventureHint(skeleton, state) → deterministic HintStep + stuckLevel
 *   - HintDialog                        → two-stage reveal (concrete → spoiler)
 *
 * Color:
 *   - stuckLevel 0 → muted (default, low-stuck)
 *   - stuckLevel ≥ 1 (stuckTurns ≥ 3) → warning amber
 *
 * The lamp is always clickable, even at level 0: the player may want a
 * sanity-check at any time. The color change just signals "you've been
 * stuck a while, maybe try the lamp".
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb } from 'lucide-react';
import { useAdventureHint } from '@/lib/hooks/adventure/useAdventureHint';
import type {
  AdventureSessionState,
  AdventureSkeleton,
} from '@/shared/types/adventure.types';
import { HintDialog } from './HintDialog';

interface HintLampButtonProps {
  skeleton: AdventureSkeleton | null;
  state: AdventureSessionState | null;
}

export function HintLampButton({ skeleton, state }: HintLampButtonProps) {
  const { t } = useTranslation();
  const { hint, status, stuckLevel, locale } = useAdventureHint(skeleton, state);
  const [open, setOpen] = useState(false);

  // Dead-end is a real problem signal — render in amber regardless of
  // stuckLevel so the player notices even on a fresh load.
  const isWarning = stuckLevel >= 1 || status === 'dead-end';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex-shrink-0 rounded p-1.5 transition-colors ${
          isWarning
            ? 'text-amber-500 hover:bg-amber-500/10'
            : 'text-text-muted hover:bg-highlight-hover'
        }`}
        aria-label={t('adventure.hints.dialogTitle', 'Hinweis')}
        title={t('adventure.hints.dialogTitle', 'Hinweis')}
      >
        <Lightbulb className="h-5 w-5" />
      </button>
      <HintDialog
        open={open}
        onClose={() => setOpen(false)}
        hint={hint}
        status={status}
        locale={locale}
      />
    </>
  );
}
