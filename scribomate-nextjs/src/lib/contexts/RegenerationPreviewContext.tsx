/**
 * RegenerationPreviewContext — Gate before the Whiteboard "Story neu erstellen"
 * pipeline restarts.
 *
 * Exposes a Promise-based API:
 *
 *   const result = await showRegenerationPreview(bookId);
 *   if (result === 'confirmed') { startPipeline(); }
 *   // 'blocked' | 'cancelled' → user is informed, pipeline does not start
 *
 * Internal flow:
 *   1. GET /api/books/[bookId]/regenerate-preview → dependency check
 *   2. If `canCleanup === false`: show Blocked-state modal, resolve 'blocked'
 *      on close (the dialog only offers "Verstanden")
 *   3. Otherwise show Preview-state modal with delete/reset counts
 *   4. User confirms → POST /api/books/[bookId]/regenerate-cleanup
 *      → resolve 'confirmed' (even on partial errors — caller decides whether
 *        to start the pipeline; in practice we always proceed because the
 *        critical pivots/sections/illustration reset are independent)
 *   5. User cancels → resolve 'cancelled'
 *
 * This pattern parallels DeletePreviewContext but uses a Promise instead of
 * a callback, because the caller (handleBookPipelineStart) is async and
 * needs to await before invoking the pipeline.
 *
 * @since Whiteboard Story Regeneration
 */

'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  RegenerationDependencyCheck,
  RegenerationCleanupResult,
} from '@/types/delete-preview.types';
import { RegenerationPreviewDialog } from '@/components/shared/RegenerationPreviewDialog';

import { apiFetch } from '@/lib/api/apiFetch';
export type RegenerationPreviewResult = 'confirmed' | 'cancelled' | 'blocked';

interface RegenerationPreviewState {
  visible: boolean;
  bookId: string | null;
  check: RegenerationDependencyCheck | null;
  isLoading: boolean;
  isCleaning: boolean;
  error: string | null;
}

interface RegenerationPreviewContextType {
  /**
   * Open the regenerate preview modal for a book and resolve once the user
   * has either confirmed (`'confirmed'`), cancelled (`'cancelled'`), or
   * dismissed a blocked state (`'blocked'`).
   */
  showRegenerationPreview: (bookId: string) => Promise<RegenerationPreviewResult>;
  state: RegenerationPreviewState;
  /** Wired by the dialog: triggered when user clicks "Bereinigen & …". */
  confirm: () => Promise<void>;
  /** Wired by the dialog: cancel / close. */
  cancel: () => void;
}

const RegenerationPreviewContext = createContext<RegenerationPreviewContextType | undefined>(
  undefined
);

interface ProviderProps {
  children: ReactNode;
}

const INITIAL_STATE: RegenerationPreviewState = {
  visible: false,
  bookId: null,
  check: null,
  isLoading: false,
  isCleaning: false,
  error: null,
};

