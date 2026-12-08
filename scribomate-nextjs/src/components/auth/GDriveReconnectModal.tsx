'use client';

/**
 * GDriveReconnectModal — full-screen popup that appears as soon as an export
 * route reports that Google Drive is not (or no longer) usable (token missing,
 * expired, or lacking the scope). The server emits
 * `errors.gdriveReconnectRequired()` (403 + `X-GDrive-Reconnect` header),
 * `apiFetch` triggers the `gdriveReconnectBus`, and this modal subscribes to
 * it — no individual export caller needs to know anything.
 *
 * Unlike the ForceUpdateModal this one is **dismissible**: the user can pick
 * "Later" (the export then does not start), since exporting is optional.
 *
 * Mounted in AppProviders, next to the ForceUpdateModal, inside the
 * AuthProvider tree (needs `useAuth().signInWithGoogle`).
 */

import { useEffect, useState } from 'react';
import { HardDrive } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { gdriveReconnectBus } from '@/lib/api/gdriveReconnectBus';
import { useAuth } from '@/lib/contexts/AuthContext';
import { Button } from '@/components/design-system/Button';

export function GDriveReconnectModal() {
  const { t } = useTranslation();
  const { signInWithGoogle } = useAuth();
  const [active, setActive] = useState(false);

  useEffect(() => {
    // The bus calls listener(true) on trigger() and listener(false) on reset().
    return gdriveReconnectBus.subscribe(setActive);
  }, []);

  if (!active) return null;

  const handleConnect = () => {
    // The OAuth redirect navigates away — no reset needed, the full reload
    // clears the state anyway. On error the popup stays open.
    void signInWithGoogle();
  };

  const handleLater = () => {
    gdriveReconnectBus.reset();
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="gdrive-reconnect-title"
      aria-describedby="gdrive-reconnect-description"
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="max-w-md w-full bg-panel border border-border rounded-2xl shadow-2xl p-6 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-full bg-accent-violet/10 flex items-center justify-center">
          <HardDrive className="w-6 h-6 text-accent-violet" aria-hidden="true" />
        </div>
        <h2 id="gdrive-reconnect-title" className="text-xl font-bold text-text-primary">
          {t('storage.gdriveExportBlockTitle', 'Google Drive verbinden')}
        </h2>
        <p id="gdrive-reconnect-description" className="text-sm text-text-secondary leading-relaxed">
          {t(
            'storage.gdriveExportBlockBody',
            'Deine Exporte werden in deinem Google Drive gespeichert. Verbinde kurz dein Google-Konto, um diesen Export zu starten.',
          )}
        </p>
        <div className="flex flex-col gap-2 w-full mt-2">
          <Button variant="cta" fullWidth onClick={handleConnect} autoFocus>
            {t('storage.gdriveExportBlockCta', 'Google Drive verbinden')}
          </Button>
          <Button variant="secondary" fullWidth onClick={handleLater}>
            {t('storage.gdriveReconnectLater', 'Später')}
          </Button>
        </div>
      </div>
    </div>
  );
}
