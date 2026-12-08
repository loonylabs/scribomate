'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { MaterialSheet, InkLink } from '@/design-system/atelier';
import { useOfflineGuardedNavigate } from '@/lib/hooks/pwa/useOfflineGuardedNavigate';

export function AtelierEmptyState() {
  const navigate = useOfflineGuardedNavigate();
  const { t } = useTranslation();

  return (
    <MaterialSheet className="mx-auto px-7 py-10 max-w-[480px]" tilt={-0.6} withFold={false}>
      <div className="flex flex-col items-center text-center gap-6">
        <h2
          className="font-serif font-medium text-text-primary"
          style={{ fontSize: 28, lineHeight: 1.05, letterSpacing: '-0.02em' }}
        >
          {t('atelier.empty.title')}
        </h2>
        <p
          className="font-serif italic text-text-secondary"
          style={{ fontSize: 14 }}
        >
          {t('atelier.empty.subtitle')}
        </p>
        <div className="mt-4">
          <InkLink
            size="lg"
            onClick={() => navigate('/mode-type-selection')}
            dataTour="dashboard-book-creator"
          >
            {t('atelier.empty.cta')}
          </InkLink>
        </div>
      </div>
    </MaterialSheet>
  );
}
