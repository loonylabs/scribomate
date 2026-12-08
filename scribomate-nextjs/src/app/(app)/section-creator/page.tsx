'use client';

/**
 * SectionCreatorScreen - Next.js Migration
 *
 * Section/Chapter content creation with AI wizard.
 * 5-step wizard: Beats → Drafts → Critique → Rewrite → Summary
 * Uses Working Directory pattern with Archive system for per-section storage.
 *
 * Layout matches BookCreator:
 * - ScreenLayout with no header
 * - TwoColumnLayout with UnifiedPageBase (left) and UnifiedSidepanel (right)
 * - 3 tabs in sidepanel: Wizard, JSON, Import/Export
 */
import React, { useState, useCallback, useMemo, useEffect, useRef, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Music,
  FileEdit,
  Check,
  Loader2,
  Sparkles,
  Eye,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { TwoColumnLayout } from '@/components/layout/TwoColumnLayout';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { WorldProvider } from '@/lib/contexts/WorldContext';
import { SectionProvider } from '@/lib/contexts/SectionContext';
import { AudioPlayerProvider } from '@/lib/contexts/AudioPlayerContext';
import { cn } from '@/lib/utils';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { ChatInput } from '@/components/shared/ChatInput';
import { CommandInput } from '@/components/shared/CommandInput';
import { ModelSelectorButton } from '@/components/shared/ModelSelectorButton';
import { EntityCard } from '@/components/shared/cards/EntityCard';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';
import { useAutoFoldSidepanel } from '@/lib/hooks/useAutoFoldSidepanel';
import { useContentDialog } from '@/lib/hooks/useContentDialog';
import { WizardStepContainer } from '@/components/shared/wizards';
import { useWizard } from '@/lib/hooks/wizard/useWizard';
import {
  SECTION_CREATOR_STEPS,
  SECTION_CREATOR_STEP_CONFIG,
  sectionCreatorStepToUseCase,
  getStepIndex,
  type SectionCreatorStep,
} from '@/lib/config/wizard';
import {
  createSectionCreatorSidepanelConfig,
  createSectionCreatorSidepanelData,
} from '@/components/SectionCreator/sidepanel';
import {
  useSectionCreator,
  useWizardOperations,
} from '@/lib/hooks/sectionCreator';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { useSeries } from '@/lib/contexts/SeriesContext';
import type { WizardStep, BeatSuggestion, SectionDraft, CritiqueCategoryResult } from '@/types/ScribomateBookData';
import { logger } from '@/lib/logging';

// Glass container style
const glassContainerClass = "rounded-3xl bg-panel/50 backdrop-blur-xl border border-border/40 shadow-2xl";

function SectionCreatorContent() {
  const router = useRouter();
  const { t } = useTranslation();

  // Load book from URL - this is the source of truth for which book we're editing
  const { bookId: urlBookId, isLoading: isBookLoading, isReady: isBookReady, error: bookError } = useBookFromUrl({
    required: true,
    redirectTo: '/',
  });

  const { data: bookData, isLoading: isStorageLoading, seriesId, syncedBookId } = useScribomateBookStorage();
  const { getSelectedModel } = useModelSelection();

  // Load series data when book is ready (for series-level entities in prompts).
  // Reads seriesId from the storage context (populated by useBookFromUrl's
  // syncFromServer) instead of issuing a redundant GET /api/books/[id].
  const { currentSeries, loadSeriesById } = useSeries();
  const seriesLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!urlBookId || !isBookReady || seriesLoadedRef.current === urlBookId) return;
    // Wait for storage context to finish syncing this book.
    if (syncedBookId !== urlBookId) return;
    if (seriesId) {
      void loadSeriesById(seriesId);
    }
    seriesLoadedRef.current = urlBookId;
  }, [urlBookId, isBookReady, syncedBookId, seriesId, loadSeriesById]);
  // Use Section Creator hooks
  const sectionCreator = useSectionCreator();

  // Use the new shared wizard hook
  const wizard = useWizard<SectionCreatorStep>({
    steps: SECTION_CREATOR_STEPS,
    initialStep: 'beats',
    storageKey: 'sectionCreator',
    tourConfig: {
      prefix: 'tour:sectioncreator:step:',
      feature: 'section-creator',
    },
    onComplete: () => {
      // Auto-advance to next section when wizard completes
      const currentSections = sectionCreator.sections;
      const currentSectionId = sectionCreator.selectedSectionId;
      const currentIndex = currentSections.findIndex(
        s => (s._id || s.name) === currentSectionId
      );
      if (currentIndex >= 0 && currentIndex < currentSections.length - 1) {
        const nextSection = currentSections[currentIndex + 1];
        sectionCreator.selectSection(nextSection._id || nextSection.name);
        wizard.goToStep('beats');
      }
    },
  });

  // Pass wizard state setters to operations to share loading state
  const operations = useWizardOperations({
    setIsLoading: wizard.setIsLoading,
    setError: (error: string | undefined) => wizard.setError(error ?? null),
  });

  // Local state
  const [prompt, setPrompt] = useState('');
  // Rewrite state - used for rewrite via ContentDialog
  const [selectedCategoryForRewrite, setSelectedCategoryForRewrite] = useState<CritiqueCategoryResult | null>(null);
  const [isRewriting, setIsRewriting] = useState(false);
  // Critique generation state - used for critique via ContentDialog
  const [isGeneratingCritique, setIsGeneratingCritique] = useState(false);


  // Layout state - use hook for coordinated collapse with auto-display mode
  const {
    leftCollapsed,
    rightCollapsed,
    leftWidth,
    toggleLeft,
    toggleRight,
    handleResize,
    swapPanels,
    autoDisplayTrigger,
    autoDisplayTriggerRight,
    restoreFromAutoDisplay,
  } = useTwoColumnCollapse({
    defaultLeftWidth: 60,
    enableAutoDisplayMode: true,
  });

  // Sidepanel tab state for auto-expand on Export tab
  const [activeSidepanelTab, setActiveSidepanelTab] = useState<string>('visualization');
  const previousSidepanelTabRef = useRef<string>('visualization');

  // Handle sidepanel tab changes with auto-expand logic
  const handleSidepanelTabChange = useCallback((tabId: string) => {
    const previousTab = previousSidepanelTabRef.current;
    previousSidepanelTabRef.current = tabId;
    setActiveSidepanelTab(tabId);

    // Auto-expand right panel when switching TO export tab
    if (tabId === 'exportPublishing' && previousTab !== 'exportPublishing') {
      autoDisplayTriggerRight();
    }
    // Restore normal layout when switching AWAY from export tab
    else if (tabId !== 'exportPublishing' && previousTab === 'exportPublishing') {
      restoreFromAutoDisplay();
    }
  }, [autoDisplayTriggerRight, restoreFromAutoDisplay]);

  // Panel type for sidepanel (without trailing 's')
  // Note: 'critique' panel still exists in sidepanel for visualization,
  // but is no longer a wizard step
  type SidepanelPanelId = 'beat' | 'draft' | 'critique' | 'summary';

  // Auto-fold sidepanel state - controls which panel is expanded in the sidepanel
  const {
    state: autoFoldState,
    expandStep: expandPanel,
    toggleStep: togglePanel,
  } = useAutoFoldSidepanel<SidepanelPanelId>({});

  // Map wizard step to sidepanel panel id (beats → beat, drafts → draft, etc.)
  const wizardStepToPanelId = (step: SectionCreatorStep): SidepanelPanelId => {
    const mapping: Record<SectionCreatorStep, SidepanelPanelId> = {
      'beats': 'beat',
      'drafts': 'draft',
      'summary': 'summary',
    };
    return mapping[step];
  };

  // Track previous loading state for auto-display trigger detection
  const previousLoadingRef = useRef<boolean>(false);

  // Sections from book data
  const sections = sectionCreator.sections;
  const selectedSection = sectionCreator.selectedSection;
  const selectedSectionId = sectionCreator.selectedSectionId;

  // Working directory data
  const currentBeat = sectionCreator.getCurrentBeat();
  const currentDraft = sectionCreator.getCurrentDraft();
  const currentCritiqueCategories = sectionCreator.getCurrentCritiqueCategories();
  const currentRewrite = sectionCreator.getCurrentRewrite();
  const currentSummary = sectionCreator.getCurrentSummary();
  const refinedContent = sectionCreator.getRefinedContent();

  // Suggestions
  const beatSuggestions = sectionCreator.beatSuggestions;
  const draftSuggestions = sectionCreator.draftSuggestions;
  const critiqueCategories = sectionCreator.critiqueCategories;

  // ContentDialog state for sidepanel (lifted from VisualizationContent to persist across re-renders)
  // This ensures the dialog stays open when critique generation completes and re-renders occur
  // Single ContentDialog - accessed via sidepanel View/Edit buttons on Draft panel
  const { dialogState: sidepanelDialogState, openContentViewer: openSidepanelContentViewer, closeContentViewer: closeSidepanelContentViewer, updateContent: updateSidepanelContent } = useContentDialog();

  // Get current step items based on wizard step
  // Note: critique is no longer a wizard step, it's on-demand via ContentDialog
  const currentItems = useMemo(() => {
    switch (wizard.currentStep) {
      case 'beats':
        return beatSuggestions;
      case 'drafts':
        return draftSuggestions;
      default:
        return [];
    }
  }, [wizard.currentStep, beatSuggestions, draftSuggestions]);

  // Auto-display mode: Detect generation completion and trigger collapse
  // Skip when ContentDialog is open (e.g., during critique generation from dialog)
  useEffect(() => {
    const wasLoading = previousLoadingRef.current;
    const isNowLoading = wizard.isLoading;

    // Generation complete: was loading, now not loading
    if (wasLoading === true && isNowLoading === false) {
      // Don't trigger auto-display if ContentDialog is open
      // (user is viewing/editing content and shouldn't be interrupted)
      if (sidepanelDialogState.visible) {
        logger.debug('Skipping auto-display - ContentDialog is open', { context: 'AutoDisplayMode' });
      } else if (currentItems.length > 0) {
        logger.debug('Generation complete, triggering auto display', { context: 'AutoDisplayMode', metadata: { step: wizard.currentStep } });
        autoDisplayTrigger();
      }
    }

    // Update previous state for next comparison
    previousLoadingRef.current = isNowLoading;
  }, [wizard.isLoading, wizard.currentStep, currentItems.length, autoDisplayTrigger, sidepanelDialogState.visible]);

  // Auto-select first section if none selected
  useEffect(() => {
    if (!selectedSectionId && sections.length > 0) {
      const firstSection = sections[0];
      const id = firstSection._id || firstSection.name;
      sectionCreator.selectSection(id);
    }
  }, [selectedSectionId, sections, sectionCreator]);

  // Handle generate based on current step
  // Note: 'critique' and 'rewrite' are now handled via ContentDialog, not as wizard steps
  const handleGenerate = useCallback(async () => {
    const model = getSelectedModel(sectionCreatorStepToUseCase(wizard.currentStep)) || undefined;

    switch (wizard.currentStep) {
      case 'beats':
        await operations.generateBeats(prompt, model);
        setPrompt('');
        break;
      case 'drafts':
        if (currentBeat) {
          await operations.generateDrafts(currentBeat.beat, model);
        }
        break;
      case 'summary':
        await operations.generateSummary(model);
        break;
    }
  }, [wizard.currentStep, prompt, currentBeat, operations, getSelectedModel]);

  // Handle generate critique from ContentDialog
  // This is called when user clicks "Generate Critique" in the Text Analysis panel
  const handleGenerateCritique = useCallback(async () => {
    const model = getSelectedModel('generate-critique') || undefined;
    setIsGeneratingCritique(true);
    try {
      await operations.critiqueDraft(undefined, model);
    } finally {
      setIsGeneratingCritique(false);
    }
  }, [operations, getSelectedModel]);

  const handleRewriteFromDialog = useCallback(async (category: CritiqueCategoryResult) => {
    const model = getSelectedModel('generate-rewrite' as any) || undefined;
    setIsRewriting(true);
    setSelectedCategoryForRewrite(category);
    try {
      const result = await operations.rewriteFocused(category, undefined, model);
      // Update ContentDialog content with the new rewrite
      if (result?.draft?.content) {
        updateSidepanelContent(result.draft.content);
      }
    } finally {
      setIsRewriting(false);
    }
  }, [operations, getSelectedModel, updateSidepanelContent]);

  // Handle select beat (with auto-display restore and auto-fold)
  const handleSelectBeat = useCallback((beat: BeatSuggestion) => {
    sectionCreator.selectBeat(beat);
    // Restore layout from auto-display mode when user selects an item
    restoreFromAutoDisplay();
    // Auto-fold sidepanel: Expand the beat panel
    expandPanel('beat');
  }, [sectionCreator, restoreFromAutoDisplay, expandPanel]);

  // Handle select draft (with auto-display restore and auto-fold)
  const handleSelectDraft = useCallback((draft: SectionDraft) => {
    sectionCreator.selectDraft(draft);
    // Restore layout from auto-display mode when user selects an item
    restoreFromAutoDisplay();
    // Auto-fold sidepanel: Expand the draft panel
    expandPanel('draft');
  }, [sectionCreator, restoreFromAutoDisplay, expandPanel]);

  // Handle select critique category for rewrite (with auto-display restore and auto-fold)
  const handleSelectCategory = useCallback((category: CritiqueCategoryResult) => {
    setSelectedCategoryForRewrite(category);
    sectionCreator.selectCritiqueCategory(category);
    // Restore layout from auto-display mode when user selects an item
    restoreFromAutoDisplay();
    // Auto-fold sidepanel: Expand the critique panel
    expandPanel('critique');
  }, [sectionCreator, restoreFromAutoDisplay, expandPanel]);

  // Handle section selection - always reset to beats step when switching sections
  // This matches the behavior of onComplete which also resets to 'beats' when advancing
  const handleSelectSection = useCallback((sectionId: string) => {
    sectionCreator.selectSection(sectionId);
    wizard.goToStep('beats');
    setPrompt('');
    setSelectedCategoryForRewrite(null);
  }, [sectionCreator, wizard]);


  // Handle jump to step
  const handleJumpToStep = useCallback((step: WizardStep) => {
    // Filter out 'rewrite' which is no longer a wizard step (handled via ContentDialog)
    if (step !== 'rewrite' && SECTION_CREATOR_STEPS.includes(step as SectionCreatorStep)) {
      wizard.goToStep(step as SectionCreatorStep);
      setPrompt('');
    }
  }, [wizard]);

  // Check if step needs prompt input
  // Note: 'critique' and 'rewrite' are now via ContentDialog, not wizard steps
  const needsPrompt = wizard.currentStep === 'beats' || wizard.currentStep === 'drafts';

  // Check if can generate
  // Note: 'critique' and 'rewrite' are now via ContentDialog, not wizard steps
  const canGenerate = useMemo(() => {
    if (wizard.isLoading) return false;
    switch (wizard.currentStep) {
      case 'beats': {
        // First section can always generate beats
        if (!selectedSectionId) return false;
        const getSectionId = (s: any) => s.id || s._id || s.name;
        const currentIndex = sections.findIndex(s => getSectionId(s) === selectedSectionId);
        if (currentIndex <= 0) return true; // First section or not found
        // Subsequent sections require previous section to have summary
        const previousSection = sections[currentIndex - 1];
        return sectionCreator.getSectionProgress(getSectionId(previousSection)).hasSummary;
      }
      case 'drafts':
        return !!currentBeat;
      case 'summary':
        // Summary can be generated from draft (with or without critique/rewrite)
        return !!currentDraft || !!refinedContent;
      default:
        return false;
    }
  }, [wizard.currentStep, wizard.isLoading, currentBeat, currentDraft, refinedContent, selectedSectionId, sections, sectionCreator]);

  // Get section progress for sidepanel
  // For SELECTED section: use Working Directory
  // For OTHER sections: use Archive (finalizedSections)
  const getSectionProgress = useCallback((sectionId: string) => {
    const isSelected = sectionId === selectedSectionId;

    if (isSelected) {
      // Use Working Directory for current section
      return {
        hasBeat: !!currentBeat,
        hasDraft: !!currentDraft,
        hasCritique: currentCritiqueCategories.length > 0,
        hasRewrite: !!currentRewrite,
        hasSummary: !!currentSummary,
      };
    } else {
      // Use Archive for other sections
      const progress = sectionCreator.getSectionProgress(sectionId);
      return {
        hasBeat: progress.hasBeat,
        hasDraft: progress.hasDraft,
        hasCritique: progress.hasCritique,
        hasRewrite: progress.hasRewrite,
        hasSummary: progress.hasSummary,
      };
    }
  }, [sectionCreator, selectedSectionId, currentBeat, currentDraft, currentCritiqueCategories, currentRewrite, currentSummary]);

  // Get section archive data for sidepanel panels
  // For SELECTED section: use Working Directory
  // For OTHER sections: use Archive (finalizedSections)
  const getSectionArchive = useCallback((sectionId: string) => {
    const isSelected = sectionId === selectedSectionId;

    if (isSelected) {
      // Use Working Directory for current section
      return {
        beat: currentBeat || undefined,
        draft: currentDraft || undefined,
        critiqueCategories: currentCritiqueCategories.length > 0 ? currentCritiqueCategories : undefined,
        rewrite: currentRewrite || undefined,
        summary: currentSummary || undefined,
      };
    } else {
      // Use Archive for other sections
      const archive = sectionCreator.getArchive(sectionId);
      if (!archive) return {};
      return {
        beat: archive.beat || undefined,
        draft: archive.draft || undefined,
        critiqueCategories: archive.critiqueCategories || undefined,
        rewrite: archive.rewrite || undefined,
        summary: archive.summary || undefined,
      };
    }
  }, [sectionCreator, selectedSectionId, currentBeat, currentDraft, currentCritiqueCategories, currentRewrite, currentSummary]);

  // Create sidepanel config and data
  const sidepanelConfig = useMemo(
    () => createSectionCreatorSidepanelConfig(),
    []
  );

  // Note: Edit/Delete callbacks are now handled internally in VisualizationContent
  // via useSection context (Book Creator pattern with createUpdateFn/createRemoveFn factories)

  const sidepanelData = useMemo(
    () => createSectionCreatorSidepanelData({
      visualization: {
        sections,
        selectedSectionId: selectedSectionId ?? null,
        currentStep: wizard.currentStep,
        onSelectSection: handleSelectSection,
        onJumpToStep: handleJumpToStep,
        getSectionProgress,
        getSectionArchive,
        // Auto-fold integration
        expandedPanelId: autoFoldState.expandedStep,
        onTogglePanel: togglePanel,
        // Critique generation (for ContentDialog in sidepanel)
        onGenerateCritique: handleGenerateCritique,
        isGeneratingCritique,
        // Rewrite from critique category (for ContentDialog in sidepanel)
        onRewriteCategory: handleRewriteFromDialog,
        rewritingCategoryId: isRewriting ? selectedCategoryForRewrite?.id : null,
        // Lifted ContentDialog state (persists across re-renders)
        dialogState: sidepanelDialogState,
        openContentViewer: openSidepanelContentViewer,
        closeContentViewer: closeSidepanelContentViewer,
      },
      exportPublishing: {
        bookId: urlBookId ?? undefined, // Pass bookId for ExportStudio
      },
    }),
    [sections, selectedSectionId, wizard.currentStep, handleSelectSection, handleJumpToStep, getSectionProgress, getSectionArchive, autoFoldState.expandedStep, togglePanel, handleGenerateCritique, isGeneratingCritique, handleRewriteFromDialog, isRewriting, selectedCategoryForRewrite?.id, sidepanelDialogState, openSidepanelContentViewer, closeSidepanelContentViewer, urlBookId]
  );

  // Render step content based on current wizard step
  const renderStepContent = () => {
    // Get step config from centralized wizard configuration
    const currentStep = wizard.currentStep;
    const config = SECTION_CREATOR_STEP_CONFIG[currentStep];
    const stepIndex = getStepIndex(SECTION_CREATOR_STEPS, currentStep);
    const resultsElementId = `wizard-results-${currentStep}`;

    return (
      <div className="h-full flex flex-col p-6 overflow-y-auto">
        {/* CommandInput - wrapped with spacing to match Book Creator */}
        <div className="shrink-0 mb-6">
          {/* For steps that need prompt input: use dynamic CommandInput */}
          {needsPrompt ? (
            <>
              <CommandInput
                value={prompt}
                onChange={setPrompt}
                onSubmit={handleGenerate}
                useCase={sectionCreatorStepToUseCase(currentStep)}
                placeholder={t('sectionCreator.promptPlaceholder', 'Add specific instructions...')}
                isLoading={wizard.isLoading}
                isDisabled={wizard.isLoading || !canGenerate}
                promptRequired={false}
                title={`${stepIndex}. ${t(config.labelKey, config.label ?? '')}`}
                subtitle={
                  <>
                    {t(config.descriptionKey, config.description ?? '')}
                    {selectedSection && (
                      <span className="text-violet-500 font-medium">
                        {' '}- "{selectedSection.name}"
                      </span>
                    )}
                  </>
                }
                isCollapsed={
                  (currentStep === 'beats' && beatSuggestions.length > 0) ||
                  (currentStep === 'drafts' && draftSuggestions.length > 0)
                }
                minHeight={66}
              />

              {/* Context display for drafts step */}
              {currentStep === 'drafts' && currentBeat && (
                <div className="px-6 py-4 bg-violet-500/5 border-b border-border/40">
                  <p className="text-xs font-bold tracking-widest uppercase text-violet-500 mb-1">
                    {t('sectionCreator.basedOnBeat', 'Contextual Foundation')}:
                  </p>
                  <p className="text-sm font-serif italic text-text-secondary">
                    {currentBeat.title} — {currentBeat.beat.goal}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              {/* For steps without prompt: CommandInput header-only mode with full-width button */}
              <CommandInput
                onSubmit={handleGenerate}
                useCase={sectionCreatorStepToUseCase(currentStep)}
                isLoading={wizard.isLoading}
                isDisabled={wizard.isLoading || !canGenerate}
                title={`${stepIndex}. ${t(config.labelKey, config.label ?? '')}`}
                subtitle={
                  <>
                    {t(config.descriptionKey, config.description ?? '')}
                    {selectedSection && (
                      <span className="text-violet-500 font-medium">
                        {' '}- "{selectedSection.name}"
                      </span>
                    )}
                  </>
                }
                isCollapsed={
                  currentStep === 'summary' && !!refinedContent
                }
                sendButtonText={t(`sectionCreator.steps.${currentStep}.generate`, `Generate ${config.label}`)}
                minHeight={66}
              />
            </>
          )}
        </div>

        {/* Results Section - directly rendered like Book Creator, no extra title/header */}
        <div id={resultsElementId} className="flex-1 space-y-4">
          {/* Beats Results */}
          {wizard.currentStep === 'beats' && (
            <>
              {beatSuggestions.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center py-16">
                  <div className="text-text-muted">
                    <Sparkles className="w-16 h-16 mx-auto mb-4 opacity-20" strokeWidth={1} />
                    <p className="font-light italic tracking-wide">{t('sectionCreator.noBeats', 'Generate story moments to proceed')}</p>
                  </div>
                </div>
              ) : (
                beatSuggestions.map((beat) => (
                  <EntityCard
                    key={beat.id}
                    entityType="beat"
                    item={beat as unknown as Record<string, unknown>}
                    isSelected={currentBeat?.id === beat.id}
                    onSelect={() => handleSelectBeat(beat)}
                    onSelectAndContinue={() => {
                      handleSelectBeat(beat);
                      wizard.nextStep();
                    }}
                  />
                ))
              )}
            </>
          )}

          {/* Drafts Results */}
          {wizard.currentStep === 'drafts' && (
            <>
              {draftSuggestions.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center py-16">
                  <div className="text-text-muted">
                    <Sparkles className="w-16 h-16 mx-auto mb-4 opacity-20" strokeWidth={1} />
                    <p className="font-light italic tracking-wide">
                      {currentBeat
                        ? t('sectionCreator.noDrafts', 'Generate drafts to see suggestions')
                        : t('sectionCreator.selectBeatFirst', 'Select a moment first')}
                    </p>
                  </div>
                </div>
              ) : (
                draftSuggestions.map((draft) => (
                  <EntityCard
                    key={draft.id}
                    entityType="draft"
                    item={draft as unknown as Record<string, unknown>}
                    isSelected={currentDraft?.id === draft.id}
                    onSelect={() => handleSelectDraft(draft)}
                    onSelectAndContinue={() => {
                      handleSelectDraft(draft);
                      wizard.nextStep();
                    }}
                    borderRadius="rounded-xl"
                  />
                ))
              )}
            </>
          )}

          {/* Summary Result */}
          {wizard.currentStep === 'summary' && (
            <div className="bg-panel p-8 rounded-3xl border border-border/40 shadow-2xl">
              {currentSummary ? (
                <div className="space-y-8">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                      <Check className="w-5 h-5 text-emerald-500" strokeWidth={2.5} />
                    </div>
                    <h4 className="text-xl font-serif font-bold text-text-primary tracking-tight">
                      {t('sectionCreator.sectionComplete', 'Section Achieved')}
                    </h4>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {currentSummary.characters && currentSummary.characters.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted">
                          {t('sectionCreator.summary.characters', 'Cast')}
                        </h5>
                        <p className="text-base text-text-primary font-light">
                          {currentSummary.characters.join(', ')}
                        </p>
                      </div>
                    )}
                    {currentSummary.locations && currentSummary.locations.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted">
                          {t('sectionCreator.summary.locations', 'Atmosphere')}
                        </h5>
                        <p className="text-base text-text-primary font-light">
                          {currentSummary.locations.join(', ')}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="h-px bg-border/20 w-full" />

                  {currentSummary.plotProgression && (
                    <div className="space-y-2">
                      <h5 className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted">
                        {t('sectionCreator.summary.plotProgression', 'Narrative Shift')}
                      </h5>
                      <p className="text-base text-text-primary font-light leading-relaxed">
                        {currentSummary.plotProgression}
                      </p>
                    </div>
                  )}
                  
                  {/* ... additional summary fields simplified for editorial feel ... */}
                </div>
              ) : (
                <div className="text-center py-12">
                  <Sparkles className="w-16 h-16 mx-auto mb-4 opacity-20" strokeWidth={1} />
                  <p className="text-text-muted font-light italic">
                    {refinedContent
                      ? t('sectionCreator.noSummary', 'Synthesize summary to finalize section')
                      : t('sectionCreator.needContent', 'Awaiting finalized content')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Show loading state while book is being loaded from URL
  if (isBookLoading || !isBookReady) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <Loader2 className="w-12 h-12 animate-spin text-violet-500 mb-6" />
          <p className="text-text-muted font-light tracking-widest uppercase text-xs">
            {t('sectionCreator.loadingBook', 'Loading book...')}
          </p>
        </div>
      </ScreenLayout>
    );
  }

  // Show error state if book loading failed
  if (bookError) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <p className="text-red-500 mb-4">{bookError}</p>
          <button
            onClick={() => router.push('/')}
            className="text-violet-500 hover:underline"
          >
            {t('common.backToHome', 'Back to Home')}
          </button>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <TwoColumnLayout
        floatingMenu={{
          text: selectedSection
            ? `${t('sectionCreator.section', 'Folio')}: ${selectedSection.name}`
            : t('sectionCreator.title', 'Section Creator'),
          badge: wizard.isLoading
            ? { text: t('sectionCreator.generating', 'Drafting...'), color: 'primary' as const, pulse: true }
            : undefined,
        }}
        leftContent={
          <UnifiedPageBase
            isCollapsed={leftCollapsed}
            otherPanelCollapsed={rightCollapsed}
            width={leftWidth}
            onToggleCollapse={toggleLeft}
            panelSide="left"
            metadata={{ title: 'Creator' }}
            hideHeader={true}
            disableScroll={true}
          >
            {renderStepContent()}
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
            hideTabsWhenSingle={false}
            activeTab={activeSidepanelTab}
            onTabChange={handleSidepanelTabChange}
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

// Wrap in Suspense with required providers for static generation compatibility
export default function SectionCreatorPage() {
  return (
    <BetaGuard>
      <OfflineGate>
        <Suspense fallback={
          <div className="min-h-screen flex flex-col items-center justify-center bg-background">
            <Loader2 className="w-12 h-12 animate-spin text-violet-500 mb-6" />
            <p className="text-text-muted font-light tracking-widest uppercase text-xs">Preparing Workspace...</p>
          </div>
        }>
          <AudioPlayerProvider>
            <WorldProvider>
              <SectionProvider>
                <SectionCreatorContent />
              </SectionProvider>
            </WorldProvider>
          </AudioPlayerProvider>
        </Suspense>
      </OfflineGate>
    </BetaGuard>
  );
}