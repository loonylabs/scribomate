'use client';

/**
 * /books/[bookId]/read — book reader page (Mira target + generic reader)
 *
 * Forked 1:1 from the deleted /story-spark/read/page.tsx (commit 3d456bf97),
 * with Spark* imports rewired to Mira* equivalents:
 *
 *   Left  → `<StoryReader />` (the editorial chapter view, neutral
 *           component shared with the Whiteboard sidepanel-tab).
 *   Right → `<UnifiedSidepanel>` with Info + Export tabs (Export reuses
 *           the standard ExportStudio Einfach/Erweitert layout).
 *   Mobile → Reader full-width, ExportStudio bottom-sheet peek visible
 *           but NOT auto-opened (`autoOpen={false}` — user explicitly
 *           taps the peek when they want export).
 *
 * Data loading + pipeline-resume detection live in `useStoryReaderData`,
 * which now reads `book_data.book.miraSeed` (with sparkSeed fallback for
 * legacy books).
 */

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';
import { TwoColumnLayout } from '@/components/layout/TwoColumnLayout';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';
import { useExportSheetAutoOpen } from '@/lib/hooks/useExportSheetAutoOpen';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { ExportStudioBottomSheet } from '@/components/shared/ExportStudio/ExportStudioBottomSheet';
import { MiraLoadingFallback } from '@/components/MiraCards/shared/MiraLoadingFallback';
import { MiraPipelineProgress } from '@/components/MiraCards/MiraPipelineProgress';
import { StoryReader } from '@/components/shared/StoryReader/StoryReader';
import { useStoryReaderData } from '@/components/shared/StoryReader/useStoryReaderData';
import { useExportSectionAudio } from '@/lib/hooks/useExportSectionAudio';
import {
  createMiraReaderSidepanelConfig,
  createMiraReaderSidepanelData,
} from '@/components/MiraCards/reader/miraReaderSidepanelConfig';
import { ReadContentUpdatedBanner } from '@/components/pwa/ReadContentUpdatedBanner';

