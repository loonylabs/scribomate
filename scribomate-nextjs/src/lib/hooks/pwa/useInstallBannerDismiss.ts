'use client';

/**
 * useInstallBannerDismiss — persistent "user said no thanks to the install
 * banner" flag. Dismiss is forever — settings page is the re-find path.
 */

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'pwa-install-dismissed';

export interface UseInstallBannerDismissResult {
  isDismissed: boolean;
  dismiss: () => void;
  reset: () => void;
}

export function useInstallBannerDismiss(): UseInstallBannerDismissResult {
  const [isDismissed, setIsDismissed] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsDismissed(localStorage.getItem(STORAGE_KEY) === '1');
  }, []);

  const dismiss = useCallback(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, '1');
    setIsDismissed(true);
  }, []);

  const reset = useCallback(() => {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(STORAGE_KEY);
    setIsDismissed(false);
  }, []);

  return { isDismissed, dismiss, reset };
}
