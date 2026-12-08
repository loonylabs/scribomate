/**
 * BookAudioCard
 *
 * Compact navigation row for full-book audio export. Renders the V22
 * ExLibris-bookplate row; status drives the bookplate stamp and the sub
 * line switches between "X / Y Kapitel" (X / Y chapters, running) and
 * "Bereit zum Anhören" (ready to listen) / default.
 */

'use client';

import React from 'react';
import { useExportStudio } from '../ExportStudioContext';
import { useTranslation } from 'react-i18next';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';

export function BookAudioCard() {
  const { t } = useTranslation();
  const { bookAudio, setActiveView, stats } = useExportStudio();
  const plateSubtitle = useExLibrisPlateSubtitle();

  const {
    jobStatus,
    error,
    existingExport,
    isCheckingAvailability,
    isLoadingHistory,
  } = bookAudio;

  const isProcessing = jobStatus?.status === 'PENDING' || jobStatus?.status === 'PROCESSING';
  const hasError = !!error || jobStatus?.status === 'ERROR';
  const hasExistingAudio = !!existingExport?.job?.fileUrl;
  const isLoading = isCheckingAvailability || isLoadingHistory;

  const status: ExLibrisStatus = (() => {
    if (hasError) return 'failed';
    if (isProcessing) return 'running';
    if (hasExistingAudio) return 'ready';
    return 'idle';
  })();

  const sub = (() => {
    if (isProcessing) {
      return t('exportStudio.exlibris.audio.subRunning', '{{done}} / {{total}} Kapitel', {
        done: stats.chaptersWithAudio,
        total: stats.totalChapters,
      });
    }
    if (hasExistingAudio) return t('exportStudio.exlibris.audio.subReady', 'Bereit zum Anhören');
    if (isLoading) return t('exportStudio.exlibris.audio.subChecking', 'Wird geprüft…');
    return t('exportStudio.exlibris.audio.sub', 'Hörbuch deiner Geschichte');
  })();

  return (
    <ExLibrisRow
      rowId="audio"
      topLabel={t('exportStudio.exlibris.audio.topLabel', 'HÖRBUCH')}
      plateSubtitle={plateSubtitle}
      eyebrow={t('exportStudio.exlibris.audio.eyebrow', 'Vorlesen lassen')}
      title={t('export.bookAudio', 'Hörbuch')}
      sub={sub}
      status={status}
      onClick={() => setActiveView('book-audio')}
      title_attr={hasError ? error || t('export.error', 'Error') : undefined}
    />
  );
}
