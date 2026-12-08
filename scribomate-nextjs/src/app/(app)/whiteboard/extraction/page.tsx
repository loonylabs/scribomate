'use client';

/**
 * ExtractionProgressPage (Phase 2)
 *
 * Handles the extraction of book prompts from the whiteboard conversation.
 * Migrated from old React Native frontend to match its UI and functionality.
 *
 * Key Features:
 * - TwoColumnLayout with UnifiedSidepanel (matching conversation page)
 * - ModelSelectorButton for changing extraction model
 * - 4-state flow: config, progress, complete, error
 * - German UI text (matching old frontend)
 *
 * States:
 * 1. Config: Model selector + start button
 * 2. Progress: Extraction running with progress animation
 * 3. Complete: Show extracted prompts + navigation buttons
 * 4. Error: Show error with retry option
 */

import React, { useState, useCallback, useMemo, useRef, Suspense, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  Sparkles,
  Loader2,
  BookOpen,
  AlertCircle,
  MessageSquare,
  CheckCircle,
  Wand2,
} from 'lucide-react';
import { StoryPreviewSection } from '@/components/whiteboard/StoryPreview';
import { useStoryPreview } from '@/lib/hooks/whiteboard/useStoryPreview';
import { exportAndDownloadStoryCard } from '@/components/whiteboard/StoryPreview/exportStoryCard';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { Button } from '@/components/design-system';
import { TwoColumnLayout } from '@/components/layout/TwoColumnLayout';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';
import {
  createWhiteboardSidepanelConfig,
  createWhiteboardSidepanelData,
  ReadinessScoreBar,
} from '@/components/whiteboard';
import { useWhiteboardConversation } from '@/lib/hooks/useWhiteboardConversation';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useJudy } from '@/lib/contexts/JudyContext';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { useToast } from '@/lib/hooks/useToast';
import { whiteboardApiService, ExtractedPrompts } from '@/lib/services/whiteboard-api.service';
import { usePromptOverrides } from '@/lib/hooks/usePromptOverrides';
import { ModelSelectorButton } from '@/components/shared/ModelSelectorButton';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { cn } from '@/lib/utils';
import { FEATURES } from '@/lib/config/features.config';
import { logger } from '@/lib/logging';
import { useWhiteboardSeriesContext, getExtractionConfig } from '@/lib/hooks/useWhiteboardSeriesContext';
import { useSeries } from '@/lib/contexts/SeriesContext';

type ExtractionState = 'config' | 'progress' | 'complete' | 'error';

interface ExtractionError {
  message: string;
  canRetry: boolean;
  details?: string;
}

const MAX_RETRIES = 3;

function ExtractionProgressContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();

  // Initialize book from URL parameter (critical for page reload support)
  const { bookId: urlBookId, isReady: isBookReady } = useBookFromUrl({
    required: true,
    redirectTo: '/'
  });

  const { session, sessionId, updateSession } = useWhiteboardSession();
  const { getActiveBookId } = useScribomateBookStorage();
  const { getSelectedModel, getReasoningEffort, getTemperaturePreset } = useModelSelection();
  const { isAdmin } = useUserRole();
  const { setPromptOverrides } = usePromptOverrides();
  const { checkRules } = useJudy();

  const activeBookId = getActiveBookId();

  // Series context detection
  const { isSeriesBound, seriesContext } = useWhiteboardSeriesContext();
  const extractionConfig = getExtractionConfig(isSeriesBound);
  const { updateEpisode } = useSeries();

  // Track if completion event has been triggered (prevents duplicate Judy messages)
  const hasTriggeredCompletionRef = useRef(false);

  // Feature flag for Story Preview
  const isStoryPreviewEnabled = FEATURES.WHITEBOARD_STORY_PREVIEW.enabled;

  // Story Preview (generates asynchronously on mount, only if feature is enabled)
  const storyCardRef = useRef<HTMLDivElement>(null);
  const {
    preview: storyPreview,
    isLoading: isStoryPreviewLoading,
    error: storyPreviewError,
    bookNameUpdated,
    newBookName,
    regenerate: regenerateStoryPreview,
  } = useStoryPreview({
    sessionId,
    bookId: activeBookId,
    autoGenerate: isStoryPreviewEnabled, // Only auto-generate if feature is enabled
  });

  // Redirect if session is linked to a different book (after book is ready)
  // Note: Missing bookId redirect is handled by useBookFromUrl
  useEffect(() => {
    if (!isBookReady) return; // Wait for book to be loaded from URL

    // Check if session is linked to a different book
    if (session?.linkedBookId && session.linkedBookId !== activeBookId) {
      logger.warn('Session book mismatch, redirecting to whiteboard entry', { context: 'Extraction' });
      router.replace(`/whiteboard?bookId=${activeBookId}`);
    }
  }, [isBookReady, activeBookId, session?.linkedBookId, router]);

  // Handle PNG export
  const handleExportPng = useCallback(async () => {
    if (storyCardRef.current) {
      const success = await exportAndDownloadStoryCard(
        storyCardRef.current,
        storyPreview?.suggestedTitle || 'story-preview'
      );
      if (success) {
        toast.success(t('whiteboard.storyPreview.exportSuccess', 'Bild gespeichert!'));
      } else {
        toast.error(t('whiteboard.storyPreview.exportError', 'Export fehlgeschlagen'));
      }
    }
  }, [storyPreview?.suggestedTitle, toast, t]);

  // Two-column collapse state (matching conversation page)
  const {
    leftCollapsed,
    rightCollapsed,
    leftWidth,
    toggleLeft,
    toggleRight,
    handleResize,
    swapPanels,
  } = useTwoColumnCollapse({
    defaultLeftWidth: 60,
  });

  // Whiteboard conversation data for sidepanel
  const {
    readinessScore,
    handleDeleteConversation,
    handleStartOver,
  } = useWhiteboardConversation();

  // Screen state
  const [screenState, setScreenState] = useState<ExtractionState>('config');
  const [extractedPrompts, setExtractedPrompts] = useState<ExtractedPrompts | null>(null);
  const [extractionMetrics, setExtractionMetrics] = useState<{
    messagesProcessed?: number;
    characterCount?: number;
    inputTokens?: number;
    outputTokens?: number;
  }>({});
  const [extractionError, setExtractionError] = useState<ExtractionError | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [isNavigating, setIsNavigating] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Use sessionId for extraction (bookId is optional, sessionId is the primary key)
  const extractionModel = getSelectedModel('whiteboard-extraction') || 'gpt-4o';
  const conversationHistory = session?.conversationHistory || [];

  // Track if we've already restored prompts (prevents re-restore after user clicks "Re-Extract")
  const hasRestoredPromptsRef = useRef(false);

  // Restore previously extracted prompts from session (if returning to this page)
  // This ensures users see their existing results instead of starting fresh
  // Note: We only check for extractedPrompts existence, NOT the phase.
  // This allows users to return from "Refine in Chat" (phase1) and still see their prompts.
  useEffect(() => {
    if (
      !hasRestoredPromptsRef.current &&
      session?.extractedPrompts
    ) {
      logger.debug('Restoring previously extracted prompts from session', { context: 'Extraction' });
      setExtractedPrompts(session.extractedPrompts as ExtractedPrompts);
      setScreenState('complete');
      hasRestoredPromptsRef.current = true;
    }
  }, [session?.extractedPrompts]);

  /**
   * Handle extraction process
   */
  const handleStartExtraction = async () => {
    if (!sessionId) {
      setExtractionError({
        message: t('whiteboard.extraction.noSession', 'Keine Whiteboard-Sitzung verfügbar. Bitte starte eine neue Sitzung.'),
        canRetry: false,
      });
      setScreenState('error');
      return;
    }

    try {
      setScreenState('progress');
      setExtractionError(null);

      logger.debug('Starting extraction', { context: 'ExtractionScreen', metadata: { extractionModel } });

      // Step 1: Check for active book first
      const activeBookId = getActiveBookId();
      if (!activeBookId) {
        throw new Error('No active book found. Cannot extract prompts.');
      }

      // Step 2: Trigger phase transition (phase1 → phase2)
      await whiteboardApiService.startExtraction({
        bookId: activeBookId,
        scribomateBookData: { bookId: activeBookId },
      });

      // Step 3: Call extraction API with selected model and AI parameters
      const result = await whiteboardApiService.extractPrompts(
        activeBookId,
        {
          model: extractionModel,
          temperaturePreset: getTemperaturePreset('whiteboard-extraction'),
          reasoningEffort: getReasoningEffort('whiteboard-extraction'),
          bookLanguage: (session?.bookLanguage as 'de' | 'en') || 'de',
        }
      );

      // Backend returns nested structure: { data: { success, data: { extractedPrompts, ... } } }
      // Check for both possible response structures for compatibility
      const responseData = (result as any).data;
      const isSuccess = result.success || responseData?.success;
      const extractionData = responseData?.data || result.data;
      // quotaInfo is at root level of the legacy response shape
      const quotaInfo = result.quotaInfo || (result as any).quotaInfo;

      logger.debug('API Response', { context: 'ExtractionScreen', metadata: { isSuccess, hasExtractionData: !!extractionData, hasQuotaInfo: !!quotaInfo } });

      if (isSuccess && extractionData?.extractedPrompts) {
        setExtractedPrompts(extractionData.extractedPrompts);
        setExtractionMetrics({
          messagesProcessed: extractionData.messagesProcessed,
          characterCount: extractionData.extractedPrompts?.characterPrompts?.length || 0,
          inputTokens: extractionData.inputTokens,
          outputTokens: extractionData.outputTokens,
        });

        // Update whiteboard session
        await updateSession((prev) => ({
          ...prev,
          extractedPrompts: extractionData.extractedPrompts,
          currentPhase: 'complete',
          isComplete: true,
          lastSavedAt: new Date().toISOString(),
        }));

        setScreenState('complete');
        setRetryCount(0);

        // Show success toast with quota info (consistent with other AI usecases)
        if (quotaInfo) {
          toast.successWithQuota(t('whiteboard.extraction.success', 'Prompts erfolgreich extrahiert'), quotaInfo);
        } else {
          toast.success(t('whiteboard.extraction.success', 'Prompts erfolgreich extrahiert'));
        }

        // Trigger Judy completion event (only once per session)
        if (!hasTriggeredCompletionRef.current) {
          hasTriggeredCompletionRef.current = true;
          checkRules({
            feature: 'whiteboard',
            lastEvent: 'entities:extracted',
            trigger: 'completion',
          });
        }
      } else {
        throw new Error(responseData?.error || result.error || 'Extraction failed - no prompts in response');
      }
    } catch (err) {
      logger.error('Extraction error', { context: 'ExtractionScreen', error: String(err) });
      setExtractionError({
        message: err instanceof Error ? err.message : t('whiteboard.extraction.error', 'Extraktion fehlgeschlagen'),
        canRetry: retryCount < MAX_RETRIES,
        details: err instanceof Error ? err.stack : undefined,
      });
      setScreenState('error');
      toast.error(t('whiteboard.extraction.error', 'Extraktion fehlgeschlagen'));
    }
  };

  /**
   * Handle retry
   */
  const handleRetry = useCallback(async () => {
    if (retryCount >= MAX_RETRIES) {
      setExtractionError({
        message: t('whiteboard.extraction.maxRetries', 'Maximale Anzahl an Versuchen erreicht'),
        canRetry: false,
      });
      return;
    }
    setRetryCount((prev) => prev + 1);
    await handleStartExtraction();
  }, [retryCount]);

  /**
   * Return to config state for model change
   */
  const handleBackToConfig = useCallback(() => {
    setScreenState('config');
    setExtractionError(null);
  }, []);

  /**
   * Navigate to BookCreator
   */
  const handleStartBookCreator = useCallback(async () => {
    if (!extractedPrompts || !sessionId || !activeBookId) {
      logger.error('Cannot navigate - missing data', { context: 'ExtractionScreen', metadata: { hasExtractedPrompts: !!extractedPrompts, hasSessionId: !!sessionId, hasActiveBookId: !!activeBookId } });
      return;
    }

    try {
      setIsNavigating(true);

      // Store extracted prompts for BookCreator
      // For series-bound sessions, only pass episode-specific prompts
      // (genre/setting/audience/narrative/style come from series DNA via BS02)
      // WorldLore is always passed (for Episode 1 it's new, for Episode 2+ it's ignored)
      if (isSeriesBound) {
        setPromptOverrides({
          worldLorePrompt: extractedPrompts.worldLorePrompt,
          plotPrompt: extractedPrompts.plotPrompt,
          characterPrompts: extractedPrompts.characterPrompts,
          sectionPrompt: extractedPrompts.sectionPrompt,
        });
      } else {
        setPromptOverrides({
          genrePrompt: extractedPrompts.genrePrompt,
          worldLorePrompt: extractedPrompts.worldLorePrompt,
          settingPrompt: extractedPrompts.settingPrompt,
          audiencePrompt: extractedPrompts.audiencePrompt,
          plotPrompt: extractedPrompts.plotPrompt,
          narrativePrompt: extractedPrompts.narrativePrompt,
          stylePrompt: extractedPrompts.stylePrompt,
          characterPrompts: extractedPrompts.characterPrompts,
          sectionPrompt: extractedPrompts.sectionPrompt,
        });
      }

      await updateSession((prev) => ({
        ...prev,
        extractedPrompts,
        currentPhase: 'complete',
        isComplete: true,
        lastNavigatedTo: 'book-creator',
        navigatedAt: new Date().toISOString(),
      }));

      // Mark episode extraction as complete (for series view button navigation)
      if (isSeriesBound && seriesContext?.seriesId && seriesContext?.episodeId) {
        try {
          await updateEpisode(seriesContext.seriesId, seriesContext.episodeId, {
            episodeData: { extractionComplete: true },
          });
        } catch (err) {
          logger.warn('Failed to update episode extractionComplete flag', {
            context: 'ExtractionScreen',
            error: String(err),
          });
        }
      }

      router.push(`/book-creator?bookId=${activeBookId}`);
      toast.success(t('whiteboard.extraction.navigationSuccess', 'Prompts in BookCreator geladen!'));
    } catch (error) {
      logger.error('Navigation failed', { context: 'ExtractionScreen', error: String(error) });
      toast.error(t('whiteboard.extraction.navigationError', 'Navigation fehlgeschlagen.'));
    } finally {
      setIsNavigating(false);
    }
  }, [sessionId, extractedPrompts, router, updateSession, setPromptOverrides, t, toast, activeBookId, isSeriesBound, seriesContext, updateEpisode]);

  /**
   * Return to Phase 1 for refinement
   */
  const handleRefineInChat = useCallback(async () => {
    if (!sessionId) return;

    try {
      setIsRefining(true);

      await updateSession((prev) => ({
        ...prev,
        currentPhase: 'phase1',
        lastSavedAt: new Date().toISOString(),
      }));

      router.push(`/whiteboard/conversation?bookId=${activeBookId}`);
      toast.success(t('whiteboard.refinement.returnedToConversation', 'Zurück zur Konversation.'));
    } catch (error) {
      logger.error('Refinement failed', { context: 'ExtractionScreen', error: String(error) });
      toast.error(t('whiteboard.refinement.transitionError', 'Fehler beim Zurückkehren.'));
    } finally {
      setIsRefining(false);
    }
  }, [sessionId, updateSession, router, t, toast, activeBookId]);

  // Sidepanel configuration (same as conversation page, but without extract button active)
  const sidepanelConfig = useMemo(
    () =>
      createWhiteboardSidepanelConfig({
        readinessScore,
        onExtract: () => {}, // Disabled in extraction page
        isExtracting: true, // Show as extracting
        onDeleteConversation: async () => {
          setIsDeleting(true);
          await handleDeleteConversation();
          setIsDeleting(false);
        },
        onStartOver: async () => {
          setIsDeleting(true);
          await handleStartOver();
          setIsDeleting(false);
        },
        isDeleting,
      }),
    [
      readinessScore,
      handleDeleteConversation,
      handleStartOver,
      isDeleting,
    ]
  );

  const sidepanelData = useMemo(
    () =>
      createWhiteboardSidepanelData({
        readinessScore,
        onExtract: () => {},
        isExtracting: true,
        onDeleteConversation: handleDeleteConversation,
        onStartOver: handleStartOver,
        isDeleting,
      }),
    [
      readinessScore,
      handleDeleteConversation,
      handleStartOver,
      isDeleting,
    ]
  );

  // Render main content based on state
  const renderMainContent = () => (
    <div className="flex-1 flex items-center justify-center p-8 overflow-y-auto">
      {/* CONFIG STATE: Story Preview + Model selector + Start button */}
      {screenState === 'config' && (
        <div className="max-w-2xl w-full space-y-8">
          {/* Story Preview Section (loads asynchronously) - controlled by feature flag */}
          {isStoryPreviewEnabled && (
            <div ref={storyCardRef}>
              <StoryPreviewSection
                preview={storyPreview}
                isLoading={isStoryPreviewLoading}
                error={storyPreviewError}
                onRegenerate={regenerateStoryPreview}
                onExportPng={handleExportPng}
                bookNameUpdated={bookNameUpdated}
                newBookName={newBookName}
              />
            </div>
          )}

          {/* Extraction Config Card */}
          <div className="bg-panel rounded-[2.5rem] shadow-2xl border border-border/40 p-10">
            <div className="text-center mb-8">
              <div className="w-20 h-20 mx-auto mb-6 rounded-3xl bg-violet-500/10 flex items-center justify-center">
                <Wand2 className="w-10 h-10 text-violet-500" strokeWidth={1.5} />
              </div>
              <h2 className="text-3xl font-serif font-bold text-text-primary mb-2 tracking-tight">
                {t('whiteboard.extraction.configTitle', 'Extract DNA')}
              </h2>
              <p className="text-lg text-text-secondary font-light">
                {t('whiteboard.extraction.configSubtitle', 'Synthesize structural prompts from your creative session')}
              </p>
            </div>

            {/* Model Selector — admin-only (non-admins use the use-case default) */}
            {isAdmin && (
              <div className="mb-10 p-6 bg-highlight rounded-3xl border border-border/40">
                <label className="block text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted mb-4 text-center">
                  {t('whiteboard.extraction.modelLabel', 'Extraction Engine')}
                </label>
                <div className="flex justify-center">
                  <ModelSelectorButton useCase="whiteboard-extraction" variant="header" />
                </div>
                <p className="mt-4 text-xs text-text-muted text-center italic opacity-60">
                  {t('whiteboard.extraction.modelHint', 'Claude Sonnet recommended for optimal literary structure')}
                </p>
              </div>
            )}

            {/* Message count */}
            <div className="flex justify-center mb-8">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-highlight border border-border text-xs font-medium text-text-secondary">
                <span>Total Context:</span>
                <span className="font-bold text-text-primary">
                  {conversationHistory.length} Exchanges
                </span>
              </div>
            </div>

            {/* Start Button */}
            <Button
              variant="cta"
              size="xl"
              fullWidth
              uppercase
              onClick={handleStartExtraction}
              className="rounded-2xl"
            >
              <Sparkles className="w-5 h-5" strokeWidth={2} />
              <span>
                {t('whiteboard.extraction.startButton', 'Initiate Extraction')}
              </span>
            </Button>
          </div>
        </div>
      )}

      {/* PROGRESS STATE: Extraction running */}
      {screenState === 'progress' && (
        <div className="max-w-md w-full bg-panel rounded-[2.5rem] shadow-2xl border border-border/40 p-12 text-center">
          <div className="relative mb-8 inline-block">
            <div className="absolute inset-0 bg-violet-500/20 blur-xl rounded-full animate-pulse" />
            <Loader2 className="w-16 h-16 text-violet-500 animate-spin relative z-10" strokeWidth={1.5} />
          </div>

          <h2 className="text-2xl font-serif font-bold text-text-primary mb-3 tracking-tight">
            {t('whiteboard.extraction.header', 'Synthesizing...')}
          </h2>
          <p className="text-text-secondary font-light mb-8">
            {t('whiteboard.extraction.progressMessage', 'Analyzing narrative structure and key elements')}
          </p>

          {/* Progress animation */}
          <div className="w-full bg-highlight rounded-full h-1.5 mb-6 overflow-hidden">
            <div
              className="bg-violet-500 h-full animate-pulse rounded-full"
              style={{ width: '60%' }}
            />
          </div>

          <div className="inline-block px-4 py-2 rounded-full bg-highlight border border-border text-xs font-medium text-text-secondary">
            Engine: <span className="font-bold text-violet-500">{extractionModel}</span>
          </div>
        </div>
      )}

      {/* COMPLETE STATE: Results view */}
      {screenState === 'complete' && extractedPrompts && (
        <div className="max-w-3xl w-full space-y-8">
          {/* Success Header */}
          <div className="bg-panel rounded-[2.5rem] shadow-2xl border border-border/40 p-10 text-center">
            <div className="inline-flex p-4 rounded-full bg-emerald-500/10 text-emerald-500 mb-6">
              <CheckCircle className="w-8 h-8" strokeWidth={2} />
            </div>
            
            <h2 className="text-3xl font-serif font-bold text-text-primary mb-2 tracking-tight">
              {t('whiteboard.extraction.complete', 'Extraction Complete')}
            </h2>
            <p className="text-lg text-text-secondary font-light mb-8">
              {t('whiteboard.extraction.completeSubtitle', 'Your foundational prompts are ready.')}
            </p>

            {/* Metrics */}
            <div className="flex flex-wrap gap-4 justify-center">
              {extractionMetrics.messagesProcessed !== undefined && (
                <div className="bg-highlight rounded-xl px-4 py-2 border border-border text-xs">
                  <span className="text-text-secondary uppercase tracking-wider font-bold">Messages: </span>
                  <span className="font-bold text-text-primary ml-1">
                    {extractionMetrics.messagesProcessed}
                  </span>
                </div>
              )}
              {extractionMetrics.characterCount !== undefined && extractionMetrics.characterCount > 0 && (
                <div className="bg-highlight rounded-xl px-4 py-2 border border-border text-xs">
                  <span className="text-text-secondary uppercase tracking-wider font-bold">Characters: </span>
                  <span className="font-bold text-text-primary ml-1">
                    {extractionMetrics.characterCount}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Extraction Preview */}
          <div className="bg-panel rounded-[2.5rem] shadow-2xl border border-border/40 p-10">
            <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-8 text-center">
              {t('whiteboard.extraction.prompts', 'Extracted Blueprint')}
            </h3>

            <div className="grid gap-6">
              {/* Series DNA - shown as read-only when series-bound */}
              {isSeriesBound && seriesContext && (
                <div className="p-6 bg-panel rounded-3xl border-2 border-border/60">
                  <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-4">
                    {t('whiteboard.extraction.seriesDna', 'From Series DNA (already defined)')}
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {seriesContext.seriesData.genre && (
                      <span className="px-3 py-1 text-xs rounded-full bg-accent-violet/10 text-accent-violet font-medium">
                        Genre: {seriesContext.seriesData.genre?.name || '—'}
                      </span>
                    )}
                    {seriesContext.seriesData.setting && (
                      <span className="px-3 py-1 text-xs rounded-full bg-accent-violet/10 text-accent-violet font-medium">
                        Setting: {seriesContext.seriesData.setting?.name || '—'}
                      </span>
                    )}
                    {seriesContext.seriesData.audience && (
                      <span className="px-3 py-1 text-xs rounded-full bg-accent-violet/10 text-accent-violet font-medium">
                        Audience: {seriesContext.seriesData.audience?.name || '—'}
                      </span>
                    )}
                    {seriesContext.seriesData.narrative && (
                      <span className="px-3 py-1 text-xs rounded-full bg-accent-violet/10 text-accent-violet font-medium">
                        Narrative
                      </span>
                    )}
                    {seriesContext.seriesData.style && (
                      <span className="px-3 py-1 text-xs rounded-full bg-accent-violet/10 text-accent-violet font-medium">
                        Style: {seriesContext.seriesData.style?.name || '—'}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Suggested Title */}
              {extractedPrompts.suggestedTitle && (
                <div className="p-6 bg-violet-500/5 rounded-3xl border border-violet-500/20">
                  <h4 className="text-[10px] font-bold text-violet-500 uppercase tracking-widest mb-2">
                    Working Title
                  </h4>
                  <p className="text-2xl font-serif font-bold text-text-primary">{extractedPrompts.suggestedTitle}</p>
                </div>
              )}

              {/* Genre + Setting (only when NOT series-bound) */}
              {!isSeriesBound && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {extractedPrompts.genrePrompt && (
                    <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                      <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                        Genre
                      </h4>
                      <p className="text-sm text-text-primary font-light">{extractedPrompts.genrePrompt}</p>
                    </div>
                  )}
                  {extractedPrompts.settingPrompt && (
                    <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                      <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                        Setting
                      </h4>
                      <p className="text-sm text-text-primary font-light">{extractedPrompts.settingPrompt}</p>
                    </div>
                  )}
                </div>
              )}

              {/* World Lore - always shown (defines world consistency) */}
              {extractedPrompts.worldLorePrompt && (
                <div className="p-6 bg-amber-500/5 rounded-3xl border border-amber-500/20">
                  <h4 className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-widest mb-2">
                    {t('worldLore.panel.title', 'World Lore')}
                  </h4>
                  <p className="text-sm text-text-primary font-light leading-relaxed">{extractedPrompts.worldLorePrompt}</p>
                </div>
              )}

              {/* Plot */}
              {extractedPrompts.plotPrompt && (
                <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                  <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                    Core Plot
                  </h4>
                  <p className="text-sm text-text-primary font-light leading-relaxed">{extractedPrompts.plotPrompt}</p>
                </div>
              )}

              {/* Characters */}
              {extractedPrompts.characterPrompts && extractedPrompts.characterPrompts.length > 0 && (
                <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                  <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-4">
                    Key Characters ({extractedPrompts.characterPrompts.length})
                  </h4>
                  <ul className="space-y-3">
                    {extractedPrompts.characterPrompts.map((char, i) => (
                      <li key={i} className="text-sm text-text-primary font-light pl-4 border-l-2 border-violet-500/30">
                        {char}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Audience (only when NOT series-bound) */}
              {!isSeriesBound && extractedPrompts.audiencePrompt && (
                <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                  <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                    Audience
                  </h4>
                  <p className="text-sm text-text-primary font-light">{extractedPrompts.audiencePrompt}</p>
                </div>
              )}

              {/* Narrative (only when NOT series-bound) */}
              {!isSeriesBound && extractedPrompts.narrativePrompt && (
                <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                  <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                    Narrative
                  </h4>
                  <p className="text-sm text-text-primary font-light">{extractedPrompts.narrativePrompt}</p>
                </div>
              )}

              {/* Style (only when NOT series-bound) */}
              {!isSeriesBound && extractedPrompts.stylePrompt && (
                <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                  <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                    Style
                  </h4>
                  <p className="text-sm text-text-primary font-light">{extractedPrompts.stylePrompt}</p>
                </div>
              )}

              {/* Section Structure */}
              {extractedPrompts.sectionPrompt && (
                <div className="p-6 bg-highlight rounded-3xl border border-border/40">
                  <h4 className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">
                    Section Structure
                  </h4>
                  <p className="text-sm text-text-primary font-light">{extractedPrompts.sectionPrompt}</p>
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-4 justify-center pt-8">
            <Button
              variant="cta"
              size="lg"
              uppercase
              onClick={handleStartBookCreator}
              disabled={isNavigating}
              isLoading={isNavigating}
              className="rounded-2xl px-8"
            >
              {!isNavigating && <BookOpen className="w-5 h-5" strokeWidth={2} />}
              {isNavigating
                ? t('whiteboard.extraction.navigating', 'Loading...')
                : t('whiteboard.extraction.startBookCreator', 'Launch Book Creator')}
            </Button>

            <button
              onClick={handleBackToConfig}
              disabled={isNavigating || isRefining}
              className={cn(
                "px-8 py-4 rounded-2xl transition-all flex items-center justify-center gap-3 bg-highlight border border-border text-text-secondary hover:text-text-primary hover:border-violet-500/30",
                (isNavigating || isRefining) && "opacity-50 cursor-not-allowed"
              )}
            >
              <Sparkles className="w-5 h-5" strokeWidth={2} />
              <span className="font-bold text-xs tracking-[0.2em] uppercase">
                {t('whiteboard.extraction.reExtract', 'Re-Extract')}
              </span>
            </button>

            <button
              onClick={handleRefineInChat}
              disabled={isRefining}
              className="px-8 py-4 rounded-2xl transition-all flex items-center justify-center gap-3 border border-transparent text-text-muted hover:text-text-secondary hover:bg-highlight/50"
            >
              {isRefining ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <MessageSquare className="w-5 h-5" strokeWidth={2} />
              )}
              <span className="font-bold text-xs tracking-[0.2em] uppercase">
                {isRefining
                  ? t('whiteboard.refinement.refining', 'Returning...')
                  : t('whiteboard.refinement.refineInChat', 'Refine in Chat')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ERROR STATE */}
      {screenState === 'error' && extractionError && (
        <div className="max-w-md w-full bg-panel rounded-[2.5rem] shadow-2xl border border-red-500/20 p-10 text-center">
          <div className="inline-flex p-4 rounded-full bg-red-500/10 text-red-500 mb-6">
            <AlertCircle className="w-8 h-8" strokeWidth={2} />
          </div>

          <h2 className="text-xl font-serif font-bold text-red-500 mb-2">
            {t('whiteboard.extractionError.title', 'Extraction Failed')}
          </h2>

          <p className="text-text-secondary font-light mb-8">
            {extractionError.message}
          </p>

          <div className="space-y-4">
            {extractionError.canRetry && (
              <button
                onClick={handleRetry}
                className="w-full py-4 rounded-2xl bg-highlight border border-border text-text-primary hover:border-red-500/30 font-bold text-xs tracking-[0.2em] uppercase transition-all"
              >
                {t('whiteboard.extractionError.retry', 'Retry')}
              </button>
            )}

            <button
              onClick={handleBackToConfig}
              className="w-full py-4 rounded-2xl border border-transparent text-text-muted hover:text-text-primary font-bold text-xs tracking-[0.2em] uppercase transition-all"
            >
              {t('whiteboard.extraction.backToConfig', 'Change Model')}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <TwoColumnLayout
        floatingMenu={{
          text: t('whiteboard.extraction.title', 'Phase 2: Extraktion'),
          badge:
            screenState === 'complete'
              ? { text: t('whiteboard.extraction.completeBadge', 'Fertig'), color: 'success' }
              : screenState === 'progress'
              ? { text: t('whiteboard.extraction.extractingBadge', 'Extrahiert...'), color: 'primary' }
              : undefined,
        }}
        leftContent={
          <UnifiedPageBase
            isCollapsed={leftCollapsed}
            otherPanelCollapsed={rightCollapsed}
            width={leftWidth}
            onToggleCollapse={toggleLeft}
            panelSide="left"
            metadata={{ title: t('whiteboard.extraction.title', 'Extraktion') }}
            hideHeader={true}
          >
            {renderMainContent()}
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
            hideHeader={false}
            variant="flush"
            hideTabsWhenSingle={true}
            metadata={{
              title: t('whiteboard.sidepanel.title', 'Buchstruktur'),
              badge: <ReadinessScoreBar score={readinessScore} />,
            }}
          />
        }
        externalCollapseState={{
          leftCollapsed,
          rightCollapsed,
          toggleLeft,
          toggleRight,
          handleResize,
          swapPanels,
        }}
      />
    </ScreenLayout>
  );
}

// Loading fallback for Suspense (required for useSearchParams in usePromptOverrides hook)
function LoadingFallback() {
  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <div className="min-h-screen flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
        <p className="mt-4 text-text-secondary">Loading Extraction...</p>
      </div>
    </ScreenLayout>
  );
}

// Default export with Suspense wrapper for useSearchParams compatibility
export default function ExtractionProgressPage() {
  return (
    <OfflineGate>
      <Suspense fallback={<LoadingFallback />}>
        <ExtractionProgressContent />
      </Suspense>
    </OfflineGate>
  );
}
