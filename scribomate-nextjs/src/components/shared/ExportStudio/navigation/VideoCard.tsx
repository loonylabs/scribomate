/**
 * VideoCard
 *
 * Compact navigation row for video preview. Renders the V22 ExLibris-
 * bookplate row; status flips to 'ready' once every section has both a
 * moment image and audio (required to render a video).
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from '../ExportStudioContext';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';

export function VideoCard() {
  const { t } = useTranslation();
  const { setActiveView, chapters, illustration } = useExportStudio();
  const plateSubtitle = useExLibrisPlateSubtitle();

  const hasMomentImage = (sectionId: string): boolean => {
    const sectionData = illustration.illustrationData?.sections?.[sectionId];
    if (!sectionData || !isSectionIllustration(sectionData)) return false;
    return !!sectionData.moments?.some((m) => m.image?.imageUrl);
  };

  const readySections = chapters.filter(
    (ch) => ch.hasAudio && ch.audioMediaRef && hasMomentImage(ch.id),
  ).length;
  const totalSections = chapters.length;
  const allReady = totalSections > 0 && readySections === totalSections;

  const status: ExLibrisStatus = allReady ? 'ready' : 'idle';

  const sub = (() => {
    if (allReady) return t('exportStudio.exlibris.video.subReady', 'Alle Sektionen bereit');
    if (readySections > 0) {
      return t('exportStudio.exlibris.video.subPartial', '{{done}} / {{total}} Sektionen bereit', {
        done: readySections,
        total: totalSections,
      });
    }
    return t('exportStudio.exlibris.video.sub', 'Aus deiner Geschichte');
  })();

  return (
    <ExLibrisRow
      rowId="video"
      topLabel={t('exportStudio.exlibris.video.topLabel', 'VIDEO')}
      plateSubtitle={plateSubtitle}
      eyebrow={t('exportStudio.exlibris.video.eyebrow', 'Bewegtbild')}
      title={t('exportStudio.exlibris.video.title', 'Video')}
      sub={sub}
      status={status}
      onClick={() => setActiveView('video')}
    />
  );
}
