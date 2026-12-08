// src/lib/hooks/sectionCreator/useWizardOperations.ts
/**
 * API operations hook for Section Creator wizard
 * Wraps sectionCreator.service with toast notifications and state management
 *
 * @since Hook Migration to Database Contexts:
 * - Migrated to use SectionContext for section operations
 * - AI generation results are saved to cnt_book_sections via SectionContext
 * - Section index is calculated from SectionContext.sections
 */

import { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useAuth } from '@/lib/contexts/AuthContext';
import { logger } from '@/lib/logging';
import { useSection } from '@/lib/contexts/SectionContext';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useJudyOptional } from '@/lib/contexts/JudyContext';
import { useToast } from '@/lib/hooks/useToast';
import { apiClient } from '@/lib/services/api.client';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import type { WorldLore, LoreValidationResult, ExtractedLoreFacts } from '@/types/world-lore.types';
import { entityToCharacter } from '@/types/ScribomateBookData';
import {
  sectionCreatorService,
  type BeatsResult,
  type DraftsResult,
  type CritiqueResult,
  type RewriteResult,
  type SummaryResult,
  type QuotaInfo,
} from '@/lib/services/sectionCreator.service';
import type {
  SectionBeat,
  SectionDraft,
  CritiqueCategoryResult,
  SectionSummary,
  BeatSuggestion,
} from '@/types/ScribomateBookData';
import { useSectionCreator } from './useSectionCreator';

/**
 * Configuration for useWizardOperations
 * Accepts wizard state setters from useSectionWizard to ensure shared state
 */
export interface UseWizardOperationsConfig {
  setIsLoading: (loading: boolean) => void;
  setError: (error: string | undefined) => void;
}

export interface UseWizardOperationsReturn {
  // Generation methods
  generateBeats: (prompt: string, model?: string) => Promise<BeatsResult | null>;
  generateDrafts: (beat: SectionBeat, model?: string, draftCount?: number) => Promise<DraftsResult | null>;
  critiqueDraft: (userPrompt?: string, model?: string) => Promise<CritiqueResult | null>;
  rewriteDraft: (
    draft: SectionDraft,
    reflectionFeedback: {
      category: string;
      originalText: string;
      improvedText: string;
      reasoning: string;
    },
    model?: string
  ) => Promise<RewriteResult | null>;
  rewriteFocused: (
    selectedCategory: CritiqueCategoryResult,
    userPrompt?: string,
    model?: string
  ) => Promise<RewriteResult | null>;
  generateSummary: (model?: string) => Promise<SummaryResult | null>;

  // Loading state per operation
  isGeneratingBeats: boolean;
  isGeneratingDrafts: boolean;
  isCritiquing: boolean;
  isRewriting: boolean;
  isGeneratingSummary: boolean;

  // WorldLore validation state (populated after draft generation)
  loreValidation: LoreValidationResult | null;
  isValidatingLore: boolean;
}

/**
 * Wizard Operations hook
 * Handles all API operations for the Section Creator wizard
 * Now uses SectionContext for section operations
 *
 * IMPORTANT: Pass wizard state setters from useSectionWizard to ensure
 * loading state is shared with the page component.
 */
