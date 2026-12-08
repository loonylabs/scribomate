'use client';

/**
 * BookCreatorScreen - Next.js Migration
 *
 * Book creation wizard with step-by-step entity creation.
 * Uses TwoColumnLayout with StepContentArea (left) and UnifiedSidepanel (right).
 */
import React, { useState, useCallback, useMemo, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Sparkles,
  Users,
  MapPin,
  Target,
  Pen,
  UserCircle,
  FileText,
  Check,
  Loader2,
  ArrowRightCircle,
  Globe,
  Lock,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { TwoColumnLayout } from '@/components/layout/TwoColumnLayout';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { WorldProvider, useWorld } from '@/lib/contexts/WorldContext';
import { SectionProvider } from '@/lib/contexts/SectionContext';
import { useAuth } from '@/lib/contexts/AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { cn } from '@/lib/utils';
import {
  createBookCreatorSidepanelConfig,
  createBookCreatorSidepanelData,
} from '@/components/BookCreator/sidepanel';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { CommandInput } from '@/components/shared/CommandInput';
import { EntityCard } from '@/components/shared/cards/EntityCard';
import { AddAllActionBar } from '@/components/shared/wizards/AddAllActionBar';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useBookCreator } from '@/lib/hooks/bookCreator/useBookCreator';
import {
  BOOK_CREATOR_STEPS,
  BOOK_CREATOR_STEP_CONFIG,
  bookCreatorStepToUseCase,
  type BookCreatorStep,
} from '@/lib/config/wizard';
import { useBookPinning } from '@/lib/hooks/bookCreator/useBookPinning';
import { useOverrideConsumption } from '@/lib/hooks/bookCreator/useOverrideConsumption';
import { usePromptOverrides } from '@/lib/hooks/usePromptOverrides';
import { useAutoScrollToResults } from '@/lib/hooks/useAutoScrollToResults';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';
import { useAutoFoldSidepanel } from '@/lib/hooks/useAutoFoldSidepanel';
import { useFirstVisitTour } from '@/lib/hooks/judy';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { useEnsureBookWorld } from '@/lib/hooks/useEnsureBookWorld';
import { useEnsureSeries } from '@/lib/hooks/useEnsureSeries';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { isSeriesLevelStep, SERIES_LEVEL_FIELDS } from '@/lib/hooks/useBookSeriesData';
import { PANEL_ORDER } from '@/lib/config/entities/summary.config';
import { OverrideIndicatorBadge } from '@/components/BookCreator/OverrideIndicatorBadge';
import { logger } from '@/lib/logging';
import type {
  Genre,
  Setting,
  Audience,
  Plot,
  Narrative,
  Style,
  Character,
  Section,
  EntityType,
} from '@/lib/services/bookCreator.service';
import type { WorldLore } from '@/types/world-lore.types';

// Book type options for the first step
// Uses snake_case English IDs matching BookType enum
// Labels and descriptions are fetched via i18n in the component
const BOOK_TYPE_OPTIONS = [
  { id: 'childrens_book', icon: 'book-open-variant' },
  { id: 'young_adult', icon: 'account-school' },
  { id: 'novel', icon: 'book' },
] as const;

// Container style using Whiteboard design tokens - solid darker appearance
const containerClass = "rounded-3xl bg-panel border border-border/40 shadow-sm";

// Helper to check if a step is an entity type (can generate via useBookCreator)
// Note: worldLore has its own separate flow and is NOT included here
const isEntityStep = (step: BookCreatorStep): step is EntityType => {
  return ['genre', 'setting', 'audience', 'plot', 'narrative', 'style', 'character', 'section'].includes(step);
};

// Generic entity item type (excludes WorldLore which has separate handling)
type EntityItem = Genre | Setting | Audience | Plot | Narrative | Style | Character | Section;

// Step content component
interface StepContentProps {
  step: BookCreatorStep;
  stepIndex: number; // For displaying step number (1-indexed)
  items: EntityItem[];
  selectedItem: EntityItem | null;
  onSelect: (item: EntityItem) => void;
  onGenerate: () => void;
  isLoading: boolean;
  prompt: string;
  onPromptChange: (value: string) => void;
  onSelectAndContinue?: (item: EntityItem) => void;
  // Multi-select props for characters and sections
  allowMultiSelect?: boolean;
  isItemAdded?: (item: EntityItem) => boolean;
  onAddItem?: (item: EntityItem) => void;
  // Action bar for multi-select (Add All button)
  actionBar?: React.ReactNode;
  // Pin functionality
  isPinned?: (item: EntityItem) => boolean;
  onTogglePin?: (item: EntityItem) => void;
  // Whiteboard integration
  suggestedPrompt?: string;
  hasWhiteboardOverride?: boolean;
}

