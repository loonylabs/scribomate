'use client';

/**
 * WhiteboardConversationPage (Phase 1)
 *
 * Main whiteboard conversation interface using TwoColumnLayout pattern:
 * - Left: ConversationArea with input card + smart options + history
 * - Right: UnifiedSidepanel with whiteboard-specific content
 * - FloatingMenu with phase indicator and collapse arrows
 * - No separate header bar (like BookCreator)
 *
 * Uses UnifiedSidepanel (reusable) with custom renderer for whiteboard content.
 * This matches the pattern from the old React Native frontend.
 */

import React, { useState, useCallback, useMemo, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { TwoColumnLayout } from '@/components/layout/TwoColumnLayout';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';
import {
  ConversationArea,
  useWhiteboardDialogs,
  createWhiteboardSidepanelConfig,
  createWhiteboardSidepanelData,
} from '@/components/whiteboard';
import { useWhiteboardStoryFlow } from '@/components/whiteboard/WhiteboardStoryFlow';
import { useWhiteboardConversation } from '@/lib/hooks/useWhiteboardConversation';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { useBlurbGeneration } from '@/lib/hooks/whiteboard/useBlurbGeneration';
import { useStoryIntelligence } from '@/lib/hooks/whiteboard/useStoryIntelligence';
import { useWhiteboardNudge } from '@/lib/hooks/whiteboard/useWhiteboardNudge';
import { useWhiteboardTourEvents } from '@/lib/hooks/whiteboard/useWhiteboardTourEvents';
import { useFirstVisitTour, useInactivityDetection } from '@/lib/hooks/judy';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { useJudy } from '@/lib/contexts/JudyContext';
import { logger } from '@/lib/logging';
import { WhiteboardLoadingScreen } from '../_components/WhiteboardLoadingScreen';
import { useEditableSection } from '@/lib/hooks/useEditableSection';
import { ContentDialog } from '@/components/shared';
import { useBookPipeline } from '@/lib/hooks/agent/useBookPipeline';
import { useToast } from '@/lib/hooks/useToast';
import { useRegenerationPreview } from '@/lib/contexts/RegenerationPreviewContext';
import { BookPipelineConfigModal, type BookPipelineStartConfig, type PipelineMode } from '@/components/whiteboard/BookPipelineConfigModal';
import { ExportStudioBottomSheet } from '@/components/shared/ExportStudio/ExportStudioBottomSheet';
import { useExportSheetAutoOpen } from '@/lib/hooks/useExportSheetAutoOpen';
import { StoryReader } from '@/components/shared/StoryReader/StoryReader';
import { normalizeWhiteboardStory } from '@/components/shared/StoryReader/normalizeWhiteboardStory';
import { useExportSectionAudio } from '@/lib/hooks/useExportSectionAudio';
import type { WhiteboardViewMode } from '@/components/whiteboard/ViewModeToggle';

function WhiteboardConversationContent() {
  const router = useRouter();
  const { t } = useTranslation();
  const { confirmDeleteConversation, confirmStartOver } = useWhiteboardDialogs();
  const { checkRules } = useJudy();
  const { isAdmin } = useUserRole();

  // Initialize book from URL parameter (critical for page reload support)
  const { bookId: urlBookId, isReady: isBookReady } = useBookFromUrl({
    required: true,
    redirectTo: '/'
  });

  // Trigger first-visit tour for new users
  useFirstVisitTour('whiteboard');

  // Inactivity detection for stuck detection (30 seconds)
  useInactivityDetection({
    threshold: 30,
    onInactive: () => {
      checkRules({
        feature: 'whiteboard',
        inactivitySeconds: 30,
        currentInput: '', // Will be checked by the rule
        trigger: 'inactivity',
      });
    },
    enabled: true,
  });

  // Two-column collapse state (like BookCreator)
  // Note: Removed persistKey to avoid hydration mismatch between server/client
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

  // Sidepanel tab state for auto-expand on Export tab
  const [activeTab, setActiveTab] = useState<string>('context');
  const previousTabRef = React.useRef<string>('context');

  // View-mode for the left column when the story is complete:
  // 'reader' (default) shows <StoryReader />, 'chat' shows <ConversationArea />.
  // Not persisted — every page-entry starts on the Reader. Reset to 'reader'
  // whenever the story transitions out of `complete` (e.g. regenerate flow).
  const [viewMode, setViewMode] = useState<WhiteboardViewMode>('reader');
  const handleViewModeChange = useCallback((next: WhiteboardViewMode) => {
    setViewMode(next);
    // The toggle lives in the right-column sidepanel. On mobile (only one
    // column visible — leftCollapsed=true, rightCollapsed=false), the user
    // needs to be swapped over to the left column to actually see the
    // toggle's result. Same behavior as the FloatingMenu's panel-swap.
    // On desktop both columns are already expanded → the check is a no-op.
    if (leftCollapsed) {
      swapPanels();
    }
  }, [leftCollapsed, swapPanels]);

  // Handle tab changes with auto-expand logic
  const handleTabChange = useCallback((tabId: string) => {
    const previousTab = previousTabRef.current;
    previousTabRef.current = tabId;
    setActiveTab(tabId);

    // Auto-expand right panel when switching TO export tab
    if (tabId === 'export' && previousTab !== 'export') {
      autoDisplayTriggerRight();
    }
    // Restore normal layout when switching AWAY from export tab
    else if (tabId !== 'export' && previousTab === 'export') {
      restoreFromAutoDisplay();
    }
  }, [autoDisplayTriggerRight, restoreFromAutoDisplay]);

  // Callback for "Export & Publish" CTA - navigates to export tab with full expand
  const handleGoToExport = useCallback(() => {
    handleTabChange('export');
  }, [handleTabChange]);

  // Mobile-only auto-open of the Export Studio bottom sheet once the story is generated.
  // Suppressed only when the Studio surface is actually visible — i.e. user is on
  // the sidepanel's Export tab AND that sidepanel is currently expanded. As soon as
  // the user collapses the sidepanel via the FloatingMenu's panel-swap toggle, the
  // sheet should reappear even if activeTab still says 'export'.
  const exportSheet = useExportSheetAutoOpen(urlBookId, {
    suppressed: activeTab === 'export' && !rightCollapsed,
  });

  // Extraction and deletion state
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Get book type from storage and session contexts
  const { data: bookData, getActiveBookId, syncFromServer } = useScribomateBookStorage();
  const { session, sessionId, refreshSession, isBootstrapping: isSessionBootstrapping } = useWhiteboardSession();

  const activeBookId = getActiveBookId();

  // Redirect if session is linked to a different book (after book is ready)
  // Note: Missing bookId redirect is handled by useBookFromUrl
  useEffect(() => {
    if (!isBookReady) return; // Wait for book to be loaded from URL

    // Check if session is linked to a different book
    if (session?.linkedBookId && session.linkedBookId !== activeBookId) {
      logger.warn('Session book mismatch, redirecting to whiteboard entry', { context: 'Conversation' });
      router.replace(`/whiteboard?bookId=${activeBookId}`);
    }
  }, [isBookReady, activeBookId, session?.linkedBookId, router]);

  // Derive book type and language - from book storage (source of truth)
  const bookType = bookData?.book?.bookType ?? null;
  const bookLanguage = session?.bookLanguage ?? 'de';

  // Blurb generation hook for sidepanel preview
  const {
    blurb,
    isLoading: isBlurbLoading,
    error: blurbError,
    hasGenerated: hasBlurbGenerated,
    generate: generateBlurb,
    regenerate: regenerateBlurb,
  } = useBlurbGeneration({ sessionId, autoLoad: false });

  // Whiteboard Story state — loads from book_data on mount, detects completion after pipeline runs
  // whiteboardStory is derived from book_data — see R26. updateLocalSection is used for
  // optimistic inline section edits; resetStory clears the UI to 'idle' before a regenerate.
  const {
    whiteboardStory,
    isLoadingFromBook: isWhiteboardStoryLoading,
    updateLocalSection: updateLocalWhiteboardSection,
    resetStory: resetWhiteboardStory,
    reloadFromBook: reloadWhiteboardStoryFromBook,
  } = useWhiteboardStoryFlow();

  // Story Intelligence — manual trigger, persisted to session
  const {
    intelligence: storyIntelligence,
    isLoading: isIntelligenceLoading,
    hasGenerated: hasIntelligenceGenerated,
    analyze: analyzeIntelligence,
  } = useStoryIntelligence({ sessionId });

  // Book Pipeline (AI Auto-Pilot) hook + modal state.
  // `resumeForBookId` re-attaches to any pending/running pipeline for
  // this book on mount — so a refresh mid-pipeline doesn't lose the UI
  // (otherwise the user sees an idle state, can't tell the worker is
  // still running, and risks double-starting). We prefer `urlBookId`
  // because it's parsed synchronously from the URL on the very first
  // render, whereas `activeBookId` flows through the book-storage
  // context and can be null for a tick after page-load.
  const bookPipeline = useBookPipeline({
    resumeForBookId: urlBookId ?? activeBookId ?? undefined,
  });
  const toast = useToast();
  const regenerationPreview = useRegenerationPreview();
  const [showBookPipelineConfig, setShowBookPipelineConfig] = useState(false);
  const [activePipelineMode, setActivePipelineMode] = useState<PipelineMode>('full');

  // On pipeline completion: show toast + refresh session, book_data, and force a story
  // reload. The explicit reloadWhiteboardStoryFromBook() is needed because the pipeline
  // writes `whiteboardStoryConfig` (story phase) before sections land in `cnt_book_sections`
  // (section-writing phase). A polling tick in that window would give the hook a new
  // generatedAt but empty sections → state stays idle. The explicit reload after completion
  // bypasses the dep-based effect and re-queries once both writes are settled.
  const prevPipelineStatus = React.useRef<string | null>(null);
  useEffect(() => {
    const status = bookPipeline.progress?.status ?? null;
    if (status === 'COMPLETED' && prevPipelineStatus.current !== 'COMPLETED' && prevPipelineStatus.current !== null) {
      const quotaInfo = bookPipeline.progress?.quotaInfo;
      if (quotaInfo) {
        toast.successWithQuota(t('whiteboard.agent.completed', 'AI Auto-Pilot abgeschlossen'), quotaInfo);
      } else {
        toast.success(t('whiteboard.agent.completed', 'AI Auto-Pilot abgeschlossen'));
      }
      (async () => {
        await refreshSession();
        if (activeBookId) await syncFromServer(activeBookId);
        // Force reload: the generatedAt in book_data may already match, but sections may
        // have landed in cnt_book_sections between an earlier poll and completion. Bypass
        // the hook's dep-based effect and re-query explicitly.
        await reloadWhiteboardStoryFromBook();
      })();
    }
    prevPipelineStatus.current = status;
  }, [bookPipeline.progress?.status, bookPipeline.progress?.quotaInfo, toast, t, refreshSession, syncFromServer, activeBookId, reloadWhiteboardStoryFromBook]);

  // Use the whiteboard conversation hook
  const {
    conversationHistory,
    isLoading,
    isGeneratingNextMessage,
    smartOptions,
    showTopicSwitch,
    readinessScore,
    canExtract,
    sendMessage,
    generateNextMessage,
    editMessage,
    handleSmartOptionClick,
    handleExtractIdeas,
    handleDeleteConversation,
    handleStartOver,
  } = useWhiteboardConversation();

  const userMessageCount = useMemo(
    () => conversationHistory.filter(m => m.role === 'user').length,
    [conversationHistory]
  );

  // Mobile panel-switch nudge: pulses the swap button and fires periodic toasts
  // once readiness crosses 45%, guarded to vertical/single-panel mode only.
  const { nudgeActive } = useWhiteboardNudge({
    readinessScore,
    rightCollapsed,
    leftCollapsed,
    userMessageCount,
    swapPanels,
  });

  // Whiteboard first-visit tour: emits step-sync events. Runs always; tour
  // controller only listens when the tour is active. Step 5a (mobile sidepanel
  // toggle) requires isVertical + rightCollapsed.
  useWhiteboardTourEvents({
    readinessScore,
    userMessageCount,
    rightCollapsed,
    isVertical: leftCollapsed !== rightCollapsed,
  });

  // Wrapped handlers with confirmation dialogs
  const onDeleteConversation = useCallback(async () => {
    const confirmed = await confirmDeleteConversation();
    if (confirmed) {
      setIsDeleting(true);
      await handleDeleteConversation();
      setIsDeleting(false);
    }
  }, [confirmDeleteConversation, handleDeleteConversation]);

  const onStartOver = useCallback(async () => {
    const confirmed = await confirmStartOver();
    if (confirmed) {
      setIsDeleting(true);
      await handleStartOver();
      setIsDeleting(false);
    }
  }, [confirmStartOver, handleStartOver]);

  const onExtract = useCallback(async () => {
    if (!canExtract) return;
    setIsExtracting(true);
    await handleExtractIdeas();
    setIsExtracting(false);
    // Note: Judy completion event is triggered on extraction/page.tsx after actual extraction completes
  }, [canExtract, handleExtractIdeas]);

  // Open Book Pipeline config modal in a specific mode
  const openPipelineConfig = useCallback((mode: PipelineMode) => {
    setActivePipelineMode(mode);
    setShowBookPipelineConfig(true);
  }, []);

  const handleOpenDialogConfig = useCallback(() => openPipelineConfig('dialog-only'), [openPipelineConfig]);
  const handleOpenFullConfig = useCallback(() => openPipelineConfig('full'), [openPipelineConfig]);
  const handleOpenStoryOnlyConfig = useCallback(() => openPipelineConfig('story-only'), [openPipelineConfig]);

  // Retry handler for failed pipelines: re-run section-writing only.
  // Reuses the original input_config from the failed pipeline (sectionCount,
  // sectionDensity, useCaseOverrides, …), but flips `pipelineMode` to
  // 'sections-only' so init→story is skipped and the existing concept in
  // book_data is reused. Concept-cost is NOT charged again.
  const handleRetrySectionsOnly = useCallback(async () => {
    if (!activeBookId) return;
    const failedInput = bookPipeline.progress?.inputConfig;
    if (!failedInput) {
      toast.error(t('whiteboard.pipeline.failed.noInputConfig', 'Konfiguration fehlt — bitte neu starten.'));
      return;
    }
    try {
      await bookPipeline.start(activeBookId, {
        concept: failedInput.concept ?? '',
        options: {
          ...failedInput.options,
          pipelineMode: 'sections-only',
        },
      });
      toast.success(t('whiteboard.pipeline.failed.retryStarted', 'Abschnitt-Erstellung neu gestartet'));
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to retry';
      toast.error(msg);
    }
  }, [activeBookId, bookPipeline, t, toast]);

  // Full restart handler: discard partial state, open the config modal in the
  // user's original mode (or 'story-only' if a concept exists, since that's
  // the cheaper restart path for users with a generated concept).
  const handleRestartFromScratch = useCallback(() => {
    const failedInput = bookPipeline.progress?.inputConfig;
    const originalMode = failedInput?.options?.pipelineMode;
    // If concept exists, default to story-only (re-extract concept from session
    // + write sections); otherwise default to original mode (or full).
    const restartMode: PipelineMode =
      originalMode && originalMode !== 'sections-only'
        ? (originalMode as PipelineMode)
        : 'full';
    openPipelineConfig(restartMode);
  }, [bookPipeline.progress?.inputConfig, openPipelineConfig]);

  // Start Book Pipeline after modal confirms
  const handleBookPipelineStart = useCallback(async (config: BookPipelineStartConfig) => {
    if (!activeBookId) return;
    setShowBookPipelineConfig(false);

    // Regenerate-Gate: when a story already exists and the user re-runs in
    // story-only mode, the old characters / pivots / sections must be wiped
    // BEFORE the pipeline starts — otherwise the Concept-Modal shows
    // "old + new" and the Export Studio Advanced Mode shows "only old".
    // The dialog shows a block-state if any old character is still used in
    // another book or series-episode (no destructive cleanup possible yet).
    if (config.pipelineMode === 'story-only' && whiteboardStory?.concept) {
      const result = await regenerationPreview.showRegenerationPreview(activeBookId);
      if (result !== 'confirmed') {
        // 'cancelled' or 'blocked' → user is informed, abort silently.
        return;
      }
    }

    // Clear local story state so the previous concept/sections don't flash while the progress
    // UI is up. The derived hook will re-hydrate once the pipeline writes the new config to
    // book_data and syncFromServer pulls it.
    if (config.pipelineMode === 'story-only' || config.pipelineMode === 'full') {
      resetWhiteboardStory();
    }
    try {
      await bookPipeline.start(activeBookId, {
        concept: config.concept,
        options: {
          pipelineMode: config.pipelineMode,
          sectionCount: config.sectionCount,
          conversationRounds: config.conversationRounds,
          ...(config.targetReadinessScore != null && { targetReadinessScore: config.targetReadinessScore }),
          sectionDensity: config.sectionDensity,
          ...(config.dialogDensity !== undefined && { dialogDensity: config.dialogDensity }),
          ...(config.useCaseOverrides && { useCaseOverrides: config.useCaseOverrides as Record<string, any> }),
        },
      });
      const modeLabel = config.pipelineMode === 'dialog-only'
        ? t('whiteboard.agent.startedDialog', 'AI Dialog gestartet')
        : config.pipelineMode === 'story-only'
          ? t('whiteboard.agent.startedStory', 'Story-Erstellung gestartet')
          : t('whiteboard.agent.started', 'AI Auto-Pilot gestartet');
      toast.success(modeLabel);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to start';
      toast.error(msg);
    }
  }, [activeBookId, bookPipeline, t, toast, resetWhiteboardStory, whiteboardStory?.concept, regenerationPreview]);

  // Section editing via ContentDialog (for Whiteboard Story) — optimistic local update only;
  // DB persistence is handled inside useEditableSection.
  const handleWhiteboardSectionUpdated = useCallback((sectionIndex: number, newContent: string) => {
    updateLocalWhiteboardSection(sectionIndex, newContent);
  }, [updateLocalWhiteboardSection]);

  const editableSection = useEditableSection({
    bookId: whiteboardStory?.bookId ?? null,
    onSectionUpdated: handleWhiteboardSectionUpdated,
  });

  const handleEditSection = useCallback((sectionIndex: number) => {
    const sections = whiteboardStory?.generatedSections;
    const section = sections?.[sectionIndex];
    if (section) {
      editableSection.openSectionEditor(section, sectionIndex);
    }
  }, [whiteboardStory?.generatedSections, editableSection]);

  // Build story tab data when story is complete (Story 4)
  const storyTabData = useMemo(() => {
    if (whiteboardStory?.status !== 'complete' || !whiteboardStory.concept || !whiteboardStory.generatedSections) {
      return undefined;
    }
    return {
      concept: whiteboardStory.concept,
      sections: whiteboardStory.generatedSections,
      bookId: whiteboardStory.bookId,
    };
  }, [whiteboardStory?.status, whiteboardStory?.concept, whiteboardStory?.generatedSections, whiteboardStory?.bookId]);

  // Reader view-model — only when story is complete. Same normalizer used by
  // Story Spark's /read page; the Whiteboard's left column now hosts the
  // shared <StoryReader /> directly (it used to be a sidepanel tab).
  const readerViewModel = useMemo(() => {
    if (!storyTabData?.bookId) return undefined;
    return normalizeWhiteboardStory({
      bookId: storyTabData.bookId,
      concept: storyTabData.concept,
      sections: storyTabData.sections,
    });
  }, [storyTabData?.bookId, storyTabData?.concept, storyTabData?.sections]);

  // Whether the Reader/Chat toggle should be active. Mirrors the gate the
  // sidepanel uses for its toggle visibility.
  const hasCompletedStory = whiteboardStory?.status === 'complete' && !!readerViewModel;

  // Audio-existence check for the Reader's top-right "Listen" CTA. Only
  // show the button when at least one chapter has been vertonized — otherwise
  // /listen lands on its empty-state which is noise from the reader.
  const sectionAudio = useExportSectionAudio(urlBookId ?? activeBookId ?? '');
  const audioHref =
    (urlBookId ?? activeBookId) && sectionAudio.summary.sectionsWithAudio > 0
      ? `/listen?bookId=${urlBookId ?? activeBookId}`
      : undefined;

  // When the story transitions out of `complete` (e.g. regenerate flow clears
  // it), reset the view-mode to Reader so a re-entry after the next pipeline
  // run lands on the Reader as designed.
  useEffect(() => {
    if (!hasCompletedStory && viewMode !== 'reader') {
      setViewMode('reader');
    }
  }, [hasCompletedStory, viewMode]);

  // Determine if prompts have been extracted (to lock story generation)
  const hasExtractedPrompts = useMemo(() => {
    const prompts = session?.extractedPrompts;
    if (!prompts) return false;
    // Check if any prompt field has content
    return Object.values(prompts).some(
      (value) => value !== undefined && value !== null && value !== '' &&
        (Array.isArray(value) ? value.length > 0 : true)
    );
  }, [session?.extractedPrompts]);

  // Stable callback so ConceptDetailDialog's useEffect([visible, onReload]) doesn't
  // re-fire after every story-state update (which would create a sync loop).
  const handleWhiteboardStoryReload = useCallback(async () => {
    const bookId = getActiveBookId();
    if (!bookId) return;
    const freshData = await syncFromServer(bookId);
    await reloadWhiteboardStoryFromBook(freshData ?? undefined);
  }, [getActiveBookId, syncFromServer, reloadWhiteboardStoryFromBook]);

  // Source of truth for "concept is in book_data" — drives both the bootstrap
  // gate (below) and the sidepanel's sections-only-retry availability.
  // `whiteboardStory.concept` is NOT a substitute: it's only populated when
  // `status === 'complete'` (= sections also written), which is by definition
  // false for a failed-after-concept pipeline.
  const bookHasStoryConfig = Boolean(
    (bookData?.book as { whiteboardStoryConfig?: { generatedAt?: string } } | undefined)
      ?.whiteboardStoryConfig?.generatedAt
  );

  // Shared sidepanel props (used by both config + data factories)
  const sharedSidepanelProps = useMemo(() => ({
    bookType,
    bookLanguage,
    readinessScore,
    userMessageCount,
    onExtract,
    isExtracting,
    isAdmin,
    hasExtractedPrompts,
    // Blurb generation props
    blurb,
    isBlurbLoading,
    blurbError,
    hasBlurbGenerated,
    onGenerateBlurb: generateBlurb,
    onRegenerateBlurb: regenerateBlurb,
    // Privacy controls
    onDeleteConversation,
    onStartOver,
    isDeleting,
    // Whiteboard Story state (for complete detection + Story/Export tabs)
    whiteboardStory,
    // Story 4: Story & Export tabs data
    storyTabData,
    // Export navigation CTA
    onGoToExport: handleGoToExport,
    // AutoPilot entry points
    onOpenDialogConfig: handleOpenDialogConfig,
    onOpenFullConfig: handleOpenFullConfig,
    onOpenStoryOnlyConfig: handleOpenStoryOnlyConfig,
    // Book Pipeline progress display
    bookPipeline: {
      isRunning: bookPipeline.isRunning,
      progress: bookPipeline.progress,
      mode: activePipelineMode,
    },
    // Story Intelligence
    storyIntelligence,
    isIntelligenceLoading,
    hasIntelligenceGenerated,
    onAnalyzeIntelligence: analyzeIntelligence,
    // Concept editing (rename entities)
    bookId: session?.linkedBookId ?? null,
    onWhiteboardStoryReload: handleWhiteboardStoryReload,
    // Failed-pipeline retry handlers (rendered by PipelineProgressIndicator
    // when bookPipeline.progress.status === 'ERROR'). `hasGeneratedConcept`
    // gates the sections-only-retry CTA visibility.
    onRetrySectionsOnly: handleRetrySectionsOnly,
    onRestartFromScratch: handleRestartFromScratch,
    hasGeneratedConcept: bookHasStoryConfig,
    // View-mode toggle (only rendered by the sidepanel when story is complete).
    viewMode,
    onViewModeChange: handleViewModeChange,
  }), [
    bookType, bookLanguage, readinessScore, userMessageCount, onExtract, isExtracting, isAdmin,
    hasExtractedPrompts, blurb, isBlurbLoading, blurbError, hasBlurbGenerated,
    generateBlurb, regenerateBlurb, onDeleteConversation, onStartOver, isDeleting,
    whiteboardStory, storyTabData, handleEditSection, handleGoToExport,
    handleOpenDialogConfig, handleOpenFullConfig, handleOpenStoryOnlyConfig,
    bookPipeline.isRunning, bookPipeline.progress, activePipelineMode,
    storyIntelligence, isIntelligenceLoading, hasIntelligenceGenerated, analyzeIntelligence,
    handleRetrySectionsOnly, handleRestartFromScratch,
    session?.linkedBookId, handleWhiteboardStoryReload,
    bookHasStoryConfig,
    viewMode, handleViewModeChange,
  ]);

  // Create sidepanel config and data using factories (memoized for performance)
  const sidepanelConfig = useMemo(
    () => createWhiteboardSidepanelConfig(sharedSidepanelProps),
    [sharedSidepanelProps]
  );

  const sidepanelData = useMemo(
    () => createWhiteboardSidepanelData(sharedSidepanelProps),
    [sharedSidepanelProps]
  );

  // Resolve which left-column surface to render. When the story is complete
  // and viewMode is 'reader', show the shared <StoryReader />; otherwise the
  // ConversationArea (chat). The Reader scrolls internally — the surrounding
  // UnifiedPageBase must NOT lock scroll in that case.
  const showReader = hasCompletedStory && viewMode === 'reader' && !!readerViewModel;
  const leftDisableScroll = !showReader;

  const renderLeftContent = () => {
    if (showReader && readerViewModel) {
      return (
        <StoryReader
          viewModel={readerViewModel}
          locale={bookLanguage === 'en' ? 'en' : 'de'}
          audioHref={audioHref}
        />
      );
    }
    return (
      <ConversationArea
        conversationHistory={conversationHistory}
        isLoading={isLoading}
        isGeneratingNextMessage={isGeneratingNextMessage}
        onSendMessage={sendMessage}
        onGenerateNextMessage={generateNextMessage}
        onEditMessage={editMessage}
        smartOptions={smartOptions}
        showTopicSwitch={showTopicSwitch}
        onSmartOptionClick={handleSmartOptionClick}
        isExtracting={isExtracting}
      />
    );
  };

  // Stage-1 bootstrap gate: block the UI until the *initial* hydration of
  // session, book and whiteboardStory has settled. Once we reach a stable
  // ready state, we latch it — subsequent transitions (e.g. a pipeline run
  // resetting the story to idle before re-hydrating) must NOT re-trigger the
  // full-screen spinner, only the in-place progress UI.
  //
  // `bookHasStoryConfig` is the same value computed above for the sidepanel
  // (see `hasGeneratedConcept`). Reusing it here keeps the two gates in sync.
  // Page is ready as soon as the basic shell can render. Four "ready" branches:
  //   1. story is fully loaded (`status === 'complete'`) — normal post-pipeline state
  //   2. book never had a pipeline run at all (`!bookHasStoryConfig`) — fresh whiteboard
  //   3. a pipeline is currently running (`bookPipeline.isRunning`) — the shell needs
  //      to render so the user can see the phase progress indicator. Without this
  //      branch, refreshing mid-section-writing leaves the user stuck on the
  //      bootstrap spinner: `whiteboardStoryConfig.generatedAt` is set (concept
  //      already extracted, so `bookHasStoryConfig=true`) but sections are still
  //      being written so `loadWhiteboardStoryBook` returns 'new' →
  //      `whiteboardStory.status='idle'` → bootstrap spinner rendered until
  //      pipeline completes ~30s later.
  //   4. a pipeline ended in an error (`status === 'ERROR'`) — the shell renders
  //      the error banner + retry CTA in the sidepanel. Without this branch a
  //      failed pipeline with concept-but-no-sections falls through all other
  //      branches → infinite spinner (whiteboard-reservation-drift bug).
  const pipelineFailed = bookPipeline.progress?.status === 'ERROR';
  const isReadyNow =
    isBookReady &&
    !isSessionBootstrapping &&
    !isWhiteboardStoryLoading &&
    (
      whiteboardStory.status === 'complete' ||
      !bookHasStoryConfig ||
      bookPipeline.isRunning ||
      pipelineFailed
    );
  const everReadyRef = React.useRef(false);
  if (isReadyNow) everReadyRef.current = true;
  const isPageBootstrapping = !everReadyRef.current;

  if (isPageBootstrapping) {
    return <WhiteboardLoadingScreen />;
  }

  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <TwoColumnLayout
        floatingMenu={{
          readinessScore,
          nudgeActive,
        }}
        leftContent={
          <UnifiedPageBase
            isCollapsed={leftCollapsed}
            otherPanelCollapsed={rightCollapsed}
            width={leftWidth}
            onToggleCollapse={toggleLeft}
            panelSide="left"
            metadata={{ title: t('whiteboard.leftPanel.title', 'Ideation') }}
            hideHeader={true}
            disableScroll={leftDisableScroll}
          >
            {renderLeftContent()}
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

      {/* Section Edit Dialog */}
      <ContentDialog
        visible={editableSection.dialogState.visible}
        mode={editableSection.dialogState.mode}
        title={editableSection.dialogState.title}
        content={editableSection.dialogState.content}
        entityType={editableSection.dialogState.entityType}
        onClose={editableSection.closeSectionEditor}
        onSave={editableSection.handleSave}
        features={{ tts: true, textAnalysis: true }}
      />

      {/* Book Pipeline Config Modal — mode set by which button was clicked */}
      <BookPipelineConfigModal
        isOpen={showBookPipelineConfig}
        onClose={() => setShowBookPipelineConfig(false)}
        onStart={handleBookPipelineStart}
        defaultConcept={((bookData?.book as Record<string, unknown> | undefined)?.concept as string) || ''}
        plotManagement={bookData?.plotManagement}
        initialMode={activePipelineMode}
        initialSectionCount={whiteboardStory?.sectionCount ?? whiteboardStory?.generatedSections?.length}
        initialSectionDensity={whiteboardStory?.sectionDensity}
      />

      {/* Mobile-only Export Studio bottom sheet — auto-opens once the story is ready. */}
      {urlBookId && exportSheet.isMounted && (
        <ExportStudioBottomSheet
          bookId={urlBookId}
          open={exportSheet.isOpen}
          onOpenChange={exportSheet.setOpen}
        />
      )}
    </ScreenLayout>
  );
}

// Default export with Suspense wrapper for useSearchParams compatibility
export default function WhiteboardConversationPage() {
  return (
    <OfflineGate>
      <Suspense fallback={<WhiteboardLoadingScreen />}>
        <WhiteboardConversationContent />
      </Suspense>
    </OfflineGate>
  );
}
