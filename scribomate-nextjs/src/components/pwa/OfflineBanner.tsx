'use client';

/**
 * OfflineBanner — fixed strip at the top when the user is offline. Stays
 * visible until reconnection (no dismiss). Communicates "some features
 * disabled" without enumerating them — the actual buttons grey out
 * themselves via `useOnlineStatus`.
 *
 * Mount once globally (AppProviders) so every (app) route inherits it.
 */

import React, { useEffect, useRef } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useToastContext } from '@/lib/contexts/ToastContext';
import { usePwaT } from '@/lib/i18n/pwaFallback';

export function OfflineBanner() {
  const t = usePwaT();
  const { isOnline } = useOnlineStatus();
  const { showToast } = useToastContext();
  const wasOfflineRef = useRef<boolean>(false);

  // Fire "reconnected" toast when isOnline flips from false → true. We track
  // the prior offline-state via a ref so the very-first online state on
  // mount doesn't fire a toast (we'd see one on every page-load otherwise).
  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      showToast({
        type: 'success',
        message: t('pwa.offline.reconnected.title'),
        duration: 2000,
      });
    }
  }, [isOnline, showToast, t]);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="flex items-center gap-3 px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-amber-700 dark:text-amber-300"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <div className="flex-1 min-w-0 text-sm">
        <span className="font-semibold">{t('pwa.offline.banner.title')}</span>
        <span className="ml-2 text-xs opacity-80">{t('pwa.offline.banner.description')}</span>
      </div>
    </div>
  );
}
