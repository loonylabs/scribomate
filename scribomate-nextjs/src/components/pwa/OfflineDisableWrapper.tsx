'use client';

/**
 * OfflineDisableWrapper — wraps a button-like child and adds offline-gating.
 *
 * When offline:
 *   - aria-disabled=true (screenreaders + visual cue via opacity)
 *   - title set to a tooltip message
 *   - onClick intercepted: opens a toast instead of firing the wrapped click
 *
 * The wrapper does NOT set `disabled` on the child directly (that would
 * prevent the click intercept) — it adds an overlay capturing the click
 * when offline. Native `disabled` semantics are still communicated via
 * aria-disabled + tabIndex=-1 on the wrapper. This keeps the wrapper
 * compatible with arbitrary children (button, anchor, div-as-button).
 *
 * Modes:
 *   - 'navigation' — for links/buttons that route to other pages
 *   - 'mutation'   — for write-actions (save, delete, send, …)
 *   - 'bookNotDownloaded' — special case: book-card "Next" when book is
 *     not downloaded yet (tooltip explains the workaround)
 */

import React, { useCallback } from 'react';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { showGlobalToast } from '@/lib/contexts/ToastContext';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { cn } from '@/lib/utils/cn';

export type OfflineDisableMode = 'navigation' | 'mutation' | 'bookNotDownloaded';

interface OfflineDisableWrapperProps {
  /** What kind of action is being gated (drives tooltip + toast text). */
  mode: OfflineDisableMode;
  /**
   * Force the disabled state independent of the online check. Useful for the
   * book-card case where we want to disable based on
   * `!isOnline && !isDownloaded`, not just `!isOnline`.
   */
  forceDisabled?: boolean;
  /** Extra className on the wrapping element. */
  className?: string;
  /** Child must be a single element (button/a/div). */
  children: React.ReactElement;
}

let lastToastAt = 0;
const TOAST_THROTTLE_MS = 8_000;

const TOOLTIP_KEY: Record<OfflineDisableMode, string> = {
  navigation: 'pwa.offline.disabled.navigation',
  mutation: 'pwa.offline.disabled.mutation',
  bookNotDownloaded: 'pwa.offline.disabled.bookNotDownloaded',
};

const TOAST_KEY: Record<OfflineDisableMode, string> = {
  navigation: 'pwa.offline.toast.navigationBlocked',
  mutation: 'pwa.offline.toast.mutationBlocked',
  bookNotDownloaded: 'pwa.offline.disabled.bookNotDownloaded',
};

export function OfflineDisableWrapper({
  mode,
  forceDisabled,
  className,
  children,
}: OfflineDisableWrapperProps) {
  const t = usePwaT();
  const { isOnline } = useOnlineStatus();
  const disabled = forceDisabled ?? !isOnline;

  const onOverlayClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastToastAt < TOAST_THROTTLE_MS) return;
      lastToastAt = now;
      showGlobalToast({
        type: 'warning',
        message: t(TOAST_KEY[mode]),
        duration: 5000,
      });
    },
    [mode, t],
  );

  if (!disabled) {
    return <>{children}</>;
  }

  const tooltip = t(TOOLTIP_KEY[mode]);

  return (
    <span
      className={cn('relative inline-block', className)}
      aria-disabled="true"
      title={tooltip}
    >
      {React.cloneElement(children, {
        'aria-disabled': true,
        tabIndex: -1,
        className: cn(
          (children.props as { className?: string }).className,
          'opacity-50 pointer-events-none',
        ),
      } as React.HTMLAttributes<HTMLElement>)}
      <span
        className="absolute inset-0 cursor-not-allowed pointer-events-auto"
        onClick={onOverlayClick}
        aria-hidden="true"
      />
    </span>
  );
}
