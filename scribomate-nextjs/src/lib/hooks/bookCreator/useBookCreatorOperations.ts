// src/lib/hooks/bookCreator/useBookCreatorOperations.ts
/**
 * API operations hook for BookCreator wizard
 * Handles AI generation for all entity types
 *
 * This hook follows the Config-Pattern established by useWizardOperations:
 * - Accepts wizard state setters as config for explicit state sharing
 * - Orchestrates API calls with loading/error state management
 * - Handles pinning preservation during regeneration
 */

import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '@/lib/logging';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useJudyOptional } from '@/lib/contexts/JudyContext';
import { useToast } from '@/lib/hooks/useToast';
import { bookCreatorService, type BookContext, type QuotaInfo } from '@/lib/services/bookCreator.service';
import { enrichBookContext, type CompressionViewPreferences } from '@/lib/utils/promptEnrichment';
import type { Character, Section } from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';
import { bookCreatorStepToUseCase } from '@/lib/config/wizard/bookCreator.config';
import type { UseCase } from '@/shared/config/usecase.config';
import {
  type EntityType,
  type EntityItem,
  type UseBookCreatorOperationsConfig,
  type UseBookCreatorOperationsReturn,
  ENTITY_STEPS,
  getEntityId,
  dedupeById,
  entityTypeToSuggestionsKey,
  entityTypeToPinnedKey,
} from './types';

/**
 * Configuration required from useBookCreatorData
 * Passed separately to avoid circular dependencies
 */
export interface UseBookCreatorOperationsDataDeps {
  /** Book context for AI generation */
  bookContext: BookContext;
  /** Compression view preferences */
  compressionViewPreferences: CompressionViewPreferences;
  /** Currently added characters (for merge logic) */
  addedCharacters: Character[];
  /** Currently added sections (for merge logic) */
  addedSections: Section[];
}

/**
 * BookCreator Operations hook
 * Handles AI generation with Config-Pattern for state sharing
 *
 * Usage:
 * ```typescript
 * const wizard = useBookCreatorWizard();
 * const data = useBookCreatorData();
 *
 * const operations = useBookCreatorOperations(
 *   { setIsLoading: wizard.setIsLoading, setError: wizard.setError },
 *   {
 *     bookContext: data.bookContext,
 *     compressionViewPreferences: data.compressionViewPreferences,
 *     addedCharacters: data.addedCharacters,
 *     addedSections: data.addedSections,
 *   }
 * );
 * ```
 */
