/**
 * ChaptersCard
 *
 * V22 ExLibris composite card for the chapter list. Renders one
 * ExLibrisMiniPlate per chapter inside the sub-body — the plate image is
 * the first moment's `image.imageUrl` if available, otherwise a
 * chapter-number placeholder. Click on a plate selects the chapter +
 * opens the chapters detail view (same behaviour as the legacy list).
 *
 * Per-chapter status:
 *   failed   — audio error
 *   running  — TTS audio generating
 *   ready    — has audio AND has at least one moment image
 *   idle     — anything else
 *
 * Header roll-up: failed → running → ready → idle.
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from '../ExportStudioContext';
import { GDriveImage } from '@/components/shared/GDriveImage';
import {
  ExLibrisRow,
  EXLIBRIS_PALETTE,
} from '@/design-system/atelier/ExLibrisRow';
import { ExLibrisCompositeCard } from '@/design-system/atelier/ExLibrisCompositeCard';
import { ExLibrisMiniPlate } from '@/design-system/atelier/ExLibrisMiniPlate';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type { ChapterData } from '../types';

export function ChaptersCard() {
  const { t } = useTranslation();
  const {
    chapters,
    setActiveView,
    selectChapter,
    illustration,
    enableIllustrations,
  } = useExportStudio();
  const plateSubtitle = useExLibrisPlateSubtitle();

  const topLabel = t('exportStudio.exlibris.chapters.topLabel', 'KAPITEL');
  const eyebrow = t('exportStudio.exlibris.chapters.eyebrow', 'Inhalt');
  const title = t('exportStudio.exlibris.chapters.title', 'Kapitel');

  // First moment image per section — same lookup pattern as VideoCard.
  const firstMomentImage = (sectionId: string): string | null => {
    const sectionData = illustration.illustrationData?.sections?.[sectionId];
    if (!sectionData || !isSectionIllustration(sectionData)) return null;
    const m = sectionData.moments?.find((mm) => !!mm.image?.imageUrl);
    return m?.image?.imageUrl ?? null;
  };

  const chapterStatus = (c: ChapterData, hasImage: boolean): ExLibrisStatus => {
    if (c.audioError) return 'failed';
    if (c.isAudioGenerating) return 'running';
    if (c.hasAudio && (hasImage || !enableIllustrations)) return 'ready';
    return 'idle';
  };

  // ─── Empty state: no chapters yet — show row only ───────────────
  if (chapters.length === 0) {
    return (
      <ExLibrisRow
        rowId="chapters"
        topLabel={topLabel}
        plateSubtitle={plateSubtitle}
        eyebrow={eyebrow}
        title={title}
        sub={t('exportStudio.exlibris.chapters.sub', 'Kapitel deiner Geschichte')}
        status="idle"
        onClick={() => setActiveView('chapters')}
      />
    );
  }

  // ─── Composite layout — one mini-plate per chapter ───────────────
  const decorated = chapters.map((c) => {
    const img = firstMomentImage(c.id);
    return {
      chapter: c,
      imageUrl: img,
      status: chapterStatus(c, !!img),
    };
  });

  const readyCount = decorated.filter((d) => d.status === 'ready').length;
  const anyFailed = decorated.some((d) => d.status === 'failed');
  const anyRunning = decorated.some((d) => d.status === 'running');
  const allReady = readyCount === decorated.length;

  const headerStatus: ExLibrisStatus = (() => {
    if (anyFailed) return 'failed';
    if (anyRunning) return 'running';
    if (allReady) return 'ready';
    return 'idle';
  })();

  const headerSub = (() => {
    if (allReady) return t('exportStudio.exlibris.chapters.subReady', 'Alle Kapitel bereit');
    return t('exportStudio.exlibris.chapters.subProgress', '{{done}} / {{total}} mit Bild & Audio', {
      done: readyCount,
      total: decorated.length,
    });
  })();

  const ink = EXLIBRIS_PALETTE.chapters.ink;

  return (
    <ExLibrisCompositeCard
      rowId="chapters"
      topLabel={topLabel}
      plateSubtitle={plateSubtitle}
      eyebrow={eyebrow}
      title={title}
      sub={headerSub}
      status={headerStatus}
      onClick={() => setActiveView('chapters')}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(60px, 1fr))',
          gap: '10px 8px',
          justifyItems: 'center',
        }}
      >
        {decorated.map(({ chapter, imageUrl, status }) => {
          const num = chapter.index + 1;
          const image = imageUrl ? (
            <GDriveImage
              src={imageUrl}
              alt={chapter.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : null;
          return (
            <ExLibrisMiniPlate
              key={chapter.id}
              ink={ink}
              topLabel=""
              subtitle={String(num)}
              status={status}
              image={image}
              placeholderLetter={String(num)}
              tilt={num % 2 === 1 ? 'left' : 'right'}
              caption={chapter.name}
              title={chapter.name}
              onClick={() => {
                selectChapter(chapter.id);
                setActiveView('chapters');
              }}
            />
          );
        })}
      </div>
    </ExLibrisCompositeCard>
  );
}