function BookReaderContent() {
  const params = useParams<{ bookId: string }>();
  const { i18n, t } = useTranslation();
  const router = useRouter();
  const bookId = params?.bookId ?? null;
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';

  const { state, reload } = useStoryReaderData(bookId);
  const { syncFromServer } = useScribomateBookStorage();

  // Audio-existence check for the Reader's top-right "Listen" CTA.
  // Only passed when at least one chapter has audio — otherwise the player
  // would land on its empty-state which adds no value from the reader.
  const sectionAudio = useExportSectionAudio(bookId ?? '');
  const audioHref =
    bookId && sectionAudio.summary.sectionsWithAudio > 0
      ? `/listen?bookId=${bookId}`
      : undefined;

  // Re-sync the book-storage context when the Reader becomes ready. The
  // pipeline writes book_data *during* the run, but useStoryReaderData
  // loads fresh from Supabase while the context still carries the
  // pre-pipeline snapshot. Without this sync, useBookReadyState reads
  // stale data → isReady=false → ExportStudioBottomSheet stays unmounted
  // until the next page refresh. Mirrors the Whiteboard's
  // post-completion sync (conversation/page.tsx).
  const hasSyncedAfterReadyRef = useRef(false);
  useEffect(() => {
    if (state.phase === 'ready' && bookId && !hasSyncedAfterReadyRef.current) {
      hasSyncedAfterReadyRef.current = true;
      void syncFromServer(bookId);
    }
  }, [state.phase, bookId, syncFromServer]);

  // Two-column collapse state — mirrors Whiteboard.
  const {
    leftCollapsed,
    rightCollapsed,
    leftWidth,
    toggleLeft,
    toggleRight,
    swapPanels,
    handleResize,
    autoDisplayTriggerRight,
    restoreFromAutoDisplay,
  } = useTwoColumnCollapse({
    defaultLeftWidth: 60,
    enableAutoDisplayMode: true,
  });

  // Sidepanel tab state. Default tab is `info` (per sidepanel config).
  const [activeTab, setActiveTab] = useState<string>('info');
  const previousTabRef = React.useRef<string>('info');
  const handleTabChange = useCallback(
    (tabId: string) => {
      const previousTab = previousTabRef.current;
      previousTabRef.current = tabId;
      setActiveTab(tabId);
      if (tabId === 'export' && previousTab !== 'export') {
        autoDisplayTriggerRight();
      } else if (tabId !== 'export' && previousTab === 'export') {
        restoreFromAutoDisplay();
      }
    },
    [autoDisplayTriggerRight, restoreFromAutoDisplay],
  );

  // Mobile bottom-sheet: peek visible, NOT auto-opened. Suppressed when the
  // user is already on the sidepanel Export tab and that panel is open.
  const exportSheet = useExportSheetAutoOpen(bookId, {
    suppressed: activeTab === 'export' && !rightCollapsed,
    autoOpen: false,
  });

  // -------------------------------------------------------------------------
  // Phase handling
  // -------------------------------------------------------------------------

  if (state.phase === 'loading') {
    return <MiraLoadingFallback />;
  }

  if (state.phase === 'pipeline-running' && bookId) {
    return (
      <ScreenLayout>
        <MiraPipelineProgress
          pipelineId={state.pipelineId}
          bookId={bookId}
          onRetry={reload}
        />
      </ScreenLayout>
    );
  }

  if (state.phase === 'error') {
    return (
      <ScreenLayout>
        <div className="max-w-xl mx-auto px-6 py-16 text-center">
          <h2 className="text-xl font-semibold text-text-primary mb-3">
            {t('storyReader.errors.loadFailedTitle')}
          </h2>
          {state.error && state.error !== 'no-book' && (
            <pre className="text-xs text-text-muted bg-panel border border-border rounded-lg p-3 max-h-40 overflow-auto mb-6 text-left whitespace-pre-wrap">
              {state.error}
            </pre>
          )}
          <button
            onClick={() => router.push('/dashboard')}
            className="px-6 py-3 rounded-xl bg-violet-500 text-white font-semibold hover:bg-violet-600"
          >
            {t('storyReader.errors.backToHome')}
          </button>
        </div>
      </ScreenLayout>
    );
  }

  if (state.phase !== 'ready') return null; // exhausted above; satisfies TS narrowing
  const { viewModel, bookMeta } = state;
  const sidepanelConfig = createMiraReaderSidepanelConfig();
  const sidepanelData = createMiraReaderSidepanelData({
    viewModel,
    bookMeta,
    locale,
  });

  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <TwoColumnLayout
        floatingMenu={{}}
        leftContent={
          <UnifiedPageBase
            isCollapsed={leftCollapsed}
            otherPanelCollapsed={rightCollapsed}
            width={leftWidth}
            onToggleCollapse={toggleLeft}
            panelSide="left"
            metadata={{ title: viewModel.title }}
            hideHeader={true}
            disableScroll={false}
          >
            {bookId && <ReadContentUpdatedBanner bookId={bookId} />}
            <StoryReader
              viewModel={viewModel}
              locale={locale}
              onBack={() => router.push('/dashboard')}
              audioHref={audioHref}
            />
          </UnifiedPageBase>
        }
        rightContent={
          <UnifiedSidepanel
            config={sidepanelConfig}
            data={sidepanelData}
            isCollapsed={rightCollapsed}
            otherPanelCollapsed={leftCollapsed}
            width={100 - leftWidth}
            onToggleCollapse={toggleRight}
            hideHeader={true}
            variant="flush"
            hideTabsWhenSingle={true}
            activeTab={activeTab}
            onTabChange={handleTabChange}
          />
        }
        externalCollapseState={{
          leftCollapsed,
          rightCollapsed,
          toggleLeft,
          toggleRight,
          swapPanels,
          handleResize,
        }}
      />

      {bookId && exportSheet.isMounted && (
        <ExportStudioBottomSheet
          bookId={bookId}
          open={exportSheet.isOpen}
          onOpenChange={exportSheet.setOpen}
        />
      )}
    </ScreenLayout>
  );
}

export default function BookReaderPage() {
  return (
    <Suspense fallback={<MiraLoadingFallback />}>
      <BookReaderContent />
    </Suspense>
  );
}
