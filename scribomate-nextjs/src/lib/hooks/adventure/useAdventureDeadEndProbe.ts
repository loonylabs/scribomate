'use client';

/**
 * useAdventureDeadEndProbe — does the live session of this adventure
 * have no playable next step? Used by the Export-Studio detail card to
 * disable the "Spielen" button when the player is stuck.
 *
 * Implementation runs the walkthrough solver client-side against the
 * persisted skeleton + latest session state. Returns false until the
 * data is loaded and the solver reports no hint AND the adventure is
 * neither won nor lost (= true dead-end).
 *
 * The cost is two parallel Supabase queries on mount; both rows are
 * small (skeleton ~60 KB JSONB, state ~25 KB) and the result is cached
 * per `adventureId`. The probe runs only when `enabled` is true, so
 * cards in the building / failed state don't pay the cost.
 */

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  buildReverseIndex,
  computeNextHint,
  isAdventureLost,
  isAdventureWon,
} from '@/lib/services/adventure/walkthroughEngine';
import type {
  AdventureSessionState,
  AdventureSkeleton,
} from '@/shared/types/adventure.types';

export function useAdventureDeadEndProbe(
  adventureId: string | undefined,
  enabled: boolean,
): boolean {
  const [isDeadEnd, setIsDeadEnd] = useState(false);

  useEffect(() => {
    if (!adventureId || !enabled) {
      setIsDeadEnd(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const supabase = createClient();
      const [advRes, sessRes] = await Promise.all([
        supabase
          .from('cnt_adventures')
          .select('skeleton')
          .eq('id', adventureId)
          .maybeSingle(),
        supabase
          .from('user_adventure_sessions')
          .select('state')
          .eq('adventure_id', adventureId)
          .order('last_played_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (cancelled) return;
      const skeleton = advRes.data?.skeleton as AdventureSkeleton | undefined;
      const state = sessRes.data?.state as AdventureSessionState | undefined;
      if (!skeleton || !state) {
        setIsDeadEnd(false);
        return;
      }
      const idx = buildReverseIndex(skeleton);
      const hint = computeNextHint(skeleton, state, idx);
      if (hint) {
        setIsDeadEnd(false);
        return;
      }
      // hint=null AND not won AND not lost ⇒ true dead-end (skeleton bug
      // or solver can't find a path from current state).
      if (isAdventureWon(state, skeleton) || isAdventureLost(state, skeleton)) {
        setIsDeadEnd(false);
        return;
      }
      setIsDeadEnd(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [adventureId, enabled]);

  return isDeadEnd;
}
