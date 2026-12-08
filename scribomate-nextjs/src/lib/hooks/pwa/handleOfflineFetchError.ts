'use client';

/**
 * handleOfflineFetchError — single entry point for fetch-network failures
 * caught in mutation paths. Updates the online-status store + fires a
 * user-visible toast.
 *
 * Usage:
 *   try { await fetch(...); }
 *   catch (err) {
 *     if (isFetchNetworkError(err)) {
 *       handleOfflineFetchError();
 *       // optionally re-throw or short-circuit
 *     }
 *     throw err;
 *   }
 */

import i18n from '@/lib/i18n/config';
import { pwaT } from '@/lib/i18n/pwaFallback';
import { showGlobalToast } from '@/lib/contexts/ToastContext';
import { noteFetchFailure } from './useOnlineStatus';

/**
 * Detects whether an error from a fetch() call is a network-level failure
 * (no server reachable). Both TypeError (browser standard) and the
 * "Failed to fetch" message variant qualify. NOT included: HTTP 5xx
 * responses — those are server errors, not connectivity ones.
 */
export function isFetchNetworkError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  if (err instanceof Error && /failed to fetch|networkerror|network request/i.test(err.message)) {
    return true;
  }
  return false;
}

/**
 * Reports an offline-induced mutation failure to the global online-status
 * store + shows a Toast to the user. Idempotent — multiple calls within
 * the same throttle window collapse to one toast.
 */
let lastToastAt = 0;
const TOAST_THROTTLE_MS = 8_000;

export function handleOfflineFetchError(): void {
  noteFetchFailure();
  const now = Date.now();
  if (now - lastToastAt < TOAST_THROTTLE_MS) return;
  lastToastAt = now;
  showGlobalToast({
    type: 'warning',
    message: pwaT(i18n, 'pwa.offline.toast.mutationBlocked'),
    duration: 5000,
  });
}
