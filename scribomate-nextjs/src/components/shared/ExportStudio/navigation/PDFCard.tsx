/**
 * PDFCard
 *
 * Compact navigation row for PDF export. Renders the V22 ExLibris-
 * bookplate row; sub line switches to "Inhalt aktualisiert" when the
 * book changed since the last export.
 */

'use client';

import React from 'react';
import { useExportStudio } from '../ExportStudioContext';
import { useTranslation } from 'react-i18next';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';

export function PDFCard() {
  const { t } = useTranslation();
  const { pdfExport, setActiveView } = useExportStudio();
  const plateSubtitle = useExLibrisPlateSubtitle();

  const {
    jobStatus,
    isLoading,
    error,
    exists,
    contentChanged,
    isChecking,
  } = pdfExport;

  const isProcessing = jobStatus?.status === 'PENDING' || jobStatus?.status === 'PROCESSING';
  const hasError = !!error || jobStatus?.status === 'ERROR';
  const checking = isChecking || isLoading;

  const status: ExLibrisStatus = (() => {
    if (hasError) return 'failed';
    if (isProcessing) return 'running';
    if (exists && contentChanged) return 'new';
    if (exists) return 'ready';
    return 'idle';
  })();

  const sub = (() => {
    if (isProcessing) return t('exportStudio.exlibris.pdf.subRunning', 'PDF wird erstellt…');
    if (exists && contentChanged) return t('exportStudio.exlibris.pdf.subRefresh', 'Inhalt aktualisiert');
    if (exists) return t('exportStudio.exlibris.pdf.subReady', 'Druckfertige Vorlage');
    if (checking) return t('exportStudio.exlibris.pdf.subChecking', 'Wird geprüft…');
    return t('exportStudio.exlibris.pdf.sub', 'Druckfertige Vorlage');
  })();

  return (
    <ExLibrisRow
      rowId="pdf"
      topLabel={t('exportStudio.exlibris.pdf.topLabel', 'PDF')}
      plateSubtitle={plateSubtitle}
      eyebrow={t('exportStudio.exlibris.pdf.eyebrow', 'Zum Drucken')}
      title={t('export.pdf', 'PDF')}
      sub={sub}
      status={status}
      onClick={() => setActiveView('pdf')}
      title_attr={hasError ? error || t('export.error', 'Error') : undefined}
    />
  );
}
