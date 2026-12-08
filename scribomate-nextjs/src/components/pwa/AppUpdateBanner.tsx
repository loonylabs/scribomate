'use client';

/**
 * AppUpdateBanner — top-bar banner shown when a new SW version is ready
 * to take over. Click "Aktualisieren" → instant reload with new version.
 *
 * Pattern matches OfflineBanner and ReconnectGDriveBanner for visual
 * consistency. Mount once in AppProviders.
 */

import React from 'react';
import { Sparkles } from 'lucide-react';
import { useServiceWorkerUpdate } from '@/lib/hooks/pwa/useServiceWorkerUpdate';
import { usePwaT } from '@/lib/i18n/pwaFallback';

export function AppUpdateBanner() {
  const t = usePwaT();
  const { updateReady, applyUpdate } = useServiceWorkerUpdate();

  if (!updateReady) return null;

  return (
    <div
      role="status"
      className="flex items-center gap-3 px-4 py-2 bg-mint-500/10 border-b border-mint-500/30 text-mint-700 dark:text-mint-300"
    >
      <Sparkles className="w-4 h-4 shrink-0" />
      <p className="flex-1 text-sm font-semibold">{t('pwa.update.banner.title')}</p>
      <button
        type="button"
        onClick={applyUpdate}
        className="px-3 py-1.5 rounded-lg bg-mint-500 text-white text-xs font-bold tracking-wider uppercase hover:bg-mint-600 transition-colors"
      >
        {t('pwa.update.banner.action')}
      </button>
    </div>
  );
}
