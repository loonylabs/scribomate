/**
 * useAdventureHint — produce a deterministic next-step suggestion for the
 * light-bulb button in the AdventureGameShell header.
 *
 * Consumes the live skeleton + session state (from `useAdventureSession`)
 * and runs the pure walkthrough engine on the client. No network calls;
 * reverse-index is memoised per skeleton reference.
 *
 * Returns:
 *   - hint:        HintStep | null
 *   - stuckLevel:  0|1|2|3 (mirrors `stuckHintLevel` server-side)
 *   - locale:      'de' | 'en' (resolved from i18next)
 */
'use client';

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildReverseIndex,
  computeNextHint,
  isAdventureWon,
  isAdventureLost,
} from '@/lib/services/adventure/walkthroughEngine';
import type {
  AdventureSessionState,
  AdventureSkeleton,
  HintStep,
} from '@/shared/types/adventure.types';

/**
 * Why the hint is null. Lets the UI distinguish "you finished it" from
 * "you're stuck" — same `hint=null` produced by very different states.
 *
 *   - 'next-step':  hint != null, render it normally.
 *   - 'won':        adventure already complete, no further action needed.
 *   - 'lost':       combat beat failed (attempts exhausted before success).
 *   - 'dead-end':   solver found no path to the current beat's completion
 *                   from the live state. Either a skeleton-data bug
 *                   (missing source / missing item-marker, older
 *                   build-pipeline versions could ship those) or a
 *                   state corruption. Hint UI should surface this as an
 *                   error, not as encouragement.
 */
export type HintStatus = 'next-step' | 'won' | 'lost' | 'dead-end';

export interface UseAdventureHintResult {
  /** Deterministic next-step suggestion, or null when adventure is won/lost/unsolvable. */
  hint: HintStep | null;
  /** What state the adventure is in — drives the UI message when hint == null. */
  status: HintStatus;
  /** Stuck-pacing severity bucketed into 4 levels (matches turnEngine.stuckHintLevel). */
  stuckLevel: 0 | 1 | 2 | 3;
  /** Resolved app locale ('de' | 'en') for picking which LocaleString variant to render. */
  locale: 'de' | 'en';
}

function deriveStuckLevel(stuckTurns: number): 0 | 1 | 2 | 3 {
  if (stuckTurns >= 8) return 3;
  if (stuckTurns >= 5) return 2;
  if (stuckTurns >= 3) return 1;
  return 0;
}

export function useAdventureHint(
  skeleton: AdventureSkeleton | null,
  state: AdventureSessionState | null,
): UseAdventureHintResult {
  const { i18n } = useTranslation();
  const locale: 'de' | 'en' = i18n.language?.startsWith('en') ? 'en' : 'de';

  // Memoise the reverse-index by skeleton identity. Adventure skeleton is
  // immutable post-build, so the same reference yields the same index.
  const reverseIndex = useMemo(
    () => (skeleton ? buildReverseIndex(skeleton) : null),
    [skeleton],
  );

  const hint = useMemo(() => {
    if (!skeleton || !state || !reverseIndex) return null;
    return computeNextHint(skeleton, state, reverseIndex);
  }, [skeleton, state, reverseIndex]);

  const status: HintStatus = useMemo(() => {
    if (hint) return 'next-step';
    if (!skeleton || !state) return 'next-step';
    if (isAdventureWon(state, skeleton)) return 'won';
    if (isAdventureLost(state, skeleton)) return 'lost';
    return 'dead-end';
  }, [hint, skeleton, state]);

  const stuckLevel = state ? deriveStuckLevel(state.stuckTurns) : 0;

  return { hint, status, stuckLevel, locale };
}