export function useBookCreatorOperations(
  config: UseBookCreatorOperationsConfig,
  dataDeps: UseBookCreatorOperationsDataDeps
): UseBookCreatorOperationsReturn {
  const { t } = useTranslation();
  const toast = useToast();

  // Extract config (state setters from wizard hook)
  const { setIsLoading, setError } = config;

  // Extract data dependencies
  const { bookContext, compressionViewPreferences, addedCharacters, addedSections } = dataDeps;

  // Storage for persisting suggestions
  const { data: storageData, updateData } = useScribomateBookStorage();

  // Model selection for temperature and reasoning effort
  const { getTemperaturePreset, getReasoningEffort, supportsReasoning, getSelectedModel } = useModelSelection();

  // Judy context for generation count tracking
  const judy = useJudyOptional();
  const generationCountRef = useRef(0);

  /**
   * Generate entities for a specific step
   * Handles all entity types with pinning preservation
   */
  const generateForStep = useCallback(async (
    step: EntityType,
    prompt: string,
    model?: string
  ) => {
    if (!ENTITY_STEPS.includes(step)) {
      logger.warn('Cannot generate for invalid step', { context: 'useBookCreatorOperations', metadata: { step } });
      return;
    }

    // Set loading state for this step
    setIsLoading(prev => ({ ...prev, [step]: true }));
    setError(null);

    try {
      // Enrich book context with compression preferences
      const currentLanguage = storageData?.book?.language;
      const enrichedContext = {
        ...enrichBookContext(
          bookContext,
          compressionViewPreferences,
          step
        ),
        language: currentLanguage,
      } as BookContext;

      // Get temperature preset and reasoning effort from context - map step to UseCase
      const useCaseName = bookCreatorStepToUseCase(step) as UseCase;
      const temperaturePreset = getTemperaturePreset(useCaseName);

      // Only get reasoning effort if model supports it
      const selectedModel = model || getSelectedModel(useCaseName);
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort(useCaseName) : undefined;

      logger.debug('Generating with enriched context', {
        context: 'useBookCreatorOperations',
        metadata: {
          step,
          hasCompressionPrefs: Object.keys(compressionViewPreferences).length > 0,
          contextKeys: Object.keys(enrichedContext),
          language: enrichedContext.language,
          temperaturePreset,
          reasoningEffort,
        },
      });

      let items: EntityItem[] = [];
      let quotaInfo: QuotaInfo | undefined;

      // Helper to add temporary UUIDs to new items (for proper deduplication)
      const addTempIds = <T extends EntityItem>(newItems: T[]): T[] => {
        return newItems.map(item => {
          // Only add temp ID if item doesn't already have one
          if (!item._id) {
            return { ...item, _id: `temp-${crypto.randomUUID()}` };
          }
          return item;
        });
      };

      // Call appropriate service method based on step
      switch (step) {
        case 'genre': {
          const result = await bookCreatorService.generateGenres(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
        case 'setting': {
          const result = await bookCreatorService.generateSettings(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
        case 'audience': {
          const result = await bookCreatorService.generateAudiences(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
        case 'plot': {
          const result = await bookCreatorService.generatePlots(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
        case 'narrative': {
          const result = await bookCreatorService.generateNarratives(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
        case 'style': {
          const result = await bookCreatorService.generateStyles(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
        case 'character': {
          const result = await bookCreatorService.generateCharacters(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
        case 'section': {
          const result = await bookCreatorService.generateSections(prompt, enrichedContext, model, temperaturePreset, reasoningEffort);
          items = result.items;
          quotaInfo = result.quotaInfo;
          break;
        }
      }

      // Show success toast with quota info
      if (quotaInfo) {
        toast.successWithQuota(
          t(`bookCreator.${step}.generated`, `${step.charAt(0).toUpperCase() + step.slice(1)} generated`),
          quotaInfo
        );
      } else {
        toast.success(
          t(`bookCreator.${step}.generated`, `${step.charAt(0).toUpperCase() + step.slice(1)} generated`)
        );
      }

      // Persist suggestions to storage with pinning preservation
      updateData(prev => {
        const suggestionsKey = entityTypeToSuggestionsKey(step);
        const pinnedKey = entityTypeToPinnedKey(step);

        // Get pinned IDs for this entity type
        const pinnedIds: string[] = prev.ui.bookCreator.pinnedItems[pinnedKey] || [];

        // Get previous suggestions
        const prevSuggestions: EntityItem[] = prev.ui.bookCreator.suggestions[suggestionsKey] || [];

        // Extract pinned items from previous suggestions
        const pinnedItems = prevSuggestions.filter(item =>
          pinnedIds.includes(getEntityId[step](item))
        );

        // For characters and sections: Get IDs of database-backed items to exclude from results
        // These items are shown in the sidepanel only, not in the left results column
        let databaseItemIds: string[] = [];
        let selectedItems: EntityItem[] = [];
        let selectedIds: string[] = [];

        if (step === 'character') {
          // Characters from database are displayed in sidepanel only (read-only)
          // Don't merge them into results - only show new AI-generated characters
          databaseItemIds = addedCharacters.map(item => getEntityId[step](item)).filter(Boolean);
        } else if (step === 'section') {
          // Sections from database are displayed in sidepanel only
          databaseItemIds = addedSections.map(item => getEntityId[step](item)).filter(Boolean);
        } else {
          // For single-select types, get from the specific field
          const bookKey = step as 'genre' | 'setting' | 'audience' | 'plot' | 'narrative';
          const selectedItem = prev.book?.[bookKey];
          if (selectedItem) {
            selectedItems = [selectedItem as EntityItem];
            selectedIds = [getEntityId[step](selectedItem as EntityItem)].filter(Boolean);
          }
        }

        // Add temporary UUIDs to new items for proper deduplication
        const itemsWithIds = addTempIds(items);

        // Filter new items to exclude:
        // - Pinned items (already in suggestions)
        // - Database items (for character/section - shown in sidepanel only)
        // - Selected items (for single-select types)
        const filteredNew = itemsWithIds.filter(item => {
          const itemId = getEntityId[step](item);
          const itemName = (item as any).name?.toLowerCase();

          // Check if item matches any database item by name (for character/section)
          const matchesDatabaseItem = databaseItemIds.length > 0 &&
            (step === 'character' || step === 'section') &&
            (addedCharacters.some(c => c.name?.toLowerCase() === itemName) ||
             addedSections.some(s => s.name?.toLowerCase() === itemName));

          return !pinnedIds.includes(itemId) &&
                 !selectedIds.includes(itemId) &&
                 !matchesDatabaseItem;
        });

        // For character/section: Only pinned items + new items (database items shown in sidepanel)
        // For other types: pinned items + selected items + new items
        const mergedItems = step === 'character' || step === 'section'
          ? dedupeById([...pinnedItems, ...filteredNew] as EntityItem[], getEntityId[step])
          : dedupeById([...pinnedItems, ...selectedItems, ...filteredNew] as EntityItem[], getEntityId[step]);

        logger.debug('Merging suggestions', {
          context: 'useBookCreatorOperations',
          metadata: {
            step,
            pinnedCount: pinnedItems.length,
            databaseItemCount: databaseItemIds.length,
            selectedCount: selectedItems.length,
            newCount: filteredNew.length,
            mergedCount: mergedItems.length,
          },
        });

        return {
          ...prev,
          ui: {
            ...prev.ui,
            bookCreator: {
              ...prev.ui.bookCreator,
              suggestions: {
                ...prev.ui.bookCreator.suggestions,
                [suggestionsKey]: mergedItems,
              },
            },
          },
        };
      });

      logger.debug('Generated items', { context: 'useBookCreatorOperations', metadata: { step, count: items.length } });

      // Check Judy rules with generation count (for modelSelectorExplain rule at 10 generations)
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'book-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

    } catch (err) {
      logger.error('Error generating', { context: 'useBookCreatorOperations', error: String(err), metadata: { step } });
      setError(err instanceof Error ? err : new Error('Generation failed'));
    } finally {
      setIsLoading(prev => ({ ...prev, [step]: false }));
    }
  }, [
    bookContext,
    compressionViewPreferences,
    addedCharacters,
    addedSections,
    storageData?.book?.language,
    updateData,
    setIsLoading,
    setError,
    toast,
    t,
    getTemperaturePreset,
    getReasoningEffort,
    supportsReasoning,
    getSelectedModel,
    judy,
  ]);

  /**
   * Generate WorldLore (separate method)
   * Unlike other entities, WorldLore returns a single object and is stored in world_data,
   * not in suggestions. This method returns the result directly for the caller to handle.
   */
  const generateWorldLore = useCallback(async (
    prompt: string,
    model?: string
  ): Promise<{ worldLore: WorldLore | null; quotaInfo?: QuotaInfo }> => {
    // Set loading state for worldLore step
    setIsLoading(prev => ({ ...prev, worldLore: true }));
    setError(null);

    try {
      // Enrich book context with compression preferences
      const currentLanguage = storageData?.book?.language;
      const enrichedContext = {
        ...enrichBookContext(
          bookContext,
          compressionViewPreferences,
          'worldLore'
        ),
        language: currentLanguage,
      } as BookContext;

      // Get temperature preset and reasoning effort from context
      const useCaseName = bookCreatorStepToUseCase('worldLore') as UseCase;
      const temperaturePreset = getTemperaturePreset(useCaseName);
      const selectedModel = model || getSelectedModel(useCaseName);
      const reasoningEffort = supportsReasoning(selectedModel) ? getReasoningEffort(useCaseName) : undefined;

      logger.debug('Generating WorldLore with enriched context', {
        context: 'useBookCreatorOperations',
        metadata: {
          hasCompressionPrefs: Object.keys(compressionViewPreferences).length > 0,
          contextKeys: Object.keys(enrichedContext),
          language: enrichedContext.language,
          temperaturePreset,
          reasoningEffort,
        },
      });

      const result = await bookCreatorService.generateWorldLore(
        prompt,
        enrichedContext,
        selectedModel,
        temperaturePreset,
        reasoningEffort
      );

      const worldLore = result.items[0] || null;

      // Show success toast with quota info
      if (result.quotaInfo) {
        toast.successWithQuota(
          t('bookCreator.worldLore.generated', 'WorldLore generated'),
          result.quotaInfo
        );
      } else {
        toast.success(t('bookCreator.worldLore.generated', 'WorldLore generated'));
      }

      logger.debug('Generated WorldLore', {
        context: 'useBookCreatorOperations',
        metadata: { hasWorldLore: !!worldLore },
      });

      // Check Judy rules
      generationCountRef.current += 1;
      judy?.checkRules({
        feature: 'book-creator',
        messageCount: generationCountRef.current,
        trigger: 'messageCount',
      });

      return { worldLore, quotaInfo: result.quotaInfo };

    } catch (err) {
      logger.error('Error generating WorldLore', {
        context: 'useBookCreatorOperations',
        error: String(err),
      });
      setError(err instanceof Error ? err : new Error('WorldLore generation failed'));
      return { worldLore: null };
    } finally {
      setIsLoading(prev => ({ ...prev, worldLore: false }));
    }
  }, [
    bookContext,
    compressionViewPreferences,
    storageData?.book?.language,
    setIsLoading,
    setError,
    toast,
    t,
    getTemperaturePreset,
    getReasoningEffort,
    supportsReasoning,
    getSelectedModel,
    judy,
  ]);

  return {
    generateForStep,
    generateWorldLore,
  };
}

export default useBookCreatorOperations;