function StepContent({
  step,
  stepIndex,
  items,
  selectedItem,
  onSelect,
  onGenerate,
  isLoading,
  prompt,
  onPromptChange,
  onSelectAndContinue,
  allowMultiSelect = false,
  isItemAdded,
  onAddItem,
  actionBar,
  isPinned,
  onTogglePin,
  suggestedPrompt,
  hasWhiteboardOverride,
}: StepContentProps) {
  const { t } = useTranslation();

  // Auto-scroll to results when generation completes
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const resultsElementId = `results-${step}`;

  useAutoScrollToResults({
    scrollContainerRef,
    isLoading,
    hasResults: items.length > 0,
    resultsElementId,
    enabled: true,
  });

  // Check if item is selected
  // All entity types use 'name' as identifier field (verified in entity configs)
  const isSelected = (item: EntityItem): boolean => {
    if (!selectedItem) return false;

    const itemRecord = item as unknown as Record<string, unknown>;
    const selectedRecord = selectedItem as unknown as Record<string, unknown>;
    return itemRecord['name'] === selectedRecord['name'];
  };

  return (
    <div ref={scrollContainerRef} className="h-full flex flex-col p-6 overflow-y-auto">
      {/* Input Section - Whiteboard CommandInput with integrated override badge */}
      {isEntityStep(step) && (
        <div
          data-tour="bookcreator-input"
          className="shrink-0 mb-6"
        >
          <CommandInput
            data-tour="bookcreator-generate"
            value={prompt}
            onChange={onPromptChange}
            onSubmit={onGenerate}
            placeholder={t('bookCreator.promptPlaceholder', 'Describe what you want to generate...')}
            isLoading={isLoading}
            isDisabled={isLoading}
            useCase={bookCreatorStepToUseCase(step)!}
            // Step header - title and description
            title={`${stepIndex}. ${t(BOOK_CREATOR_STEP_CONFIG[step].labelKey)}`}
            subtitle={t(BOOK_CREATOR_STEP_CONFIG[step].descriptionKey)}
            // Collapse header when suggestions are loaded
            isCollapsed={items.length > 0}
            // Whiteboard integration
            suggestedPrompt={suggestedPrompt}
            stepKey={step}
            showWhiteboardBadge={false}
            minHeight={66}
            // Floating badge - integrated inside CommandInput, transparent on cursor overlap
            floatingBadge={<OverrideIndicatorBadge variant="gradient" />}
            showFloatingBadge={hasWhiteboardOverride}
          />
        </div>
      )}

      {/* Action Bar (e.g., "Add All" button for multi-select steps) */}
      {actionBar && (
        <div className="shrink-0 mb-4">
          {actionBar}
        </div>
      )}

      {/* Suggestions - directly rendered without outer container */}
      <div id={resultsElementId} className="flex-1 space-y-4">
        {items.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center py-16">
            <div className="text-text-muted">
              <Sparkles className="w-16 h-16 mx-auto mb-4 opacity-20" strokeWidth={1} />
              <p className="font-light italic tracking-wide">{t('bookCreator.noSuggestions', 'Click "Generate" to get AI suggestions')}</p>
            </div>
          </div>
        ) : (
          items.map((item, index) => (
            <EntityCard
              key={index}
              entityType={step}
              item={item as unknown as Record<string, unknown>}
              // For multi-select steps, use isItemAdded for selection state
              isSelected={allowMultiSelect && isItemAdded ? isItemAdded(item) : isSelected(item)}
              onSelect={() => onSelect(item)}
              onSelectAndContinue={onSelectAndContinue ? () => onSelectAndContinue(item) : undefined}
              selectionMode={allowMultiSelect ? 'multiple' : 'single'}
              allowAddToCollection={allowMultiSelect}
              isAddedToCollection={isItemAdded ? isItemAdded(item) : false}
              onAddToCollection={onAddItem ? () => onAddItem(item) : undefined}
              // Pin functionality
              isPinned={isPinned ? isPinned(item) : false}
              onTogglePin={onTogglePin ? () => onTogglePin(item) : undefined}
              isLoading={isLoading}
            />
          ))
        )}
      </div>
    </div>
  );
}

// BookType values (matching BookType enum)
type BookTypeValue = 'childrens_book' | 'young_adult' | 'novel';

// BookType step content (special case - no generation needed)
interface BookTypeStepContentProps {
  selectedType: string | null;
  onSelect: (type: BookTypeValue) => void;
  onContinue: () => void;
}

