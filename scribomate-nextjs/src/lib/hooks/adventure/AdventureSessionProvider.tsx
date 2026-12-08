/**
 * AdventureSessionProvider
 *
 * Single React-state instance for one adventure-run, shared across all
 * sibling routes under `/adventure/[adventureId]/...` (Shell, Map, …).
 *
 * Why a Provider:
 *   Before this lift, every route owned its own `useAdventureSession`
 *   hook with private React state. Map mutating the server (e.g. `move`)
 *   only updated *Map's* state copy. When the user navigated back to the
 *   Shell, the Shell — whose state was preserved by the Next.js App Router
 *   cache and whose mount-only `useEffect` did not refire — kept showing
 *   the *previous* location and a stale Hint.
 *
 *   Lifting the state into the route-level layout (`<AdventureLayout>`)
 *   guarantees a single state instance across all child routes, so any
 *   mutation is visible to every consumer immediately.
 *
 * Travel-animation handoff:
 *   The Map renders its own travel-overlay while it owns the screen.
 *   The Shell has a parallel `useEffect` that watches `currentLocationId`
 *   and would play *another* overlay on back-nav (Shell's previous-ref
 *   may have survived in Router Cache). To prevent the double-animation,
 *   Map calls `markTravelAnimatedTo(targetLocationId)` after its own
 *   overlay completes; Shell calls `consumeTravelAnimatedTo()` in its
 *   effect and skips the overlay when the ids match.
 */
'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { logger } from '@/lib/logging';
import type {
  AdventureRow,
  AdventureSessionRow,
  AdventureSessionState,
  Verb,
  TurnEvent,
} from '@/shared/types/adventure.types';
import type { BookType } from '@/shared/config/book-types.config';

import { apiFetch } from '@/lib/api/apiFetch';
// ---------------------------------------------------------------------------
// Immersion floor (unchanged from the legacy hook). LLM-driven turns take
// ~1-3s; canned (code-only) turns finish in ~200ms. We stretch fast
// responses to a floor so the spinner stays visible long enough to read.
// Only applied when the actual response was suspicious-fast (<1000ms).
// ---------------------------------------------------------------------------
const IMMERSION_FAST_THRESHOLD_MS = 1000;
const IMMERSION_BASE_MS = 1800;
const IMMERSION_JITTER_MS = 400;

async function applyImmersionFloor(startedAt: number): Promise<void> {
  const elapsed = Date.now() - startedAt;
  if (elapsed >= IMMERSION_FAST_THRESHOLD_MS) return;
  const jitter = (Math.random() * 2 - 1) * IMMERSION_JITTER_MS;
  const target = IMMERSION_BASE_MS + jitter;
  const remaining = target - elapsed;
  if (remaining > 0) {
    await new Promise((r) => setTimeout(r, remaining));
  }
}

export interface UseAdventureSessionResult {
  isLoading: boolean;
  error: string | null;
  adventure: AdventureRow | null;
  session: AdventureSessionRow | null;
  /** BookType of the parent book — used by the music hook to pick the audio age-bucket. Null while loading or if the book has no bookType field. */
  bookType: BookType | null;
  isProcessing: boolean;
  /** Events from the most recent turn — consumers may react (dice overlay, SFX). */
  lastTurnEvents: TurnEvent[];
  takeAction: (
    verb: Verb,
    targetId?: string,
    secondaryTargetId?: string,
    /** Mini-Game result if the player just resolved a kind:'minigame' DARE. */
    minigameResult?: 'success' | 'partial' | 'fail',
  ) => Promise<void>;
  /**
   * Move the player to a different location. Server validates connection
   * + beat-gate; first visits trigger short atmospheric narration, re-visits
   * are code-only / instant / free.
   */
  takeMoveAction: (targetLocationId: string) => Promise<void>;
  restart: () => Promise<void>;
  /**
   * Travel-animation handoff (Map → Shell). Call from the route that just
   * played a travel-overlay; the sibling route's overlay-effect will skip
   * the next animation if its target matches.
   */
  markTravelAnimatedTo: (locationId: string) => void;
  /**
   * Read-and-clear: returns the id flagged by `markTravelAnimatedTo` once,
   * then resets it. Subsequent calls return null until another mark happens.
   */
  consumeTravelAnimatedTo: () => string | null;
}

const AdventureSessionContext =
  createContext<UseAdventureSessionResult | null>(null);

interface ProviderProps {
  adventureId: string;
  children: React.ReactNode;
}

