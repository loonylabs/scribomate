'use client';

/**
 * MiraWelcomeSheet — first-visit welcome with explicit grant button.
 *
 * Shown when `state.isFirstVisit === true && state.deckCount === 0`.
 * User clicks "Karten erhalten ›" → rpc_mira_grant_starter_pack → reveal
 * animation of all 15 starter cards → caller refetches state.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { MaterialSheet, AtelierEyebrow, InkLink } from '@/design-system/atelier';
import { useMiraStarterGrant } from '@/lib/hooks/mira/useMiraStarterGrant';

interface MiraWelcomeSheetProps {
  onGranted?: () => void;
}

export function MiraWelcomeSheet({ onGranted }: MiraWelcomeSheetProps) {
  const { t } = useTranslation();
  const { grant, isGranting, error } = useMiraStarterGrant();

  const handleGrant = async () => {
    const result = await grant();
    if (result?.success) {
      onGranted?.();
    }
  };

  return (
    <div className="mx-auto max-w-[480px] px-5 mt-8">
      <MaterialSheet className="px-7 py-8 text-center">
        <AtelierEyebrow className="mb-3">{t('miraCards.welcome.eyebrow')}</AtelierEyebrow>
        <h1
          className="font-serif font-medium text-text-primary"
          style={{ fontSize: 28, lineHeight: 1.1 }}
        >
          {t('miraCards.welcome.title')}
        </h1>
        <p className="font-serif italic text-text-secondary mt-3" style={{ fontSize: 14 }}>
          {t('miraCards.welcome.subtitle')}
        </p>
        <div className="mt-6 flex justify-center">
          <InkLink size="lg" onClick={handleGrant}>
            {isGranting ? t('miraCards.welcome.granting') : t('miraCards.welcome.cta')}
          </InkLink>
        </div>
        {error && (
          <p className="text-sm text-burgundy mt-3">{t('miraCards.errors.loadFailed')}</p>
        )}
      </MaterialSheet>
    </div>
  );
}
