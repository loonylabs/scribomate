'use client';

/**
 * InstallSettingsButton — re-find path for users who dismissed the install
 * banner. Lives in Settings → "App installieren". Click → same flow as the
 * banner. When already installed or platform doesn't support, shows a
 * disabled state with the appropriate hint.
 */

import React, { useState } from 'react';
import { Download, Check, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useInstallPrompt } from '@/lib/hooks/pwa/useInstallPrompt';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { IosInstallModal } from './IosInstallModal';

export function InstallSettingsButton() {
  const t = usePwaT();
  const { canInstall, isInstalled, platform, promptInstall } = useInstallPrompt();
  const [showIosModal, setShowIosModal] = useState(false);

  const handleClick = async () => {
    const outcome = await promptInstall();
    if (outcome === 'manual-required') {
      setShowIosModal(true);
    }
  };

  // Four render states. 'notReady' is the "browser supports install in
  // principle but the prompt isn't available yet" state — happens in dev
  // (no SW, prompt never fires) or before Chrome's engagement criteria
  // are met. 'unsupported' is reserved for truly unsupported platforms
  // (iOS Chrome/Firefox — Apple's WebKit restriction).
  const state: 'installed' | 'installable' | 'notReady' | 'unsupported' = isInstalled
    ? 'installed'
    : canInstall
      ? 'installable'
      : platform === 'other'
        ? 'unsupported'
        : 'notReady';

  const StateIcon =
    state === 'installed'
      ? Check
      : state === 'installable'
        ? Download
        : AlertCircle;

  return (
    <>
      <button
        type="button"
        onClick={state === 'installable' ? handleClick : undefined}
        disabled={state !== 'installable'}
        className={cn(
          'group flex items-start gap-4 p-5 rounded-2xl border text-left transition-all w-full',
          state === 'installable'
            ? 'border-border bg-panel hover:bg-highlight-hover hover:border-violet-500/30'
            : 'border-border bg-panel/50 opacity-70 cursor-not-allowed',
        )}
      >
        <div
          className={cn(
            'flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center',
            state === 'installed'
              ? 'bg-mint-500/15 text-mint-600'
              : state === 'installable'
                ? 'bg-violet-500/15 text-violet-500'
                : 'bg-highlight text-text-muted',
          )}
        >
          <StateIcon className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-text-primary mb-1">
            {state === 'installed'
              ? t('pwa.install.settingsButton.alreadyInstalled')
              : t('pwa.install.settingsButton.title')}
          </div>
          <div className="text-xs text-text-muted leading-relaxed">
            {state === 'unsupported'
              ? t('pwa.install.settingsButton.notSupported')
              : state === 'notReady'
                ? t('pwa.install.settingsButton.notReady')
                : t('pwa.install.settingsButton.description')}
          </div>
        </div>
      </button>

      <IosInstallModal open={showIosModal} onClose={() => setShowIosModal(false)} />
    </>
  );
}