export function AdventureSessionProvider({ adventureId, children }: ProviderProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adventure, setAdventure] = useState<AdventureRow | null>(null);
  const [session, setSession] = useState<AdventureSessionRow | null>(null);
  const [bookType, setBookType] = useState<BookType | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastTurnEvents, setLastTurnEvents] = useState<TurnEvent[]>([]);

  // One-shot handoff flag. Ref (not state) — flipping it must not trigger
  // a render in either route.
  const travelAnimatedToRef = useRef<string | null>(null);

  // Load + get-or-create session on mount. Effect deps = adventureId so a
  // future route-driven id change (none today) refetches cleanly.
  useEffect(() => {
    if (!adventureId) return;

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    apiFetch('/api/adventure/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adventureId }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: 'network' }));
          throw new Error(body.error ?? `HTTP ${res.status}`);
        }
        return res.json();
      })
      .then((body: {
        success: boolean;
        session: AdventureSessionRow;
        adventure: AdventureRow;
        bookType?: BookType | null;
      }) => {
        if (cancelled) return;
        setAdventure(body.adventure);
        setSession(body.session);
        setBookType(body.bookType ?? null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        logger.error('[AdventureSessionProvider] load failed', {
          context: 'AdventureSessionProvider',
          metadata: { adventureId, err: err.message },
        });
        setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [adventureId]);

  const takeAction = useCallback(
    async (
      verb: Verb,
      targetId?: string,
      secondaryTargetId?: string,
      minigameResult?: 'success' | 'partial' | 'fail',
    ) => {
      if (!session || isProcessing) return;
      setIsProcessing(true);
      const startedAt = Date.now();
      try {
        const res = await apiFetch(`/api/adventure/sessions/${session.id}/turn`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verb, targetId, secondaryTargetId, minigameResult }),
        });

        if (res.status === 501) {
          // Phase 5a-pending: turn engine not online yet — dev-only signal.
          logger.warn(
            '[AdventureSessionProvider] turn engine not implemented (Phase 5a pending)',
            { context: 'AdventureSessionProvider' },
          );
          return;
        }

        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: 'network' }));
          throw new Error(body.error ?? `HTTP ${res.status}`);
        }

        const body: {
          success: boolean;
          newState: AdventureSessionState;
          events: TurnEvent[];
        } = await res.json();

        await applyImmersionFloor(startedAt);

        if (body.newState) {
          setSession((s) => (s ? { ...s, state: body.newState } : s));
        }
        if (body.events) {
          setLastTurnEvents(body.events);
        }
      } catch (err) {
        logger.error('[AdventureSessionProvider] takeAction failed', {
          context: 'AdventureSessionProvider',
          metadata: {
            sessionId: session.id,
            verb,
            err: (err as Error).message,
          },
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [session, isProcessing],
  );

  const takeMoveAction = useCallback(
    async (targetLocationId: string) => {
      if (!session || isProcessing) return;
      setIsProcessing(true);
      const startedAt = Date.now();
      try {
        const res = await apiFetch(`/api/adventure/sessions/${session.id}/move`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ targetLocationId }),
          },
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: 'network' }));
          throw new Error(body.error ?? `HTTP ${res.status}`);
        }
        const body: {
          success: boolean;
          newState: AdventureSessionState;
          narration?: string;
        } = await res.json();
        await applyImmersionFloor(startedAt);
        if (body.newState) {
          setSession((s) => (s ? { ...s, state: body.newState } : s));
        }
        // No turn-events for moves; clear lastTurnEvents so e.g. dice overlay
        // doesn't linger from a previous turn.
        setLastTurnEvents([]);
      } catch (err) {
        logger.error('[AdventureSessionProvider] takeMoveAction failed', {
          context: 'AdventureSessionProvider',
          metadata: {
            sessionId: session.id,
            targetLocationId,
            err: (err as Error).message,
          },
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [session, isProcessing],
  );

  const restart = useCallback(async () => {
    if (!session || isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await apiFetch(`/api/adventure/sessions/${session.id}/restart`,
        { method: 'POST' },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: 'network' }));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const body: { success: boolean; session: AdventureSessionRow } =
        await res.json();
      setSession(body.session);
    } catch (err) {
      logger.error('[AdventureSessionProvider] restart failed', {
        context: 'AdventureSessionProvider',
        metadata: { err: (err as Error).message },
      });
    } finally {
      setIsProcessing(false);
    }
  }, [session, isProcessing]);

  const markTravelAnimatedTo = useCallback((locationId: string) => {
    travelAnimatedToRef.current = locationId;
  }, []);

  const consumeTravelAnimatedTo = useCallback((): string | null => {
    const id = travelAnimatedToRef.current;
    travelAnimatedToRef.current = null;
    return id;
  }, []);

  const value: UseAdventureSessionResult = {
    isLoading,
    error,
    adventure,
    session,
    bookType,
    isProcessing,
    lastTurnEvents,
    takeAction,
    takeMoveAction,
    restart,
    markTravelAnimatedTo,
    consumeTravelAnimatedTo,
  };

  return (
    <AdventureSessionContext.Provider value={value}>
      {children}
    </AdventureSessionContext.Provider>
  );
}

/**
 * Read the shared adventure-session state. MUST be called below an
 * <AdventureSessionProvider> — throws a descriptive error otherwise so
 * the missing-provider misconfiguration is caught at mount time.
 *
 * Signature accepts an `adventureId` argument for backward-compatibility
 * with the legacy local-state hook. The id is no longer used by the
 * consumer (the Provider owns the fetch and is keyed at the layout
 * level), but accepting it keeps call-sites unchanged across the
 * Shell + Map refactor.
 */
export function useAdventureSession(
  adventureId?: string,
): UseAdventureSessionResult {
  const ctx = useContext(AdventureSessionContext);
  if (!ctx) {
    const suffix = adventureId ? ` (called with adventureId="${adventureId}")` : '';
    throw new Error(
      `[useAdventureSession] No AdventureSessionProvider found${suffix}. ` +
        'Make sure /adventure/[adventureId]/layout.tsx wraps children ' +
        'in <AdventureSessionProvider>.',
    );
  }
  return ctx;
}
