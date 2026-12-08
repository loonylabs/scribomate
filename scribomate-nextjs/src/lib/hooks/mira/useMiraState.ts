'use client';

/**
 * useMiraState — fetches the aggregated Mira hub state from /api/mira-cards/state.
 *
 * Used by:
 *   - /mira-cards Hub page (decides Welcome-Sheet vs. normal Hub)
 *   - MiraTagesBriefSheet in AtelierDashboard (rendering condition)
 *   - Tonight + Builder pages (kid info defaults, dust, deck for lock-status)
 *
 * Auto-refetches on `apiEvents.bookListChanged` (since story creation creates
 * a book + uses kid-info, the state may change behind the scenes).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiEvents } from '@/lib/services/api.events';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
export interface MiraDeckCard {
  cardId: string;
  upgradeLevel: number;
  acquiredAt: string;
}

export interface MiraState {
  miraDust: number;
  kidName: string | null;
  kidAge: number | null;
  timezone: string;
  deck: MiraDeckCard[];
  deckCount: number;
  packWaitingToday: boolean;
  packOpenedToday: boolean;
  packOpenedAt: string | null;
  packOpenedCardCount: number;
  packOpenedCardIds: string[];
  dustDuplicateCount: number;
  tonightPlayableCount: number;
  tonightNewlyPlayableToday: number;
  isFirstVisit: boolean;
}

export interface UseMiraStateResult {
  state: MiraState | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useMiraState(): UseMiraStateResult {
  const [state, setState] = useState<MiraState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Tracks whether the component is still mounted. setState calls after unmount
  // are no-ops in React 18+, but the flag also protects against stale fetch
  // responses overriding a fresh fetch's data (race during quick navigation).
  const mountedRef = useRef(true);

  const fetchState = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/mira-cards/state');
      if (!mountedRef.current) return;
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? `HTTP ${res.status}`);
        setState(null);
      } else {
        const data = (await res.json()) as MiraState;
        setState(data);
      }
    } catch (err) {
      logger.warn('[useMiraState] fetch failed', {
        context: 'useMiraState',
        error: err instanceof Error ? err.message : String(err),
      });
      if (!mountedRef.current) return;
      setError(String(err));
      setState(null);
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchState();
    const unsubscribe = apiEvents.on('bookListChanged', () => {
      void fetchState();
    });
    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [fetchState]);

  return { state, isLoading, error, refetch: fetchState };
}
