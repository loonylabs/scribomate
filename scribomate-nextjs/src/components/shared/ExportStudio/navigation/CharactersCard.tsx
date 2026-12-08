/**
 * CharactersCard
 *
 * Compact navigation card for the Characters view. Renders the V22
 * ExLibris pattern:
 * - Empty / not-started / loading states → single ExLibrisRow with the
 *   appropriate status + sub line.
 * - Characters present → ExLibrisCompositeCard with a grid of
 *   ExLibrisMiniPlates (one per character, image inside the plate
 *   window, per-plate status stamp).
 *
 * Header status is the roll-up across characters:
 *   failed → running → ready → idle
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from '../ExportStudioContext';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { ExLibrisRow, EXLIBRIS_PALETTE } from '@/design-system/atelier/ExLibrisRow';
import { ExLibrisCompositeCard } from '@/design-system/atelier/ExLibrisCompositeCard';
import { ExLibrisMiniPlate } from '@/design-system/atelier/ExLibrisMiniPlate';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';
import type { CharacterData } from '../types';

function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? full;
}

function characterStatus(c: CharacterData): ExLibrisStatus {
  if (c.error) return 'failed';
  if (c.isGenerating) return 'running';
  if (c.hasImage) return 'ready';
  return 'idle';
}

export function CharactersCard() {
  const { t } = useTranslation();
  const { characters, stats, setActiveView, illustration } = useExportStudio();
  const plateSubtitle = useExLibrisPlateSubtitle();

  const topLabel = t('exportStudio.exlibris.characters.topLabel', 'PERSONAE');
  const eyebrow = t('exportStudio.exlibris.characters.eyebrow', 'Ensemble');
  const title = t('exportStudio.exlibris.characters.title', 'Figuren');

  // ─── State 1: not started — invite the user to start the flow ─────
  if (!illustration.isStarted && !illustration.isStarting) {
    return (
      <ExLibrisRow
        rowId="characters"
        topLabel={topLabel}
        plateSubtitle={plateSubtitle}
        eyebrow={eyebrow}
        title={title}
        sub={t('exportStudio.exlibris.characters.subNotStarted', 'Klicken, um zu starten')}
        status="idle"
        onClick={() => illustration.startIllustrationFlow()}
      />
    );
  }

  // ─── State 2: starting / loading book ─────────────────────────────
  if (illustration.isStarting || illustration.isLoadingBook) {
    return (
      <ExLibrisRow
        rowId="characters"
        topLabel={topLabel}
        plateSubtitle={plateSubtitle}
        eyebrow={eyebrow}
        title={title}
        sub={t('exportStudio.exlibris.characters.subAnalyzing', 'Geschichte wird analysiert…')}
        status="running"
      />
    );
  }

  // ─── State 3: started but no characters yet (protagonist extraction) ─
  if (characters.length === 0) {
    const sub = illustration.isExtractingProtagonist
      ? t('exportStudio.exlibris.characters.subExtracting', 'Hauptfigur wird erkannt…')
      : t('exportStudio.exlibris.characters.subEmpty', 'Klicken, um Figuren zu illustrieren');
    const status: ExLibrisStatus = illustration.isExtractingProtagonist ? 'running' : 'idle';
    return (
      <ExLibrisRow
        rowId="characters"
        topLabel={topLabel}
        plateSubtitle={plateSubtitle}
        eyebrow={eyebrow}
        title={title}
        sub={sub}
        status={status}
        onClick={() => setActiveView('characters')}
      />
    );
  }

  // ─── State 4: characters present — composite layout with mini plates ─
  const anyFailed = characters.some((c) => !!c.error);
  const anyGenerating = characters.some((c) => c.isGenerating);
  const allReady = characters.every((c) => c.hasImage);

  const headerStatus: ExLibrisStatus = (() => {
    if (anyFailed) return 'failed';
    if (anyGenerating) return 'running';
    if (allReady) return 'ready';
    return 'idle';
  })();

  const headerSub = (() => {
    if (anyFailed) return t('export.error', 'Error');
    if (anyGenerating || !allReady) {
      return t('exportStudio.exlibris.characters.subRunning', '{{done}} / {{total}} illustriert', {
        done: stats.charactersWithImages,
        total: stats.totalCharacters,
      });
    }
    return t('exportStudio.exlibris.characters.subReady', 'Alle Figuren bereit');
  })();

  const ink = EXLIBRIS_PALETTE.characters.ink;

  return (
    <ExLibrisCompositeCard
      rowId="characters"
      topLabel={topLabel}
      plateSubtitle={plateSubtitle}
      eyebrow={eyebrow}
      title={title}
      sub={headerSub}
      status={headerStatus}
      onClick={() => setActiveView('characters')}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(60px, 1fr))',
          gap: '10px 8px',
          justifyItems: 'center',
        }}
      >
        {characters.map((c, i) => {
          const status = characterStatus(c);
          const image = c.hasImage && c.imageUrl ? (
            <GDriveImage
              src={c.imageUrl}
              alt={c.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : null;
          return (
            <ExLibrisMiniPlate
              key={c.id}
              ink={ink}
              topLabel=""
              subtitle={firstName(c.name)}
              status={status}
              image={image}
              placeholderLetter={firstName(c.name).charAt(0).toUpperCase()}
              tilt={i % 2 === 0 ? 'left' : 'right'}
              caption={firstName(c.name)}
              title={c.name}
              onClick={() => setActiveView('characters')}
            />
          );
        })}
      </div>
    </ExLibrisCompositeCard>
  );
}