export const RegenerationPreviewProvider: React.FC<ProviderProps> = ({ children }) => {
  const [state, setState] = useState<RegenerationPreviewState>(INITIAL_STATE);
  // Holds the resolver of the active showRegenerationPreview() promise.
  // Ref-based so updating it does not trigger renders.
  const resolveRef = useRef<((value: RegenerationPreviewResult) => void) | null>(null);

  const finish = useCallback((result: RegenerationPreviewResult) => {
    const r = resolveRef.current;
    resolveRef.current = null;
    setState(INITIAL_STATE);
    if (r) r(result);
  }, []);

  const showRegenerationPreview = useCallback(
    async (bookId: string): Promise<RegenerationPreviewResult> => {
      // Open modal in loading state, kick off the GET, return a Promise that
      // resolves when the user closes the dialog.
      return new Promise<RegenerationPreviewResult>((resolve) => {
        resolveRef.current = resolve;
        setState({
          visible: true,
          bookId,
          check: null,
          isLoading: true,
          isCleaning: false,
          error: null,
        });

        (async () => {
          try {
            const res = await apiFetch(`/api/books/${bookId}/regenerate-preview`);
            if (!res.ok) {
              const body = await res.json().catch(() => ({}));
              const message =
                (body as { error?: { message?: string } }).error?.message ||
                `HTTP ${res.status}`;
              throw new Error(message);
            }
            const json = (await res.json()) as { data?: { check?: RegenerationDependencyCheck } };
            const check = json.data?.check;
            if (!check) throw new Error('Preview missing in response');
            setState((prev) => ({ ...prev, check, isLoading: false }));
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unknown error';
            setState((prev) => ({ ...prev, error: msg, isLoading: false }));
          }
        })();
      });
    },
    []
  );

  const confirm = useCallback(async () => {
    const bookId = state.bookId;
    if (!bookId) return;
    setState((prev) => ({ ...prev, isCleaning: true, error: null }));

    try {
      const res = await apiFetch(`/api/books/${bookId}/regenerate-cleanup`, { method: 'POST' });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { result?: RegenerationCleanupResult };
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(json.error?.message || `HTTP ${res.status}`);
      }
      const result = json.data?.result;
      if (!result) throw new Error('Cleanup result missing in response');

      // Hard-gate the pipeline behind result.success: when the book_data
      // overlay reset (Step 1, the FATAL-fail step) didn't land, the pipeline
      // would run on top of stale `illustration.characters` — exactly the bug
      // we're fixing. Surface the error in the modal instead of resolving
      // 'confirmed' and letting the pipeline trample again.
      if (!result.success) {
        const fatal = result.errors.find((e) => e.startsWith('FATAL:'));
        const msg =
          fatal ||
          result.errors[0] ||
          'Cleanup fehlgeschlagen — Pipeline wurde nicht gestartet';
        setState((prev) => ({ ...prev, isCleaning: false, error: msg }));
        return;
      }

      // Soft-warn for non-fatal partials: the overlay was reset (the critical
      // bit), but a downstream delete had hiccups. Pipeline can still proceed
      // safely — the overlay is the load-bearing piece for the trigger gate.
      finish('confirmed');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setState((prev) => ({ ...prev, isCleaning: false, error: msg }));
    }
  }, [state.bookId, finish]);

  const cancel = useCallback(() => {
    // If we are showing a blocked state, the only action available is "Verstanden"
    // — semantically that's a 'blocked' resolution, not 'cancelled'. We let
    // the dialog tell us via the explicit blocked path below; here cancel is
    // always 'cancelled'.
    finish('cancelled');
  }, [finish]);

  const dismissBlocked = useCallback(() => {
    finish('blocked');
  }, [finish]);

  const value = useMemo<RegenerationPreviewContextType & { dismissBlocked: () => void }>(
    () => ({ showRegenerationPreview, state, confirm, cancel, dismissBlocked }),
    [showRegenerationPreview, state, confirm, cancel, dismissBlocked]
  );

  return (
    <RegenerationPreviewContext.Provider value={value}>
      {children}
      <RegenerationPreviewDialog />
    </RegenerationPreviewContext.Provider>
  );
};

export const useRegenerationPreview = (): RegenerationPreviewContextType => {
  const ctx = useContext(RegenerationPreviewContext);
  if (!ctx) {
    throw new Error(
      'useRegenerationPreview must be used within a RegenerationPreviewProvider'
    );
  }
  return ctx;
};

/**
 * Internal hook used ONLY by RegenerationPreviewDialog to access the
 * blocked-dismiss path. Not exported from the public API to keep the surface
 * minimal.
 */
export const useRegenerationPreviewInternal = (): RegenerationPreviewContextType & {
  dismissBlocked: () => void;
} => {
  const ctx = useContext(RegenerationPreviewContext) as
    | (RegenerationPreviewContextType & { dismissBlocked: () => void })
    | undefined;
  if (!ctx) {
    throw new Error(
      'useRegenerationPreviewInternal must be used within a RegenerationPreviewProvider'
    );
  }
  return ctx;
};
