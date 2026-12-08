/**
 * ExportNavigation Component
 *
 * Left navigation panel with compact cards for:
 * - Settings (Style + Voice)
 * - PDF Export
 * - Characters
 * - Chapters
 * - Book Audio
 *
 * Surface variations:
 * - Page surface (default): renders the SimpleModeToggle and follows the Provider's `simpleMode` state.
 * - Sheet surface: passes `hideToggle` + `forceSimpleMode` so the mobile bottom sheet shows
 *   only the Simple-Mode card list, without exposing the Advanced toggle.
 *
 * It also carries the AI transparency notice (Art. 50 AI Act). This is the one
 * place where every output type meets — PDF, EPUB, audio, illustration, video —
 * in both modes and on both surfaces, so one notice here reaches anyone who
 * exports anything. Guarded by
 * tests/unit/components/ExportStudio/AiDisclosure.test.tsx.
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { SettingsCard } from './SettingsCard';
import { PDFCard } from './PDFCard';
import { CharactersCard } from './CharactersCard';
import { ChaptersCard } from './ChaptersCard';
import { BookAudioCard } from './BookAudioCard';
import { VideoCard } from './VideoCard';
import { TranslationCard } from './TranslationCard';
import { EPUBCard } from './EPUBCard';
import { SimpleModeToggle } from './SimpleModeToggle';
import { IllustratedBookLiteCard } from './IllustratedBookLiteCard';
import { AdventureCard } from './AdventureCard';
import { useExportStudio } from '../ExportStudioContext';
import { useUserRole } from '@/lib/hooks/useUserRole';

export interface ExportNavigationProps {
  /** Hide the Simple/Advanced toggle. Used by the mobile sheet surface. */
  hideToggle?: boolean;
  /** Force Simple-Mode rendering regardless of Provider state. Used by the mobile sheet surface. */
  forceSimpleMode?: boolean;
}

export function ExportNavigation({ hideToggle = false, forceSimpleMode = false }: ExportNavigationProps = {}) {
  const { t } = useTranslation();
  const { enableIllustrations, simpleMode } = useExportStudio();
  const effectiveSimpleMode = forceSimpleMode ? true : simpleMode;
  // Adventure Mode is admin-only while the feature is stabilising. This hides
  // the only UI entry point (Simple-tab card, both desktop page + mobile sheet).
  // Server-side guards (game route layout + prep/build initiate) enforce the
  // same gate as defense-in-depth.
  const { isAdmin } = useUserRole();

  return (
    <div className="flex flex-col gap-3 p-3">
      {!hideToggle && <SimpleModeToggle />}

      {effectiveSimpleMode ? (
        <>
          <IllustratedBookLiteCard />
          <BookAudioCard />
          <PDFCard />
          {isAdmin && <AdventureCard />}
        </>
      ) : (
        <>
          <SettingsCard />
          {enableIllustrations && <CharactersCard />}
          <ChaptersCard />
          <VideoCard />
          <BookAudioCard />
          <PDFCard />
          <EPUBCard />
          <TranslationCard />
        </>
      )}

      {/* Art. 50 AI Act. The fallback is the German sentence itself, so a
          missing translation key still discloses. */}
      <p className="flex items-start gap-2 px-1 pt-2 text-[11px] leading-snug text-text-muted">
        <Sparkles className="w-3 h-3 mt-[2px] shrink-0" aria-hidden="true" />
        <span>
          {t(
            'exportStudio.aiDisclosure',
            'Texte, Bilder, Audio und Video aus Scribomate entstehen mit Hilfe von KI.',
          )}
        </span>
      </p>
    </div>
  );
}
