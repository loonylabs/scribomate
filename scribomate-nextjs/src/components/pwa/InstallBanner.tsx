'use client';

/**
 * InstallBanner — appears at the top of the dashboard once the user has
 * visited at least twice and hasn't dismissed it. Click triggers the
 * native install prompt (Android) or opens the IosInstallModal (iOS-Safari).
 *
 * Visibility rules:
 *   - hidden if app is already installed (display-mode: standalone)
 *   - hidden if user dismissed (localStorage `pwa-install-dismissed = '1'`)
 *   - hidden if platform doesn't support installation (e.g. iOS Chrome)
 *   - hidden if `useSessionCount()` is still on first session
 */

import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useInstallPrompt } from '@/lib/hooks/pwa/useInstallPrompt';
import { useSessionCount } from '@/lib/hooks/pwa/useSessionCount';
import { useInstallBannerDismiss } from '@/lib/hooks/pwa/useInstallBannerDismiss';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { IosInstallModal } from './IosInstallModal';

export function InstallBanner() {
  const t = usePwaT();
  const { canInstall, isInstalled, promptInstall } = useInstallPrompt();
  const { isDismissed, dismiss } = useInstallBannerDismiss();
  const sessionCount = useSessionCount();
  const [showIosModal, setShowIosModal] = useState(false);

  const shouldShow = !isInstalled && !isDismissed && canInstall && sessionCount >= 2;

  if (!shouldShow) {
    return showIosModal ? (
      <IosInstallModal open={showIosModal} onClose={() => setShowIosModal(false)} />
    ) : null;
  }

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'manual-required') {
      setShowIosModal(true);
    }
    // 'accepted' / 'dismissed' / 'unavailable': nothing to do; useInstallPrompt
    // flips isInstalled when 'appinstalled' event fires.
  };

  return (
    <>
      <div
        role="status"
        className={cn(
          'flex items-center gap-3 px-4 py-3 bg-violet-500/5 border-b border-violet-500/20',
          'text-text-primary',
        )}
      >
        <Download className="w-5 h-5 text-violet-500 shrink-0" />
        <p className="flex-1 text-sm font-medium">{t('pwa.install.banner.title')}</p>
        <button
          type="button"
          onClick={handleInstall}
          className="px-3 py-1.5 rounded-lg bg-violet-500 text-white text-xs font-bold tracking-wider uppercase hover:bg-violet-600 transition-colors"
        >
          {t('pwa.install.banner.action')}
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('pwa.install.banner.dismiss')}
          className="inline-flex items-center justify-center w-8 h-8 rounded-full text-text-muted hover:text-text-primary hover:bg-highlight-hover transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <IosInstallModal open={showIosModal} onClose={() => setShowIosModal(false)} />
    </>
  );
}
