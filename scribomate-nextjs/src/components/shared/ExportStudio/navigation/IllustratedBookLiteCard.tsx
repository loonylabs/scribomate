/**
 * IllustratedBookLiteCard
 *
 * Compact navigation row for the One-Click "Illustriertes Buch (Lite)"
 * flow. Renders the V22 ExLibris-bookplate row — pipeline status drives
 * the rubber-stamp label on the bookplate.
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from '../ExportStudioContext';
import { useIllustratedBookLitePipelineContext } from '@/lib/hooks/illustration/IllustratedBookLitePipelineProvider';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';

export function IllustratedBookLiteCard() {
  const { t } = useTranslation();
  const { setActiveView } = useExportStudio();
  const pipeline = useIllustratedBookLitePipelineContext();
  const plateSubtitle = useExLibrisPlateSubtitle();

  const status: ExLibrisStatus = (() => {
    if (pipeline.isFailed) return 'failed';
    if (pipeline.status === 'pending' || pipeline.status === 'running') return 'running';
    if (pipeline.isCompleted) return 'ready';
    return 'idle';
  })();

  return (
    <ExLibrisRow
      rowId="lite"
      topLabel={t('exportStudio.exlibris.lite.topLabel', 'LITE')}
      plateSubtitle={plateSubtitle}
      eyebrow={t('exportStudio.exlibris.lite.eyebrow', 'Erinnerungsstück')}
      title={t('exportStudio.lite.cardTitle', 'Illustriertes Buch (Lite)')}
      sub={t('exportStudio.exlibris.lite.sub', '1-Klick · Cover + Innenseiten')}
      status={status}
      onClick={() => setActiveView('illustrated-book-lite')}
      title_attr={pipeline.error ?? undefined}
    />
  );
}
