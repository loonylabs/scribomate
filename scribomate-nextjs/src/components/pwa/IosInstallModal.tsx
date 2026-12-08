'use client';

/**
 * IosInstallModal — three-step textual instructions for adding Scribomate
 * to the iOS home screen. No screenshots — the iOS share-sheet UI changes
 * between iOS releases, screenshots rot. Wording in pwa.json.
 */

import React, { useEffect } from 'react';
import { Share, Plus, Check, X } from 'lucide-react';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { cn } from '@/lib/utils';

export interface IosInstallModalProps {
  open: boolean;
  onClose: () => void;
}

export function IosInstallModal({ open, onClose }: IosInstallModalProps) {
  const t = usePwaT();

  // ESC to close.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  const steps: Array<{ icon: React.ElementType; key: string }> = [
    { icon: Share, key: 'step1' },
    { icon: Plus, key: 'step2' },
    { icon: Check, key: 'step3' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-panel border border-border rounded-2xl shadow-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('pwa.install.banner.dismiss')}
          className="absolute top-3 right-3 inline-flex items-center justify-center w-8 h-8 rounded-full text-text-muted hover:text-text-primary hover:bg-highlight-hover transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 id="ios-install-title" className="font-serif italic text-xl text-text-primary mb-2">
          {t('pwa.install.ios.title')}
        </h2>
        <p className="text-sm text-text-secondary mb-5">{t('pwa.install.ios.intro')}</p>

        <ol className="space-y-3 mb-5">
          {steps.map(({ icon: Icon, key }, idx) => (
            <li key={key} className="flex items-start gap-3">
              <span
                className={cn(
                  'flex-shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full',
                  'bg-violet-500/10 text-violet-500',
                )}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="flex-1 text-sm text-text-secondary leading-relaxed pt-1.5">
                <span className="font-bold text-text-primary mr-1.5">{idx + 1}.</span>
                {t(`pwa.install.ios.${key}`)}
              </div>
            </li>
          ))}
        </ol>

        <p className="text-xs text-text-muted mb-5 italic">{t('pwa.install.ios.browserHint')}</p>

        <button
          type="button"
          onClick={onClose}
          className="w-full px-4 py-2.5 rounded-xl bg-text-primary text-panel font-semibold hover:opacity-90 transition-opacity"
        >
          {t('pwa.install.ios.close')}
        </button>
      </div>
    </div>
  );
}
