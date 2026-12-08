'use client';

/**
 * useOfflineGuardedNavigate — wraps router.push with an isOnline check. If
 * offline, the navigation is suppressed and a toast informs the user. If
 * online, behaves exactly like router.push.
 *
 * Reuses noteFetchFailure-toast-pattern from handleOfflineFetchError, but
 * with a dedicated "navigation"-flavour message — calling router.push during
 * offline state cannot produce a toast on its own (the Next router silently
 * fails / lands on the browser offline page).
 *
 * Usage:
 *   const navigate = useOfflineGuardedNavigate();
 *   <button onClick={() => navigate('/book-creator')}>…</button>
 */

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import i18n from '@/lib/i18n/config';
import { pwaT } from '@/lib/i18n/pwaFallback';
import { showGlobalToast } from '@/lib/contexts/ToastContext';
import { useOnlineStatus } from './useOnlineStatus';

let lastToastAt = 0;
const TOAST_THROTTLE_MS = 8_000;

export type OfflineGuardedNavigate = (href: string) => void;

export function useOfflineGuardedNavigate(): OfflineGuardedNavigate {
  const router = useRouter();
  const { isOnline } = useOnlineStatus();

  return useCallback(
    (href: string) => {
      if (!isOnline) {
        const now = Date.now();
        if (now - lastToastAt >= TOAST_THROTTLE_MS) {
          lastToastAt = now;
          showGlobalToast({
            type: 'warning',
            message: pwaT(i18n, 'pwa.offline.toast.navigationBlocked'),
            duration: 5000,
          });
        }
        return;
      }
      router.push(href);
    },
    [router, isOnline],
  );
}
