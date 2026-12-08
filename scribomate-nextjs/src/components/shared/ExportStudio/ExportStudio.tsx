/**
 * ExportStudio Component
 *
 * Main container for the Export Studio (F2.2 design).
 * Master-Detail layout with compact card navigation on the left
 * and detail views on the right.
 */

'use client';

import React from 'react';
import { CloudOff, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ExportStudioProvider, useExportStudio } from './ExportStudioContext';
import { ExportNavigation } from './navigation/ExportNavigation';
import { DetailContainer } from './detail/DetailContainer';
import { MobileBackHeader } from './shared/MobileBackHeader';
import { AutoInitOverlay } from './AutoInitOverlay';
import { IllustratedBookLitePipelineProvider } from '@/lib/hooks/illustration/IllustratedBookLitePipelineProvider';
import { useSidepanelCollapse } from '@/components/layout/UnifiedSidepanel/UnifiedSidepanel';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import type { ExportStudioProps } from './types';

function ExportStudioShell({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const tPwa = usePwaT();
  const { isOnline } = useOnlineStatus();
  const {
    isBootstrapping,
    mobileShowDetail,
    exitDetail,
    mobileBackOverride,
    isAutoInitializing,
    retryAutoInit,
    illustration,
    simpleMode,
    enableIllustrations,
  } = useExportStudio();
  const { onExitToDefault: onExitSidepanel } = useSidepanelCollapse();

  // The Export Studio is server-bound (LLM-jobs, Realtime, asset-uploads).
  // Offline it cannot start anything meaningful — render an inline
  // placeholder instead of the navigation/detail UI. The Reader page
  // itself stays usable (offline-readable books still load).
  if (!isOnline) {
    return (
      <div className={`relative flex h-full w-full items-center justify-center bg-background ${className}`}>
        <div className="flex flex-col items-center gap-4 px-6 py-16 text-center text-text-primary">
          <CloudOff className="w-12 h-12 text-text-muted" aria-hidden="true" />
          <h2 className="text-xl font-semibold">{tPwa('pwa.offline.fallback.title')}</h2>
          <p className="max-w-md text-sm text-text-secondary">{tPwa('pwa.offline.fallback.body')}</p>
        </div>
      </div>
    );
  }

  if (isBootstrapping) {
    return (
      <div className={`relative flex h-full w-full items-center justify-center bg-background ${className}`}>
        <div className="flex flex-col items-center">
          <Loader2 className="w-12 h-12 animate-spin text-violet-500 mb-6" />
          <p className="text-text-muted font-light tracking-widest uppercase text-xs">
            {t('exportStudio.loading', 'Loading export studio...')}
          </p>
        </div>
      </div>
    );
  }

  // Reveal-Pattern (schema-split): hide everything behind the overlay
  // while the Visual-extract pipeline runs the first-time Advanced-mode
  // initialisation. Also surface the failure mode when an init failed
  // and the user is still in Advanced — the overlay's retry button
  // re-runs startIllustrationFlow.
  const showAutoInitFailure =
    !simpleMode &&
    enableIllustrations &&
    !!illustration.extractionError &&
    !illustration.isStarted &&
    !illustration.isStarting;

  if (isAutoInitializing || showAutoInitFailure) {
    return (
      <div className={`relative flex h-full w-full bg-background ${className}`}>
        <AutoInitOverlay
          isLoading={isAutoInitializing}
          error={showAutoInitFailure ? illustration.extractionError : null}
          onRetry={retryAutoInit}
          phase={illustration.extractionPhase}
        />
      </div>
    );
  }

  return (
    <IllustratedBookLitePipelineProvider>
      <div className={`flex h-full w-full ${className}`}>
        {/* Left: Navigation Cards. Desktop (lg+): fixed 250px. Mobile: full-width, hidden when detail pushed. */}
        <div
          className={`${mobileShowDetail ? 'hidden' : 'flex'} lg:flex flex-col w-full lg:w-[250px] lg:flex-shrink-0 overflow-hidden lg:overflow-y-auto border-r border-border bg-panel`}
        >
          {onExitSidepanel && (
            <MobileBackHeader
              onBack={onExitSidepanel}
              title={t('exportStudio.title', 'Export Studio')}
            />
          )}
          <div className="flex-1 overflow-y-auto">
            <ExportNavigation />
          </div>
        </div>

        {/* Right: Detail View. Desktop (lg+): flex-1 always. Mobile: only visible when detail pushed. */}
        <div
          className={`${mobileShowDetail ? 'flex' : 'hidden'} lg:flex flex-col flex-1 overflow-hidden lg:overflow-y-auto bg-surface`}
        >
          <MobileBackHeader onBack={mobileBackOverride ?? exitDetail} />
          <div className="flex-1 overflow-y-auto">
            <DetailContainer />
          </div>
        </div>
      </div>
    </IllustratedBookLitePipelineProvider>
  );
}

export function ExportStudio({
  bookId,
  enableIllustrations = true,
  className = '',
}: ExportStudioProps) {
  return (
    <ExportStudioProvider bookId={bookId} enableIllustrations={enableIllustrations}>
      <ExportStudioShell className={className} />
    </ExportStudioProvider>
  );
}
