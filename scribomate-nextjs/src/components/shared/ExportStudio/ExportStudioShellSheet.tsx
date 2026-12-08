/**
 * ExportStudioShellSheet
 *
 * Sheet surface for the ExportStudio "Two Surfaces, Shared Internals" pattern.
 * Mirrors the master-detail navigation logic of `ExportStudioShell` (Page surface)
 * but without the 2-column layout — it's a single vertical flow inside a
 * Vaul bottom sheet on mobile.
 *
 * The shell consumes the same `useExportStudio()` Provider as the Page surface:
 * - `mobileShowDetail` toggles between the card list and the active detail view.
 * - Card taps (`BookAudioCard`/`PDFCard`) call `setActiveView(...)` on the Provider,
 *   which sets `mobileShowDetail = true`. This shell reacts identically to the Page shell.
 *
 * Differences vs. `ExportStudioShell`:
 * - No left-rail / right-pane split — sheet has only the active surface visible.
 * - `<ExportNavigation />` is rendered with `hideToggle` + `forceSimpleMode`, so the
 *   sheet exposes only the Simple-Mode card list (audiobook + PDF) and no toggle.
 * - No AutoInit overlay path — Simple Mode never triggers visual extract.
 */

'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from './ExportStudioContext';
import { ExportNavigation } from './navigation/ExportNavigation';
import { DetailContainer } from './detail/DetailContainer';
import { IllustratedBookLitePipelineProvider } from '@/lib/hooks/illustration/IllustratedBookLitePipelineProvider';

export function ExportStudioShellSheet() {
  const { t } = useTranslation();
  const { isBootstrapping, mobileShowDetail } = useExportStudio();

  if (isBootstrapping) {
    return (
      <div className="flex flex-1 items-center justify-center py-16">
        <div className="flex flex-col items-center">
          <Loader2 className="w-10 h-10 animate-spin text-violet-500 mb-4" />
          <p className="text-text-muted font-light tracking-widest uppercase text-xs">
            {t('exportStudio.loading', 'Loading export studio...')}
          </p>
        </div>
      </div>
    );
  }

  if (mobileShowDetail) {
    // Back-header lives in `ExportStudioBottomSheet` as `<SheetDetailHeader />`
    // OUTSIDE the scroll container — same reason as the card-list headline:
    // a header nested inside the overflow-y-auto scroller is read as
    // scroll-intent by vaul, not as snap-drag.
    return (
      <IllustratedBookLitePipelineProvider>
        <DetailContainer />
      </IllustratedBookLitePipelineProvider>
    );
  }

  // No inner overflow-y-auto here — the parent Drawer.Content's scroll container
  // owns scrolling for the whole sheet. A nested overflow-y-auto would clip the
  // last card and leave a tall cream gap below it (the inner scroller's bottom
  // edge ends well above the sheet's visible bottom).
  //
  // The card-list headline lives in `ExportStudioBottomSheet` as `<SheetCardListHeader />`
  // OUTSIDE the scroll container — otherwise vaul interprets touch-drag on the
  // headline as scroll-intent (because the headline is a descendant of the
  // overflow-y-auto scroller) instead of a snap-up drag.
  return (
    <IllustratedBookLitePipelineProvider>
      <ExportNavigation hideToggle forceSimpleMode />
    </IllustratedBookLitePipelineProvider>
  );
}
