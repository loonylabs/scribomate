'use client';

/**
 * ForceUpdateModal — full-screen block when the server signals that the
 * running client version is too old (X-Min-Client-Version header > APP_VERSION).
 *
 * Unlike the soft AppUpdateBanner there is NO dismiss here — only
 * "Aktualisieren" ("update") → SKIP_WAITING + reload. Used when a deploy
 * contains breaking changes (API shape change, IDB schema break, etc.) and
 * old client code would otherwise crash.
 *
 * Mount point: AppProviders, as high in the tree as possible so the modal can
 * render above everything.
 */

import { AlertCircle } from 'lucide-react';
import { useForceUpdate } from '@/lib/contexts/ForceUpdateContext';
import { useServiceWorkerUpdate } from '@/lib/hooks/pwa/useServiceWorkerUpdate';
import { usePwaT } from '@/lib/i18n/pwaFallback';

export function ForceUpdateModal() {
  const t = usePwaT();
  const { required } = useForceUpdate();
  const { applyUpdate } = useServiceWorkerUpdate();

  if (!required) return null;

  const handleReload = () => {
    // If a new SW is stuck in the "waiting" state: SKIP_WAITING → controllerchange
    // triggers the reload. Otherwise applyUpdate falls back to window.location.reload().
    applyUpdate();
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="force-update-title"
      aria-describedby="force-update-description"
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="max-w-md w-full bg-panel border border-border rounded-2xl shadow-2xl p-6 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-full bg-mint-500/10 flex items-center justify-center">
          <AlertCircle className="w-6 h-6 text-mint-600 dark:text-mint-400" />
        </div>
        <h2 id="force-update-title" className="text-xl font-bold text-text-primary">
          {t('pwa.update.modal.title')}
        </h2>
        <p id="force-update-description" className="text-sm text-text-secondary leading-relaxed">
          {t('pwa.update.modal.description')}
        </p>
        <button
          type="button"
          onClick={handleReload}
          autoFocus
          className="w-full mt-2 px-4 py-3 rounded-lg bg-mint-500 text-white text-sm font-bold tracking-wide uppercase hover:bg-mint-600 transition-colors"
        >
          {t('pwa.update.modal.cta')}
        </button>
      </div>
    </div>
  );
}