export function useWizardOperations(config: UseWizardOperationsConfig): UseWizardOperationsReturn {
  const { t } = useTranslation();
  const toast = useToast();
  const { data: rawStorageData, getActiveBookId } = useScribomateBookStorage();

  // Enrich book data with series-level entities (genre, setting, audience, narrative, style)
  // so AI prompts receive the correct context from series_data instead of stale book_data
  const { currentSeries, episodes } = useSeries();

  // Auth context for user ID (needed for WorldLore operations)
  const { user } = useAuth();
  const data = useMemo(() => {
    if (!rawStorageData) return rawStorageData;
    const seriesData = currentSeries?.seriesData;
    if (!seriesData) return rawStorageData;
    return {
      ...rawStorageData,
      book: {
        ...rawStorageData.book,
        genre: seriesData.genre ?? rawStorageData.book?.genre,
        setting: seriesData.setting ?? rawStorageData.book?.setting,
        audience: seriesData.audience ?? rawStorageData.book?.audience,
        narrative: seriesData.narrative ?? rawStorageData.book?.narrative,
        style: seriesData.style ?? rawStorageData.book?.style,
      },
    };
  }, [rawStorageData, currentSeries?.seriesData]);

  // Get sections from SectionContext (database-backed)
  const { sections: dbSections, currentSection } = useSection();

  // Get characters from WorldContext (database-backed via cnt_entities)
  const { getEntitiesByType, loadEntities, entities } = useWorld();

  // Get temperature preset and reasoning effort from ModelSelectionContext
  const { getTemperaturePreset, getReasoningEffort, supportsReasoning, getSelectedModel } = useModelSelection();

  // Judy context for message count tracking
  const judy = useJudyOptional();
  const generationCountRef = useRef(0);

  // Load entities when worldId is available (required for characters)
  const worldId = data?.book?.worldId;
  useEffect(() => {
    if (worldId && entities.length === 0) {
      loadEntities(worldId);
    }
  }, [worldId, entities.length, loadEntities]);

  // =========================================================================
  // WorldLore State & Loading
  // =========================================================================
  const [worldLore, setWorldLore] = useState<WorldLore | null>(null);
  const [loreValidation, setLoreValidation] = useState<LoreValidationResult | null>(null);
  const [isValidatingLore, setIsValidatingLore] = useState(false);

  /**
   * Determine the current episode number from series/episodes context.
   */
  const currentEpisodeNumber = useMemo(() => {
    const bookId = getActiveBookId();
    if (!currentSeries || !bookId || !episodes.length) return 1;
    const episode = episodes.find(e => e.bookId === bookId);
    return episode?.episodeNumber ?? 1;
  }, [currentSeries, getActiveBookId, episodes]);

  /**
   * Load WorldLore when worldId is available.
   */
  useEffect(() => {
    async function loadWorldLore() {
      if (!worldId || !user?.id) return;

      try {
        const response = await apiClient.get<{ success: boolean; worldLore: WorldLore | null }>(
          `/api/worlds/${worldId}/lore`
        );
        if (response.success && response.worldLore) {
          setWorldLore(response.worldLore);
        }
      } catch (error) {
        logger.error('Failed to load WorldLore for Section Creator', { context: 'useWizardOperations', error: String(error) });
        // Don't set error - WorldLore is optional
      }
    }

    loadWorldLore();
  }, [worldId, user?.id]);

  /**
   * Validate draft content against WorldLore.
   */
  const validateAgainstLore = useCallback(async (content: string, sectionTitle: string): Promise<LoreValidationResult | null> => {
    if (!worldLore || !worldId) return null;

    setIsValidatingLore(true);
    try {
      const { data: result } = await postViaJobPipeline<{ validationResult: LoreValidationResult }>(
        '/api/ai/world-lore/validate/initiate',
        {
          worldLore,
          draftContent: content,
          sectionContext: {
            title: sectionTitle,
            episodeNumber: currentEpisodeNumber,
          },
          bookLanguage: data?.book?.language || 'de',
          // model omitted — server falls back to use-case default tier (superBudget)
        },
        { context: 'useWizardOperations.validateAgainstLore' },
      );

      if (result?.validationResult) {
        setLoreValidation(result.validationResult);
        return result.validationResult;
      }
      return null;
    } catch (error) {
      logger.error('Failed to validate against WorldLore', { context: 'useWizardOperations', error: String(error) });
      return null;
    } finally {
      setIsValidatingLore(false);
    }
  }, [worldLore, worldId, currentEpisodeNumber, data?.book?.language]);

  /**
   * Extract and merge new facts from content into WorldLore.
   */
  const extractAndMergeFacts = useCallback(async (content: string, sectionTitle: string): Promise<void> => {
    if (!worldLore || !worldId || !user?.id) return;

    try {
      const { data: result } = await postViaJobPipeline<{ extractedFacts: ExtractedLoreFacts }>(
        '/api/ai/world-lore/extract-facts/initiate',
        {
          worldLore,
          sectionContent: content,
          sectionContext: {
            title: sectionTitle,
            episodeNumber: currentEpisodeNumber,
          },
          bookLanguage: data?.book?.language || 'de',
          // model omitted — server falls back to use-case default tier (superBudget)
        },
        { context: 'useWizardOperations.extractAndMergeFacts' },
      );

      if (result?.extractedFacts?.newFacts && result.extractedFacts.newFacts.length > 0) {
        // Merge facts into world_data via dedicated endpoint
        await apiClient.post(`/api/worlds/${worldId}/lore/facts`, {
          facts: result.extractedFacts.newFacts,
        });

        logger.info('Extracted and merged lore facts', {
          context: 'useWizardOperations',
          metadata: {
            newFactsCount: result.extractedFacts.newFacts.length,
            sectionTitle,
          },
        });
      }
    } catch (error) {
      logger.error('Failed to extract lore facts', { context: 'useWizardOperations', error: String(error) });
      // Don't throw - fact extraction is non-critical
    }
  }, [worldLore, worldId, user?.id, currentEpisodeNumber, data?.book?.language]);

  const characters = useMemo(() => {
    const characterEntities = getEntitiesByType('character');
    return characterEntities.map(entityToCharacter);
  }, [getEntitiesByType]);

  // Use wizard state setters from config (passed from page to share state)
  const { setIsLoading, setError } = config;

  const {
    getCurrentDraft,
    getCurrentRewrite,
    getRefinedContentText,
    updateBeats,
    updateDrafts,
    selectDraft,
    updateCritiqueCategories,
    updateRewrite,
    updateSummary,
    sections,
  } = useSectionCreator();

  // Get current section index from SectionContext
  const currentSectionIndex = currentSection
    ? dbSections.findIndex(s => s.id === currentSection.id)
    : 0;

  // Generate beats
  const generateBeats = useCallback(async (
    prompt: string,
    model?: string
  ): Promise<BeatsResult | null> => {
    if (!data) {
      logger.error('No book data available', { context: 'useWizardOperations' });
      return null;
    }

    setIsLoading(true);
    setError(undefined);

    try {
      const temperaturePreset = getTemperaturePreset('generate-beats');
      const selectedModel = model || getSelectedModel('generate-beats');
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort('generate-beats') : undefined;
      const result = await sectionCreatorService.generateBeats(
        data,
        currentSectionIndex,
        prompt,
        selectedModel,
        'de',
        1, // pagesPerSection
        sections,
        [], // sectionSummaries - could be populated from database
        getActiveBookId() || undefined, // bookId for quota tracking
        characters,  // Characters from WorldContext (cnt_entities)
        dbSections,  // BookSections from SectionContext for previous section content
        temperaturePreset,
        reasoningEffort
      );

      // Update suggestions (now saves to database via SectionContext)
      updateBeats(result.suggestions);

      // Show success toast with quota
      if (result.quotaInfo) {
        toast.successWithQuota(
          t('sectionCreator.success.beats', 'Beats generated successfully'),
          result.quotaInfo
        );
      } else {
        toast.success(t('sectionCreator.success.beats', 'Beats generated successfully'));
      }

      // Check Judy rules with generation count
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'section-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

      return result;
    } catch (error) {
      logger.error('Error generating beats', { context: 'useWizardOperations', error: String(error) });
      const message = error instanceof Error ? error.message : 'Failed to generate beats';
      setError(message);
      toast.error(t('sectionCreator.error.beatsFailed', message));
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [data, currentSectionIndex, sections, dbSections, characters, updateBeats, setIsLoading, setError, toast, t, getActiveBookId, getTemperaturePreset]);

  // Generate drafts
  const generateDrafts = useCallback(async (
    beat: SectionBeat,
    model?: string,
    draftCount: number = 2
  ): Promise<DraftsResult | null> => {
    if (!data) {
      logger.error('No book data available', { context: 'useWizardOperations' });
      return null;
    }

    setIsLoading(true);
    setError(undefined);

    try {
      logger.debug('Generating drafts for beat', { context: 'useWizardOperations', metadata: { goalPreview: beat.goal?.substring(0, 50) } });

      const temperaturePreset = getTemperaturePreset('generate-drafts');
      const selectedModel = model || getSelectedModel('generate-drafts');
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort('generate-drafts') : undefined;
      const result = await sectionCreatorService.generateDrafts(
        data,
        currentSectionIndex,
        beat,
        '', // userInstruction
        selectedModel,
        'de',
        draftCount,
        getActiveBookId() || undefined, // bookId for quota tracking
        characters,  // Characters from WorldContext (cnt_entities)
        dbSections,  // BookSections from SectionContext for previous section content
        temperaturePreset,
        reasoningEffort
      );

      // Update suggestions (now saves to database via SectionContext)
      updateDrafts(result.drafts);

      // Auto-select first draft if only one was generated AND no draft was previously selected (better UX)
      // This preserves user's existing selection when regenerating
      if (result.drafts.length === 1 && !currentSection?.selectedDraft) {
        selectDraft(result.drafts[0]);
        logger.debug('Auto-selected single draft (no previous selection)', { context: 'useWizardOperations' });
      }

      // Show success toast with quota
      if (result.quotaInfo) {
        toast.successWithQuota(
          t('sectionCreator.success.drafts', 'Drafts generated successfully'),
          result.quotaInfo
        );
      } else {
        toast.success(t('sectionCreator.success.drafts', 'Drafts generated successfully'));
      }

      // Check Judy rules with generation count
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'section-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

      // Validate first draft against WorldLore (async, non-blocking)
      if (worldLore && result.drafts.length > 0) {
        const firstDraft = result.drafts[0];
        const sectionTitle = currentSection?.name || `Section ${currentSectionIndex + 1}`;
        // Don't await - validation runs in background
        validateAgainstLore(firstDraft.content, sectionTitle).then(validation => {
          if (validation && !validation.isConsistent) {
            logger.debug('WorldLore validation found issues', {
              context: 'useWizardOperations',
              metadata: {
                consistencyScore: validation.consistencyScore,
                conflictCount: validation.conflicts.length,
              },
            });
          }
        });
      }

      return result;
    } catch (error) {
      logger.error('Error generating drafts', { context: 'useWizardOperations', error: String(error) });
      const message = error instanceof Error ? error.message : 'Failed to generate drafts';
      setError(message);
      toast.error(t('sectionCreator.error.draftsFailed', message));
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [data, currentSectionIndex, currentSection, dbSections, characters, updateDrafts, selectDraft, setIsLoading, setError, toast, t, getActiveBookId, getTemperaturePreset, worldLore, validateAgainstLore]);

  // Critique draft
  const critiqueDraft = useCallback(async (
    userPrompt?: string,
    model?: string
  ): Promise<CritiqueResult | null> => {
    if (!data) {
      logger.error('No book data available', { context: 'useWizardOperations' });
      return null;
    }

    // Get best available content (rewrite > draft)
    const rewrite = getCurrentRewrite();
    const draft = getCurrentDraft();
    const contentSource = rewrite || draft;

    if (!contentSource) {
      logger.error('No draft or rewrite available for critique', { context: 'useWizardOperations' });
      toast.error(t('sectionCreator.error.noDraft', 'No draft available to critique'));
      return null;
    }

    logger.debug('Critiquing content', { context: 'useWizardOperations', metadata: { source: rewrite ? 'rewrite' : 'draft' } });

    setIsLoading(true);
    setError(undefined);

    try {
      const temperaturePreset = getTemperaturePreset('generate-critique');
      const selectedModel = model || getSelectedModel('generate-critique');
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort('generate-critique') : undefined;
      const result = await sectionCreatorService.critiqueDraft(
        data,
        currentSectionIndex,
        {
          content: contentSource.content,
          title: contentSource.title,
          approach: contentSource.approach,
        },
        '', // userInstruction
        selectedModel,
        'de',
        userPrompt,
        getActiveBookId() || undefined, // bookId for quota tracking
        temperaturePreset,
        reasoningEffort,
        characters,    // Characters from WorldContext (cnt_entities)
        dbSections,    // BookSections from SectionContext for previous section content
        sections       // Sections with name/description from useSectionCreator
      );

      // Update critique categories (now saves to database via SectionContext)
      updateCritiqueCategories(result.categories);

      // Show success toast with quota
      if (result.quotaInfo) {
        toast.successWithQuota(
          t('sectionCreator.success.critique', 'Critique completed'),
          result.quotaInfo
        );
      } else {
        toast.success(t('sectionCreator.success.critique', 'Critique completed'));
      }

      // Check Judy rules with generation count
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'section-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

      return result;
    } catch (error) {
      logger.error('Error critiquing draft', { context: 'useWizardOperations', error: String(error) });
      const message = error instanceof Error ? error.message : 'Failed to critique draft';
      setError(message);
      toast.error(t('sectionCreator.error.critiqueFailed', message));
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [data, currentSectionIndex, getCurrentDraft, getCurrentRewrite, updateCritiqueCategories, setIsLoading, setError, toast, t, getTemperaturePreset, characters, dbSections, sections, getActiveBookId]);

  // Rewrite draft
  const rewriteDraft = useCallback(async (
    draft: SectionDraft,
    reflectionFeedback: {
      category: string;
      originalText: string;
      improvedText: string;
      reasoning: string;
    },
    model?: string
  ): Promise<RewriteResult | null> => {
    if (!data) {
      logger.error('No book data available', { context: 'useWizardOperations' });
      return null;
    }

    setIsLoading(true);
    setError(undefined);

    try {
      logger.debug('Rewriting draft with feedback', { context: 'useWizardOperations', metadata: { category: reflectionFeedback.category } });

      const temperaturePreset = getTemperaturePreset('generate-rewrite');
      const selectedModel = model || getSelectedModel('generate-rewrite');
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort('generate-rewrite') : undefined;
      const result = await sectionCreatorService.rewriteDraft(
        data,
        currentSectionIndex,
        draft,
        reflectionFeedback,
        '', // userInstruction
        selectedModel,
        'de',
        getActiveBookId() || undefined, // bookId for quota tracking
        temperaturePreset,
        reasoningEffort,
        characters,    // Characters from WorldContext (cnt_entities)
        dbSections,    // BookSections from SectionContext for previous section content
        sections       // Sections with name/description from useSectionCreator
      );

      // Update rewrite (now saves to database via SectionContext)
      updateRewrite(result.draft);

      // Show success toast with quota
      if (result.quotaInfo) {
        toast.successWithQuota(
          t('sectionCreator.success.rewrite', 'Content rewritten successfully'),
          result.quotaInfo
        );
      } else {
        toast.success(t('sectionCreator.success.rewrite', 'Content rewritten successfully'));
      }

      // Check Judy rules with generation count
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'section-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

      return result;
    } catch (error) {
      logger.error('Error rewriting draft', { context: 'useWizardOperations', error: String(error) });
      const message = error instanceof Error ? error.message : 'Failed to rewrite content';
      setError(message);
      toast.error(t('sectionCreator.error.rewriteFailed', message));
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [data, currentSectionIndex, updateRewrite, setIsLoading, setError, toast, t, getTemperaturePreset, characters, dbSections, sections, getActiveBookId]);

  // Focused rewrite targeting specific category
  const rewriteFocused = useCallback(async (
    selectedCategory: CritiqueCategoryResult,
    userPrompt?: string,
    model?: string
  ): Promise<RewriteResult | null> => {
    if (!data) {
      logger.error('No book data available', { context: 'useWizardOperations' });
      return null;
    }

    // Get best available content (rewrite > draft)
    const rewrite = getCurrentRewrite();
    const draft = getCurrentDraft();
    const contentSource = rewrite || draft;

    if (!contentSource) {
      logger.error('No draft or rewrite available for focused rewrite', { context: 'useWizardOperations' });
      toast.error(t('sectionCreator.error.noDraft', 'No draft available to rewrite'));
      return null;
    }

    logger.debug('Focused rewrite for category', { context: 'useWizardOperations', metadata: { categoryLabel: selectedCategory.categoryLabel } });

    setIsLoading(true);
    setError(undefined);

    try {
      const temperaturePreset = getTemperaturePreset('generate-rewrite');
      const selectedModel = model || getSelectedModel('generate-rewrite');
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort('generate-rewrite') : undefined;
      const result = await sectionCreatorService.rewriteFocused(
        data,
        currentSectionIndex,
        contentSource,
        selectedCategory,
        '', // userInstruction
        selectedModel,
        'de',
        userPrompt,
        getActiveBookId() || undefined, // bookId for quota tracking
        temperaturePreset,
        reasoningEffort,
        characters,    // Characters from WorldContext (cnt_entities)
        dbSections,    // BookSections from SectionContext for previous section content
        sections       // Sections with name/description from useSectionCreator
      );

      // Update rewrite with focus category tracking (now saves to database via SectionContext)
      const updatedDraft: SectionDraft = {
        ...result.draft,
        focusCategory: selectedCategory.category,
      };
      updateRewrite(updatedDraft);

      // Show success toast with quota
      if (result.quotaInfo) {
        toast.successWithQuota(
          t('sectionCreator.success.rewrite', 'Content rewritten successfully'),
          result.quotaInfo
        );
      } else {
        toast.success(t('sectionCreator.success.rewrite', 'Content rewritten successfully'));
      }

      // Check Judy rules with generation count
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'section-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

      return result;
    } catch (error) {
      logger.error('Error in focused rewrite', { context: 'useWizardOperations', error: String(error) });
      const message = error instanceof Error ? error.message : 'Failed to rewrite content';
      setError(message);
      toast.error(t('sectionCreator.error.rewriteFailed', message));
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [data, currentSectionIndex, getCurrentDraft, getCurrentRewrite, updateRewrite, setIsLoading, setError, toast, t, getTemperaturePreset, characters, dbSections, sections, getActiveBookId]);

  // Generate summary
  const generateSummary = useCallback(async (
    model?: string
  ): Promise<SummaryResult | null> => {
    if (!data) {
      logger.error('No book data available', { context: 'useWizardOperations' });
      return null;
    }

    const sectionText = getRefinedContentText();
    if (!sectionText) {
      logger.error('No content available for summary', { context: 'useWizardOperations' });
      toast.error(t('sectionCreator.error.noContent', 'No content available to summarize'));
      return null;
    }

    // Get section data from SectionContext
    const sectionData = currentSection ? {
      sectionName: currentSection.name,
      name: currentSection.name,
    } : undefined;

    setIsLoading(true);
    setError(undefined);

    try {
      const temperaturePreset = getTemperaturePreset('generate-summary');
      const selectedModel = model || getSelectedModel('generate-summary');
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort('generate-summary') : undefined;
      const result = await sectionCreatorService.generateSummary(
        data,
        currentSectionIndex,
        sectionText,
        '', // userInstruction
        selectedModel,
        'de',
        sectionData,
        getActiveBookId() || undefined, // bookId for quota tracking
        {
          // Entity Schema Refactoring: Include database-backed data
          sections,           // Sections with name/description from useSectionCreator
          bookSections: dbSections, // BookSections with pipeline data (drafts, rewrites, summaries)
          characters,         // Characters from WorldContext
          temperaturePreset,
          reasoningEffort,
        }
      );

      // Update summary (now saves to database via SectionContext)
      updateSummary(result.summary);

      // Show success toast with quota
      if (result.quotaInfo) {
        toast.successWithQuota(
          t('sectionCreator.success.summary', 'Summary generated successfully'),
          result.quotaInfo
        );
      } else {
        toast.success(t('sectionCreator.success.summary', 'Summary generated successfully'));
      }

      // Check Judy rules with generation count
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'section-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

      // Extract and merge new lore facts from the section content (async, non-blocking)
      // This happens after summary generation when the section is "complete"
      if (worldLore && sectionText) {
        const sectionTitle = currentSection?.name || `Section ${currentSectionIndex + 1}`;
        // Don't await - fact extraction runs in background
        extractAndMergeFacts(sectionText, sectionTitle);
      }

      return result;
    } catch (error) {
      logger.error('Error generating summary', { context: 'useWizardOperations', error: String(error) });
      const message = error instanceof Error ? error.message : 'Failed to generate summary';
      setError(message);
      toast.error(t('sectionCreator.error.summaryFailed', message));
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [data, currentSectionIndex, currentSection, getRefinedContentText, updateSummary, setIsLoading, setError, toast, t, sections, dbSections, characters, getTemperaturePreset, worldLore, extractAndMergeFacts]);

  // Loading states - derived from wizard state
  // For granular loading per operation, we'd need separate state
  // For now, use single isLoading from wizard
  const isLoading = data?.ui?.sectionCreator?.isLoading || false;

  return {
    // Generation methods
    generateBeats,
    generateDrafts,
    critiqueDraft,
    rewriteDraft,
    rewriteFocused,
    generateSummary,

    // Loading states (simplified - all use same loading state)
    isGeneratingBeats: isLoading,
    isGeneratingDrafts: isLoading,
    isCritiquing: isLoading,
    isRewriting: isLoading,
    isGeneratingSummary: isLoading,

    // WorldLore validation state
    loreValidation,
    isValidatingLore,
  };
}
