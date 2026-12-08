/**
 * EPUBCard
 *
 * Compact navigation row for EPUB export. Renders the V22 ExLibris-
 * bookplate row; status maps from `epubExport.status` (pending/processing
 * → running, completed+url → ready, completed without url → idle with
 * "re-export" hint, error → failed).
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from '../ExportStudioContext';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';

export function EPUBCard() {
  const { t } = useTranslation();
  const { setActiveView, epubExport } = useExportStudio();
  const { status: jobStatus, downloadUrl, errorMessage } = epubExport;
  const plateSubtitle = useExLibrisPlateSubtitle();

  const isRunning = jobStatus === 'pending' || jobStatus === 'processing';
  const isReady = jobStatus === 'completed' && !!downloadUrl;
  const isExpired = jobStatus === 'completed' && !downloadUrl;
  const isFailed = jobStatus === 'error';

  const status: ExLibrisStatus = (() => {
    if (isFailed) return 'failed';
    if (isRunning) return 'running';
    if (isReady) return 'ready';
    return 'idle';
  })();

  const sub = (() => {
    if (isRunning) return t('exportStudio.exlibris.epub.subRunning', 'EPUB wird erstellt…');
    if (isReady) return t('exportStudio.exlibris.epub.subReady', 'Bereit zum Download');
    if (isExpired) return t('exportStudio.exlibris.epub.subExpired', 'Neu exportieren (Link abgelaufen)');
    return t('exportStudio.exlibris.epub.sub', 'Für Kindle & iBooks');
  })();

  return (
    <ExLibrisRow
      rowId="epub"
      topLabel={t('exportStudio.exlibris.epub.topLabel', 'E-BOOK')}
      plateSubtitle={plateSubtitle}
      eyebrow={t('exportStudio.exlibris.epub.eyebrow', 'Reader-Format')}
      title={t('exportStudio.exlibris.epub.title', 'EPUB')}
      sub={sub}
      status={status}
      onClick={() => setActiveView('epub')}
      title_attr={isFailed ? errorMessage || t('export.error', 'Error') : undefined}
    />
  );
}