function BookTypeStepContent({ selectedType, onSelect, onContinue }: BookTypeStepContentProps) {
  const { t } = useTranslation();
  const config = BOOK_CREATOR_STEP_CONFIG.bookType;
  const Icon = config.icon;

  return (
    <div className="h-full flex flex-col gap-6 p-6 overflow-y-auto">
      {/* Container 1: Header */}
      <div data-tour="bookcreator-step-indicator" className={containerClass}>
        <div className="p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 rounded-2xl bg-violet-500/10 text-violet-500">
              <Icon className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
              1. {t(config.labelKey)}
            </h2>
          </div>
          <p className="text-lg text-text-secondary font-light pl-14">
            {t(config.descriptionKey)}
          </p>
        </div>
      </div>

      {/* Container 2: Book Type Options */}
      <div className={cn(containerClass, "flex flex-col overflow-hidden")}>
        <div className="p-6 border-b border-border/40 bg-highlight/30">
          <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted pl-2">
            {t('bookCreator.selectBookType', 'Select Book Type')}
          </h3>
        </div>

        <div className="flex-1 p-6">
          <div className="space-y-4">
            {BOOK_TYPE_OPTIONS.map((option) => {
              const title = t(`bookType.types.${option.id}`, option.id);
              const description = t(`bookType.descriptions.${option.id}`, '');
              return (
                <EntityCard
                  key={option.id}
                  entityType="bookType"
                  item={{ title, description }}
                  isSelected={selectedType === option.id}
                  onSelect={() => onSelect(option.id as BookTypeValue)}
                  onSelectAndContinue={() => {
                    onSelect(option.id as BookTypeValue);
                    onContinue();
                  }}
                  customRender={{
                    title: (item) => (item as { title: string }).title,
                    description: (item) => (item as { description: string }).description,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Locked step content - shown when series DNA already exists (episode 2+).
 * Read-only summary with a hint to manage in Series Manager.
 *
 * @since BS02 - Book Creator Series Integration
 */
interface LockedStepContentProps {
  step: BookCreatorStep;
  stepIndex: number;
  entityData: Record<string, unknown> | null;
  onContinue?: () => void;
}

function LockedStepContent({ step, stepIndex, entityData, onContinue }: LockedStepContentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const config = BOOK_CREATOR_STEP_CONFIG[step];
  const Icon = config.icon;

  const entityName = entityData && typeof entityData === 'object'
    ? (entityData as { name?: string }).name || step
    : step;

  const entityDescription = entityData && typeof entityData === 'object'
    ? (entityData as { description?: string }).description || ''
    : '';

  return (
    <div className="h-full flex flex-col p-6 overflow-y-auto">
      <div className={containerClass}>
        <div className="p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-500">
              <Icon className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
              {stepIndex}. {t(config.labelKey)}
            </h2>
            <span className="ml-auto px-3 py-1 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              {t('bookCreator.seriesDefined', 'Defined at series level')}
            </span>
          </div>

          <div className="mt-6 p-4 rounded-xl bg-highlight/30 border border-border/40">
            <h3 className="text-lg font-semibold text-text-primary mb-1">{entityName}</h3>
            {entityDescription && (
              <p className="text-text-secondary text-sm line-clamp-3">{entityDescription}</p>
            )}
          </div>

          <p className="mt-4 text-sm text-text-muted">
            {t('bookCreator.lockedStepHint', 'This entity is shared across all episodes in the series. To edit, use the Series Manager.')}
          </p>

          {onContinue && (
            <button
              type="button"
              onClick={onContinue}
              className="mt-6 w-full flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-bold text-sm tracking-wide text-white bg-violet-600 hover:bg-violet-700 transition-all duration-300 shadow-lg hover:shadow-violet-500/20"
            >
              <ArrowRightCircle className="w-4 h-4" />
              {t('bookCreator.nextStep', 'Next Step')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function BookCreatorContent() {
  const router = useRouter();
  const { t } = useTranslation();
  const { confirmAsync } = useConfirmDialog();
  const { getSelectedModel } = useModelSelection();

  // Load book from URL - this is the source of truth for which book we're editing
  const { bookId: urlBookId, isLoading: isBookLoading, isReady: isBookReady, error: bookError } = useBookFromUrl({
    required: true,
    redirectTo: '/',
  });

  // Ensure book has a world (on-demand creation for world-less books like from Whiteboard)
  const {
    isReady: isWorldReady,
    isCreatingWorld,
    error: worldError,
    worldId,
  } = useEnsureBookWorld(isBookReady ? urlBookId : null);

  // Ensure book has a series (on-demand creation, depends on world being ready)
  const {
    isReady: isSeriesReady,
    isCreatingSeries,
    error: seriesError,
  } = useEnsureSeries(
    isWorldReady ? urlBookId : null,
    worldId,
  );


  // Series context for locked-step detection (episode 2+)
  const { currentSeries, episodes } = useSeries();

  // Auth context for user ID (needed for WorldLore operations)
  const { user } = useAuth();

  // Get storage context for book data (needed for WorldLore generation)
  // This is called early to make bookData available for WorldLore callbacks
  const { getActiveBookId, creationMode, data: bookData } = useScribomateBookStorage();
  const activeBookId = getActiveBookId();

  // Use the BookCreator hook (needed early for WorldLore generation)
  const bookCreator = useBookCreator();

  // WorldContext for worldLore (stored in cnt_worlds.world_data)
  // This is the single source of truth for WorldLore data
  const { worldLore, setWorldLore, loadWorldLore } = useWorld();

  // =========================================================================
  // WorldLore State & Logic
  // =========================================================================
  const [worldLoreError, setWorldLoreError] = useState<string | null>(null);
  const [worldLorePrompt, setWorldLorePrompt] = useState('');

  /**
   * Determine the current episode number from series/episodes context.
   * Returns 1 if standalone (no series) or first episode.
   */
  const currentEpisodeNumber = useMemo(() => {
    if (!currentSeries || !urlBookId || !episodes.length) return 1;
    const episode = episodes.find(e => e.bookId === urlBookId);
    return episode?.episodeNumber ?? 1;
  }, [currentSeries, urlBookId, episodes]);

  /**
   * Check if WorldLore step should be locked.
   * Locked when: WorldLore exists AND current episode > 1
   */
  const isWorldLoreLocked = useMemo(() => {
    return worldLore !== null && currentEpisodeNumber > 1;
  }, [worldLore, currentEpisodeNumber]);

  // Load WorldLore when worldId becomes available
  // This is needed because BookCreator doesn't set currentWorld in WorldContext
  useEffect(() => {
    if (worldId) {
      loadWorldLore(worldId);
    }
  }, [worldId, loadWorldLore]);

  /**
   * Generate WorldLore using the BookCreator hook (consistent with other entities).
   * The hook handles loading state, error handling, and quota tracking.
   *
   * Note: Genre/Audience context is automatically injected by BookCreatorBaseUseCase.buildEnrichedPrompt()
   * via the bookContext. We only pass the user's prompt here - no manual genre injection needed.
   */
  const generateWorldLore = useCallback(async () => {
    if (!worldId || !user?.id || !bookData?.book) return;

    setWorldLoreError(null);

    // Use the hook's generateWorldLore method (handles loading, error, quota)
    // BookContext (genre, audience, etc.) is automatically injected by the UseCase
    const result = await bookCreator.generateWorldLore(worldLorePrompt);

    if (result.worldLore) {
      // Update WorldContext (single source of truth for UI)
      setWorldLore(result.worldLore);

      // Persist to database (cnt_worlds.world_data)
      try {
        await apiClient.put(`/api/worlds/${worldId}/lore`, {
          worldLore: result.worldLore,
        });
        logger.info('WorldLore generated and saved', { context: 'BookCreatorPage' });
      } catch (saveError) {
        logger.error('Failed to save WorldLore to world', {
          context: 'BookCreatorPage',
          error: String(saveError),
        });
      }
    } else if (bookCreator.error) {
      setWorldLoreError(bookCreator.error.message);
    }
  }, [worldId, user?.id, bookData?.book, worldLorePrompt, bookCreator, setWorldLore]);

  /**
   * Select the generated WorldLore (for consistency with other steps).
   * Since WorldLore only generates one result, this auto-selects it.
   */
  const selectWorldLore = useCallback((lore: WorldLore) => {
    // Update WorldContext (single source of truth for UI)
    setWorldLore(lore);

    // Persist to database (cnt_worlds.world_data)
    if (worldId && user?.id) {
      apiClient.put(`/api/worlds/${worldId}/lore`, { worldLore: lore }).catch(error => {
        logger.error('Failed to save WorldLore', { context: 'BookCreatorPage', error: String(error) });
      });
    }
  }, [worldId, user?.id, setWorldLore]);

  /**
   * Check if a step is locked (series DNA already populated).
   * A step is locked when it's a series-level step AND the series already has data for it.
   */
  const isStepLocked = useCallback((step: BookCreatorStep): boolean => {
    if (!isSeriesLevelStep(step)) return false;
    if (!currentSeries?.seriesData) return false;
    const value = currentSeries.seriesData[step as keyof typeof currentSeries.seriesData];
    return value !== undefined && value !== null;
  }, [currentSeries?.seriesData]);

  /**
   * Check if ALL series DNA steps are locked (for auto-advance logic).
   */
  const allSeriesStepsLocked = useMemo(() => {
    return SERIES_LEVEL_FIELDS.every(field => isStepLocked(field));
  }, [isStepLocked]);

  // Trigger first-visit tour for new users
  useFirstVisitTour('book-creator');

  // Auto-advance past locked steps when series DNA is complete (episode 2+)
  const hasAutoAdvancedRef = useRef(false);
  useEffect(() => {
    if (allSeriesStepsLocked && !hasAutoAdvancedRef.current && isSeriesReady) {
      const currentStep = bookCreator.currentStep;
      // Check if we should auto-advance past the current step
      const shouldAdvance = currentStep === 'bookType' as BookCreatorStep || isSeriesLevelStep(currentStep);
      if (shouldAdvance) {
        // Jump to 'plot' - the first editable step after series DNA
        bookCreator.setCurrentStep('plot');
        hasAutoAdvancedRef.current = true;
      }
    }
  }, [allSeriesStepsLocked, isSeriesReady, bookCreator.currentStep]);

  // Use the BookPinning hook for pin functionality
  const pinning = useBookPinning();

  // Use the Override Consumption hook for tracking which overrides have been used
  const {
    consumeOverride,
    isOverrideConsumed,
    getEffectivePrompt,
    resetConsumption,
  } = useOverrideConsumption();

  // Use the PromptOverrides hook for Whiteboard integration (Session Storage - from fresh extraction)
  // Scoped to current book ID to prevent leaks between books
  const { promptOverrides: sessionOverrides, hasOverride: hasSessionOverride, getOverrideForStep: getSessionOverride, clearOverrides } = usePromptOverrides(activeBookId || undefined);

  // Also check whiteboard session for persisted prompts (fallback)
  const { session: whiteboardSession, loadOrCreateSession, isLoading: isSessionLoading } = useWhiteboardSession();

  // Sync whiteboard session when book changes to ensure fallback prompts are correct
  useEffect(() => {
    if (activeBookId && !isSessionLoading) {
      const sessionMatchesBook = whiteboardSession?.linkedBookId === activeBookId;
      if (!sessionMatchesBook) {
        loadOrCreateSession(activeBookId, bookData?.book?.language);
      }
    }
  }, [activeBookId, whiteboardSession?.linkedBookId, isSessionLoading, loadOrCreateSession, bookData?.book?.language]);
  const whiteboardOverrides = whiteboardSession?.extractedPrompts;

  // Merge: Session Storage takes precedence, then Whiteboard Session
  const promptOverrides = useMemo(() => {
    // If we have session overrides (fresh extraction), use those
    if (sessionOverrides && Object.keys(sessionOverrides).some(k => sessionOverrides[k as keyof typeof sessionOverrides])) {
      logger.debug('Using session storage overrides', { context: 'BookCreatorPage' });
      return sessionOverrides;
    }
    // Otherwise fall back to whiteboard session prompts
    if (whiteboardOverrides && Object.keys(whiteboardOverrides).some(k => whiteboardOverrides[k as keyof typeof whiteboardOverrides])) {
      logger.debug('Using whiteboard session overrides', { context: 'BookCreatorPage', metadata: { overrideKeys: Object.keys(whiteboardOverrides) } });
      return whiteboardOverrides;
    }
    return undefined;
  }, [sessionOverrides, whiteboardOverrides]);

  // Local prompt state - persist per step
  const [draftPrompts, setDraftPrompts] = useState<Record<string, string>>({});

  // State for "Add All" action (loading state)
  const [isAddingAll, setIsAddingAll] = useState(false);

  // Clear drafts when switching books
  useEffect(() => {
    setDraftPrompts({});
  }, [activeBookId]);

  // Derived prompt for current step
  const prompt = useMemo(() => {
    return draftPrompts[bookCreator.currentStep] || '';
  }, [draftPrompts, bookCreator.currentStep]);

  // Setter for current step's prompt
  const setPrompt = useCallback((value: string) => {
    setDraftPrompts(prev => ({
      ...prev,
      [bookCreator.currentStep]: value
    }));
  }, [bookCreator.currentStep]);

  // Layout state - use hook for coordinated collapse with auto-display mode
  const {
    leftCollapsed,
    rightCollapsed,
    leftWidth,
    toggleLeft,
    toggleRight,
    handleResize,
    swapPanels,
    autoDisplayModeActive,
    autoDisplayTrigger,
    restoreFromAutoDisplay,
  } = useTwoColumnCollapse({
    defaultLeftWidth: 50,
    enableAutoDisplayMode: true,
  });

  // Auto-fold sidepanel state - controls which panel is expanded in the sidepanel
  const {
    state: autoFoldState,
    expandStep,
    toggleStep,
  } = useAutoFoldSidepanel<BookCreatorStep>({
    multiSelectSteps: ['character', 'section'],
  });

  // Track previous loading state for auto-display trigger detection
  const previousLoadingRef = useRef<Record<string, boolean>>({});

  // Auto-display mode: Detect generation completion and trigger collapse
  useEffect(() => {
    const currentLoadingState = bookCreator.isLoading;
    const previousState = previousLoadingRef.current;

    // Check if any loading state changed from true to false (generation completed)
    Object.entries(currentLoadingState).forEach(([step, isLoading]) => {
      const wasLoading = previousState[step];

      // Generation complete: was loading, now not loading
      if (wasLoading === true && isLoading === false) {
        // Check if there are results for this step
        const stepItems = bookCreator.items[step as EntityType];
        if (stepItems && stepItems.length > 0) {
          logger.debug('Generation complete, triggering auto display', { context: 'AutoDisplayMode', metadata: { step } });
          autoDisplayTrigger();
        }
      }
    });

    // Update previous state for next comparison
    previousLoadingRef.current = { ...currentLoadingState };
  }, [bookCreator.isLoading, bookCreator.items, autoDisplayTrigger]);

  // Step to prompt key mapping (same as in usePromptOverrides)
  const STEP_TO_PROMPT_KEY_MAP: Record<string, string> = useMemo(() => ({
    genre: 'genrePrompt',
    worldLore: 'worldLorePrompt',
    setting: 'settingPrompt',
    audience: 'audiencePrompt',
    plot: 'plotPrompt',
    narrative: 'narrativePrompt',
    style: 'stylePrompt',
    character: 'characterPrompts',
    section: 'sectionPrompt',
  }), []);

  /**
   * Get override for a specific step from merged promptOverrides
   */
  const getOverrideForStep = useCallback((stepName: string): string | string[] | undefined => {
    if (!promptOverrides) return undefined;
    const key = STEP_TO_PROMPT_KEY_MAP[stepName];
    if (!key) return undefined;
    const value = (promptOverrides as Record<string, unknown>)[key];
    if (typeof value === 'string' && value.trim() === '') return undefined;
    if (Array.isArray(value) && value.length === 0) return undefined;
    return value as string | string[] | undefined;
  }, [promptOverrides, STEP_TO_PROMPT_KEY_MAP]);

  /**
   * Check if a step has an override available
   */
  const hasOverride = useCallback((stepName: string): boolean => {
    return getOverrideForStep(stepName) !== undefined;
  }, [getOverrideForStep]);

  /**
   * Get suggested prompt from Whiteboard for current step
   * Maps step names to ExtractedPrompts keys
   */
  const getSuggestedPromptForStep = useCallback((step: BookCreatorStep): string | undefined => {
    if (!promptOverrides) return undefined;

    const override = getOverrideForStep(step);
    if (!override) return undefined;

    // Handle array prompts (e.g. character, section) - join with double newlines
    if (Array.isArray(override)) {
      return override.join('\n\n');
    }

    // Return string prompt
    return typeof override === 'string' ? override : undefined;
  }, [promptOverrides, getOverrideForStep]);

  // Get suggested prompt for current step
  const currentSuggestedPrompt = useMemo(() => {
    return getSuggestedPromptForStep(bookCreator.currentStep);
  }, [getSuggestedPromptForStep, bookCreator.currentStep]);

  // Check if current step has whiteboard override
  const currentHasOverride = useMemo(() => {
    return hasOverride(bookCreator.currentStep);
  }, [hasOverride, bookCreator.currentStep]);

  // Check if current step is actively using its override (has override AND not yet consumed)
  const currentIsUsingOverride = useMemo(() => {
    return currentHasOverride && !isOverrideConsumed(bookCreator.currentStep);
  }, [currentHasOverride, isOverrideConsumed, bookCreator.currentStep]);

  // Memoize consumed status to avoid changing dependency array size
  const currentIsConsumed = useMemo(() => {
    return isOverrideConsumed(bookCreator.currentStep);
  }, [isOverrideConsumed, bookCreator.currentStep]);

  // Log whiteboard data for debugging
  useEffect(() => {
    logger.debug('Whiteboard override check', {
      context: 'BookCreatorPage',
      metadata: {
        source: sessionOverrides ? 'sessionStorage' : whiteboardOverrides ? 'whiteboardSession' : 'none',
        hasPromptOverrides: !!promptOverrides,
        promptOverridesKeys: promptOverrides ? Object.keys(promptOverrides).filter(key => (promptOverrides as Record<string, unknown>)[key]) : [],
        currentStep: bookCreator.currentStep,
        hasOverrideForStep: currentHasOverride,
        isUsingOverride: currentIsUsingOverride,
        isConsumed: currentIsConsumed,
        suggestedPrompt: currentSuggestedPrompt?.substring(0, 50) || '(none)',
      },
    });
  }, [promptOverrides, sessionOverrides, whiteboardOverrides, bookCreator.currentStep, currentHasOverride, currentIsUsingOverride, currentIsConsumed, currentSuggestedPrompt]);

  // Handle generate for current step
  const handleGenerate = useCallback(async () => {
    const step = bookCreator.currentStep;
    if (!isEntityStep(step)) return;

    // Get model for current step
    const useCase = bookCreatorStepToUseCase(step)!;
    const model = getSelectedModel(useCase) || undefined;

    // Get the effective prompt - use override if available and not yet consumed
    const effectivePrompt = getEffectivePrompt(step, prompt, currentSuggestedPrompt);
    logger.debug('Generating with prompt', {
      context: 'BookCreatorPage',
      metadata: {
        step,
        usingOverride: effectivePrompt === currentSuggestedPrompt,
        promptPreview: effectivePrompt.substring(0, 50),
      },
    });

    // Cast is safe because isEntityStep guard above ensures step is EntityType
    await bookCreator.generateForStep(step as EntityType, effectivePrompt, model);

    // Mark the override as consumed after generation
    if (currentSuggestedPrompt) {
      consumeOverride(step);
      // Keep the prompt text visible in the input so it doesn't "disappear"
      setPrompt(effectivePrompt);
    }
  }, [bookCreator, prompt, getSelectedModel, getEffectivePrompt, currentSuggestedPrompt, consumeOverride]);

  // Handle selection for current step (with auto-display restore and auto-fold)
  const handleSelect = useCallback((item: EntityItem) => {
    bookCreator.selectItem(bookCreator.currentStep, item);
    // Restore layout from auto-display mode when user selects an item
    restoreFromAutoDisplay();
    // Auto-fold sidepanel: Expand the current step's panel
    expandStep(bookCreator.currentStep);
  }, [bookCreator, restoreFromAutoDisplay, expandStep]);

  // Handle select and continue (with auto-display restore and auto-fold)
  const handleSelectAndContinue = useCallback((item: EntityItem) => {
    bookCreator.selectItem(bookCreator.currentStep, item);
    const nextStep = bookCreator.goToNextStep();
    // Restore layout from auto-display mode when user selects an item
    restoreFromAutoDisplay();
    // Auto-fold sidepanel: Expand the current step's panel (before navigation)
    expandStep(bookCreator.currentStep);
    // Do not clear prompt - preserve draft
  }, [bookCreator, restoreFromAutoDisplay, expandStep]);

  // Handle book type selection (with auto-fold)
  const handleSelectBookType = useCallback((type: BookTypeValue) => {
    bookCreator.selectItem('bookType', type as unknown as Genre);
    // Auto-fold sidepanel: Expand the bookType panel
    expandStep('bookType');
  }, [bookCreator, expandStep]);

  // Navigate to step
  const handleJumpToStep = useCallback((step: BookCreatorStep) => {
    bookCreator.setCurrentStep(step);
    // Do not clear prompt - preserve draft
  }, [bookCreator]);

  // Handle reset
  const handleReset = useCallback(async () => {
    const confirmed = await confirmAsync({
      title: t('bookCreator.resetConfirmTitle', 'Reset Book'),
      message: t('bookCreator.resetConfirmMessage', 'Are you sure you want to reset? All progress will be lost.'),
      confirmText: t('common.reset', 'Reset'),
      cancelText: t('common.cancel', 'Cancel'),
      destructive: true
    });

    if (confirmed) {
      bookCreator.reset();
      setDraftPrompts({}); // Clear all drafts on reset
    }
  }, [confirmAsync, t, bookCreator]);


  // Handle navigation to page creation (Section Creator)
  const handleNavigateToPageCreation = useCallback(() => {
    if (urlBookId) {
      router.push(`/section-creator?bookId=${urlBookId}`);
    } else {
      // Fallback: navigate without bookId (will redirect to /books)
      router.push('/section-creator');
    }
  }, [router, urlBookId]);

  // Create sidepanel config and data using factories (memoized for performance)
  const sidepanelConfig = useMemo(
    () => createBookCreatorSidepanelConfig(),
    []
  );

  const sidepanelData = useMemo(
    () => createBookCreatorSidepanelData({
      visualization: {
        currentStep: bookCreator.currentStep,
        onJumpToStep: handleJumpToStep,
        onNavigateToPageCreation: handleNavigateToPageCreation,
        // Auto-fold integration
        expandedStep: autoFoldState.expandedStep,
        onToggleStep: toggleStep,
        // Series locked steps
        seriesData: currentSeries?.seriesData ?? null,
        isStepLocked,
      },
      bookManagement: {
        // No additional props needed - component handles everything internally
      },
    }),
    [bookCreator.currentStep, handleJumpToStep, handleNavigateToPageCreation, autoFoldState.expandedStep, toggleStep, currentSeries?.seriesData, isStepLocked]
  );

  // Get items for current step
  const currentItems = useMemo(() => {
    const step = bookCreator.currentStep;
    if (step === 'bookType' || step === 'review') return [];
    return bookCreator.items[step as EntityType] || [];
  }, [bookCreator.currentStep, bookCreator.items]);

  // Get selected item for current step
  const currentSelectedItem = useMemo(() => {
    const step = bookCreator.currentStep;
    if (step === 'bookType' || step === 'review') return null;
    return bookCreator.selected[step as EntityType];
  }, [bookCreator.currentStep, bookCreator.selected]);

  // Check if current step allows multi-select
  const allowMultiSelect = bookCreator.currentStep === 'character' || bookCreator.currentStep === 'section';

  // Handler for "Add All" action in multi-select steps
  const handleAddAll = useCallback(async () => {
    if (!allowMultiSelect) return;

    setIsAddingAll(true);
    try {
      if (bookCreator.currentStep === 'character') {
        await bookCreator.addAllCharacters(currentItems as Character[]);
      } else if (bookCreator.currentStep === 'section') {
        await bookCreator.addAllSections(currentItems as Section[]);
      }
    } finally {
      setIsAddingAll(false);
    }
  }, [allowMultiSelect, bookCreator, currentItems]);

  // Calculate added count for current multi-select step
  const addedCount = useMemo(() => {
    if (bookCreator.currentStep === 'character') {
      return bookCreator.addedCharacters.length;
    } else if (bookCreator.currentStep === 'section') {
      return bookCreator.addedSections.length;
    }
    return 0;
  }, [bookCreator.currentStep, bookCreator.addedCharacters.length, bookCreator.addedSections.length]);

  // Render left content based on current step
  const renderLeftContent = () => {
    if (bookCreator.currentStep === 'bookType') {
      return (
        <BookTypeStepContent
          selectedType={bookCreator.selected.bookType as string | null}
          onSelect={handleSelectBookType}
          onContinue={bookCreator.goToNextStep}
        />
      );
    }

    // Locked series step: show read-only summary (episode 2+)
    if (isStepLocked(bookCreator.currentStep)) {
      const currentStepIndex = PANEL_ORDER.indexOf(bookCreator.currentStep) + 1;
      const entityData = (currentSeries?.seriesData?.[bookCreator.currentStep as keyof typeof currentSeries.seriesData] ?? null) as unknown as Record<string, unknown> | null;
      return (
        <LockedStepContent
          step={bookCreator.currentStep}
          stepIndex={currentStepIndex}
          entityData={entityData ?? null}
          onContinue={() => {
            // Expand current step in sidepanel before navigating
            expandStep(bookCreator.currentStep);
            bookCreator.goToNextStep();
          }}
        />
      );
    }

    // WorldLore step - special handling
    if (bookCreator.currentStep === 'worldLore') {
      const worldLoreStepIndex = PANEL_ORDER.indexOf('worldLore') + 1;
      const config = BOOK_CREATOR_STEP_CONFIG.worldLore;

      // Locked: WorldLore exists and episode > 1
      if (isWorldLoreLocked) {
        return (
          <div className="h-full flex flex-col p-6 overflow-y-auto">
            <div className={containerClass}>
              <div className="p-8">
                <div className="flex items-center gap-3 mb-4">
                  <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-500">
                    <Globe className="w-6 h-6" strokeWidth={1.5} />
                  </div>
                  <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
                    {worldLoreStepIndex}. {t(config.labelKey)}
                  </h2>
                  <span className="ml-auto px-3 py-1 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                    <Lock className="w-3 h-3" />
                    {t('bookCreator.worldLoreLocked', 'Inherited from Episode 1')}
                  </span>
                </div>

                {worldLore && (
                  <div className="mt-6 space-y-4">
                    <div className="p-4 rounded-xl bg-highlight/30 border border-border/40">
                      <h3 className="text-lg font-semibold text-text-primary mb-2">
                        {t('worldLore.field.premise', 'World Premise')}
                      </h3>
                      <p className="text-text-secondary text-sm">
                        {worldLore.premise}
                      </p>
                    </div>

                    {worldLore.rules.length > 0 && (
                      <div className="p-4 rounded-xl bg-highlight/20 border border-border/30">
                        <h4 className="text-sm font-semibold text-text-primary mb-2">
                          {t('worldLore.field.rules', 'World Rules')} ({worldLore.rules.length})
                        </h4>
                        <ul className="space-y-1 text-sm text-text-secondary">
                          {worldLore.rules.slice(0, 3).map((rule) => (
                            <li key={rule.id} className="flex items-start gap-2">
                              <span className="text-violet-500">•</span>
                              <span>{rule.rule}</span>
                            </li>
                          ))}
                          {worldLore.rules.length > 3 && (
                            <li className="text-text-muted italic">
                              +{worldLore.rules.length - 3} {t('common.more', 'more')}
                            </li>
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <p className="mt-4 text-sm text-text-muted">
                  {t('bookCreator.worldLoreLockedHint', 'World Lore is shared across all episodes to ensure consistency. It was defined in Episode 1.')}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    expandStep('worldLore');
                    bookCreator.goToNextStep();
                  }}
                  className="mt-6 w-full flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-bold text-sm tracking-wide text-white bg-violet-600 hover:bg-violet-700 transition-all duration-300 shadow-lg hover:shadow-violet-500/20"
                >
                  <ArrowRightCircle className="w-4 h-4" />
                  {t('bookCreator.nextStep', 'Next Step')}
                </button>
              </div>
            </div>
          </div>
        );
      }

      // Editable: Episode 1 or WorldLore doesn't exist yet
      return (
        <div className="h-full flex flex-col p-6 overflow-y-auto">
          {/* Header & Prompt Input */}
          <div className="shrink-0 mb-6">
            <CommandInput
              value={worldLorePrompt}
              onChange={setWorldLorePrompt}
              onSubmit={generateWorldLore}
              placeholder={t('worldLore.step.inputPlaceholder', 'Describe your world (magic systems, rules, cultures...)')}
              isLoading={bookCreator.isLoading.worldLore}
              isDisabled={bookCreator.isLoading.worldLore}
              useCase="generate-world-lore"
              title={`${worldLoreStepIndex}. ${t(config.labelKey)}`}
              subtitle={t(config.descriptionKey)}
              isCollapsed={worldLore !== null}
              minHeight={66}
              suggestedPrompt={currentSuggestedPrompt}
              stepKey="worldLore"
              showWhiteboardBadge={false}
              floatingBadge={<OverrideIndicatorBadge variant="gradient" />}
              showFloatingBadge={currentHasOverride && !currentIsConsumed}
            />
          </div>

          {/* Error */}
          {worldLoreError && (
            <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500">
              {worldLoreError}
            </div>
          )}

          {/* Generated WorldLore */}
          {worldLore && (
            <div className="flex-1 space-y-4">
              <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted flex items-center gap-3 pl-2">
                <Globe className="w-4 h-4" />
                {t('worldLore.step.selectionTitle', 'Generated World Lore')}
              </h3>

              <EntityCard
                entityType="worldLore"
                item={worldLore as unknown as Record<string, unknown>}
                isSelected={true}
                onSelect={() => {}}
                onSelectAndContinue={() => {
                  expandStep('worldLore');
                  bookCreator.goToNextStep();
                }}
              />
            </div>
          )}

          {/* Empty State */}
          {!worldLore && !bookCreator.isLoading.worldLore && (
            <div className="flex-1 flex items-center justify-center text-center py-16">
              <div className="text-text-muted">
                <Globe className="w-16 h-16 mx-auto mb-4 opacity-20" strokeWidth={1} />
                <p className="font-light italic tracking-wide">
                  {t('worldLore.emptyState', 'Generate World Lore to establish rules and places for your world')}
                </p>
              </div>
            </div>
          )}

          {/* Loading */}
          {bookCreator.isLoading.worldLore && (
            <div className="flex-1 flex items-center justify-center py-24">
              <div className="flex flex-col items-center gap-6">
                <div className="relative">
                  <div className="absolute inset-0 bg-violet-500/20 blur-xl rounded-full animate-pulse" />
                  <Loader2 className="w-12 h-12 animate-spin text-violet-500 relative z-10" strokeWidth={1.5} />
                </div>
                <span className="text-xs font-bold tracking-[0.3em] uppercase text-text-muted animate-pulse">
                  {t('worldLore.generating', 'Building your world...')}
                </span>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (bookCreator.currentStep === 'review') {
      return (
        <div className="h-full flex items-center justify-center p-8">
          <div className="text-center max-w-md">
            <div className="p-6 rounded-full bg-emerald-500/10 border border-emerald-500/20 w-fit mx-auto mb-8">
              <Check className="w-12 h-12 text-emerald-500" strokeWidth={1.5} />
            </div>
            <h2 className="text-4xl font-serif font-bold text-text-primary mb-4 tracking-tight">
              {t('bookCreator.reviewTitle', 'Setup Complete')}
            </h2>
            <p className="text-lg text-text-secondary font-light leading-relaxed">
              {t('bookCreator.reviewDescription', 'Your artistic foundation is set. Review the architectural summary on the right to proceed.')}
            </p>
          </div>
        </div>
      );
    }

    // Get isPinned function for current step
    const getIsPinned = (): ((item: EntityItem) => boolean) | undefined => {
      switch (bookCreator.currentStep) {
        case 'genre': return (item) => pinning.isPinnedGenre(item as Genre);
        case 'setting': return (item) => pinning.isPinnedSetting(item as Setting);
        case 'audience': return (item) => pinning.isPinnedAudience(item as Audience);
        case 'plot': return (item) => pinning.isPinnedPlot(item as Plot);
        case 'narrative': return (item) => pinning.isPinnedNarrative(item as Narrative);
        case 'style': return (item) => pinning.isPinnedStyle(item as Style);
        case 'character': return (item) => pinning.isPinnedCharacter(item as Character);
        case 'section': return (item) => pinning.isPinnedSection(item as Section);
        default: return undefined;
      }
    };

    // Get togglePin function for current step
    const getTogglePin = (): ((item: EntityItem) => void) | undefined => {
      switch (bookCreator.currentStep) {
        case 'genre': return (item) => pinning.togglePinGenre(item as Genre);
        case 'setting': return (item) => pinning.togglePinSetting(item as Setting);
        case 'audience': return (item) => pinning.togglePinAudience(item as Audience);
        case 'plot': return (item) => pinning.togglePinPlot(item as Plot);
        case 'narrative': return (item) => pinning.togglePinNarrative(item as Narrative);
        case 'style': return (item) => pinning.togglePinStyle(item as Style);
        case 'character': return (item) => pinning.togglePinCharacter(item as Character);
        case 'section': return (item) => pinning.togglePinSection(item as Section);
        default: return undefined;
      }
    };

    // Calculate step index for header numbering
    const currentStepIndex = PANEL_ORDER.indexOf(bookCreator.currentStep) + 1;

    return (
      <StepContent
        step={bookCreator.currentStep}
        stepIndex={currentStepIndex}
        items={currentItems}
        selectedItem={currentSelectedItem}
        onSelect={handleSelect}
        onGenerate={handleGenerate}
        isLoading={bookCreator.isLoading[bookCreator.currentStep]}
        prompt={prompt}
        onPromptChange={setPrompt}
        onSelectAndContinue={handleSelectAndContinue}
        allowMultiSelect={allowMultiSelect}
        isItemAdded={
          bookCreator.currentStep === 'character'
            ? (item: EntityItem) => bookCreator.isCharacterAdded(item as Character)
            : bookCreator.currentStep === 'section'
              ? (item: EntityItem) => bookCreator.isSectionAdded(item as Section)
              : undefined
        }
        onAddItem={
          bookCreator.currentStep === 'character'
            ? (item: EntityItem) => bookCreator.addCharacter(item as Character)
            : bookCreator.currentStep === 'section'
              ? (item: EntityItem) => bookCreator.addSection(item as Section)
              : undefined
        }
        actionBar={
          allowMultiSelect && currentItems.length > 0 ? (
            <AddAllActionBar
              totalItems={currentItems.length}
              addedCount={addedCount}
              isLoading={isAddingAll}
              onAddAll={handleAddAll}
              onContinue={bookCreator.goToNextStep}
            />
          ) : undefined
        }
        isPinned={getIsPinned()}
        onTogglePin={getTogglePin()}
        // Whiteboard integration
        suggestedPrompt={currentSuggestedPrompt}
        hasWhiteboardOverride={currentIsUsingOverride}
      />
    );
  };

  // Combined loading state - single generic message to prevent any flickering
  const isLoading = isBookLoading || !isBookReady || isCreatingWorld || !isWorldReady || isCreatingSeries || !isSeriesReady;

  if (isLoading) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-background z-20">
        <Loader2 className="w-12 h-12 animate-spin text-violet-500 mb-6" />
        <p className="text-text-muted font-light tracking-widest uppercase text-xs">
          {t('bookCreator.preparingWorld', 'Preparing creative space...')}
        </p>
      </div>
    );
  }

  // Show error state if book loading failed
  if (bookError || worldError || seriesError) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-background z-20">
        <p className="text-red-500 mb-4">{bookError || worldError || seriesError}</p>
        <button
          onClick={() => router.push('/')}
          className="text-violet-500 hover:underline"
        >
          {t('common.backToHome', 'Back to Home')}
        </button>
      </div>
    );
  }

  return (
    <TwoColumnLayout
        floatingMenu={{
          text: t('bookCreator.title', 'Book Wizard'),
        }}
        whiteboardOrigin={creationMode === 'whiteboard'}
        leftContent={
          <UnifiedPageBase
            isCollapsed={leftCollapsed}
            otherPanelCollapsed={rightCollapsed}
            width={leftWidth}
            onToggleCollapse={toggleLeft}
            panelSide="left"
            metadata={{ title: 'Wizard' }}
            hideHeader={true}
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
            hideTabsWhenSingle={false}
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
  );
}

// Loading fallback for Suspense (required for useSearchParams in usePromptOverrides hook)
// Note: ScreenLayout is the parent wrapper - this div just needs matching background
function LoadingFallback() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-background z-20">
      <Loader2 className="w-12 h-12 animate-spin text-violet-500 mb-6" />
      <p className="text-text-muted font-light tracking-widest uppercase text-xs">Initializing Creator...</p>
    </div>
  );
}

// Default export wrapped in Suspense and Providers
// ScreenLayout is the OUTERMOST wrapper to prevent remounting during state transitions
export default function BookCreatorPage() {
  return (
    <BetaGuard>
      <OfflineGate>
        <ScreenLayout withFooter={false} withHeader={false}>
          <WorldProvider>
            <SectionProvider>
              <Suspense fallback={<LoadingFallback />}>
                <BookCreatorContent />
              </Suspense>
            </SectionProvider>
          </WorldProvider>
        </ScreenLayout>
      </OfflineGate>
    </BetaGuard>
  );
}
