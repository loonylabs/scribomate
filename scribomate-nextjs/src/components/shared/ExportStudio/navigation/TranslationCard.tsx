/**
 * TranslationCard
 *
 * Compact navigation row for the multi-language translation panel.
 * Renders the V22 ExLibris-bookplate row; status stays at 'idle' for
 * now — translation existence/state is fetched lazily inside the detail
 * view, not exposed to the card layer.
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from '../ExportStudioContext';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';

export function TranslationCard() {
  const { t } = useTranslation();
  const { setActiveView } = useExportStudio();
  const plateSubtitle = useExLibrisPlateSubtitle();

  return (
    <ExLibrisRow
      rowId="translation"
      topLabel={t('exportStudio.exlibris.translation.topLabel', 'SPRACHE')}
      plateSubtitle={plateSubtitle}
      eyebrow={t('exportStudio.exlibris.translation.eyebrow', 'Übersetzungen')}
      title={t('exportStudio.exlibris.translation.title', 'Sprachen')}
      sub={t('exportStudio.exlibris.translation.sub', 'Deine Geschichte mehrsprachig')}
      status="idle"
      onClick={() => setActiveView('translation')}
    />
  );
}
