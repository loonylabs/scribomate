'use client';

/**
 * usePricingOfflineDisabled — gate the /pricing link when the user is
 * offline. Always disables offline regardless of auth-state or cache
 * status: the redirect target is either /credit-packages (wrapped in
 * <OfflineGate>, renders OfflineFallback offline) or /credit-promo
 * (price listing without checkout — meaningless offline). Either way
 * the user cannot meaningfully use the page without a network.
 *
 * Earlier versions probed the redirect target via `useIsRouteCached` and
 * keyed on `useAuth().user`, but auth-state is layout-scoped: on a
 * marketing route (e.g. /blog) the AuthProvider can still be resolving
 * while the link renders, returning `user=null` even though the user is
 * signed in. That race made the link disabled on /dashboard but enabled
 * on /blog, and the enabled click then landed on the OfflineGate page.
 * Reducing the gate to a single `!isOnline` check eliminates that drift.
 */

import { useCallback } from 'react';
import { useOnlineStatus } from './useOnlineStatus';
import { useToast } from '@/lib/hooks/useToast';
import { usePwaT } from '@/lib/i18n/pwaFallback';

interface UsePricingOfflineDisabledResult {
  /** `true` whenever offline. */
  disabled: boolean;
  /**
   * Click interceptor — call this from your onClick handler. Returns
   * `true` when the click was blocked (toast was shown, navigation
   * suppressed), `false` otherwise.
   */
  onClickIfBlocked: (event?: { preventDefault: () => void; stopPropagation: () => void }) => boolean;
}

export function usePricingOfflineDisabled(): UsePricingOfflineDisabledResult {
  const { isOnline } = useOnlineStatus();
  const t = usePwaT();
  const toast = useToast();

  const disabled = !isOnline;

  const onClickIfBlocked = useCallback(
    (event?: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (!disabled) return false;
      event?.preventDefault();
      event?.stopPropagation();
      toast.warning(t('pwa.offline.disabled.pricingUnavailable'));
      return true;
    },
    [disabled, t, toast],
  );

  return { disabled, onClickIfBlocked };
}
