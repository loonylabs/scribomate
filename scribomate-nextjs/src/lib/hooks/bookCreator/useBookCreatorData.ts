// src/lib/hooks/bookCreator/useBookCreatorData.ts
/**
 * Data extraction hook for BookCreator wizard
 * Manages items (suggestions), selection, multi-select (characters/sections), and context
 *
 * This hook follows the pattern established by useSectionCreator:
 * - Extracts and transforms data from storage and database contexts
 * - Provides CRUD operations for characters and sections
 * - Builds book context for AI generation
 */

import { useCallback, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { isSeriesLevelStep } from '@/lib/hooks/useBookSeriesData';
import { logger } from '@/lib/logging';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useSection } from '@/lib/contexts/SectionContext';
import { useToast } from '@/lib/hooks/useToast';
import type {
  BookType,
  Genre,
  Setting,
  Audience,
  Plot,
  Narrative,
  Style,
  Character,
  Section,
} from '@/types/ScribomateBookData';
import {
  characterToEntityData,
  entityToCharacter,
  bookSectionToSection,
} from '@/types/ScribomateBookData';
import type {
  BookCreatorStep,
  ItemsMap,
  SelectedMap,
  EntityItem,
  BookContext,
  CompressionViewPreferences,
  UseBookCreatorDataReturn,
} from './types';
import type { BookCreatorSeriesContext, OtherEpisodeContext } from '@/shared/utils/FlatFormatter/presets/OtherEpisodesPreset';
import { BOOK_TYPES } from './types';

/**
 * BookCreator Data hook
 * Manages data extraction, selection, and multi-select operations
 *
 * Usage:
 * ```typescript
 * const data = useBookCreatorData();
 *
 * // Access suggestions
 * const genres = data.items.genre;
 *
 * // Select an item
 * data.selectItem('genre', selectedGenre);
 *
 * // Add character (database-backed)
 * await data.addCharacter(character);
 * ```
 */
export function useBookCreatorData(): UseBookCreatorDataReturn {
  const { t } = useTranslation();
  const toast = useToast();

  // Storage context (for book metadata and UI state)
  const {
    data: storageData,
    updateData,
    isLoading: isStorageLoading,
    getActiveBookId,
    syncedBookId,
  } = useScribomateBookStorage();

  // Series context (for series-level entity storage: genre, setting, audience, narrative, style)
  // Also provides episodes for building seriesContext (episode summaries for AI consistency)
  const { currentSeries, episodes: seriesEpisodes, updateSeriesDataField } = useSeries();

  // WorldContext for characters (from cnt_entities) and WorldLore
  const {
    entities,
    getEntitiesByType,
    createEntity,
    deleteEntity,
    loadEntities,
    worldLore,
    loadWorldLore,
  } = useWorld();

  // SectionContext for sections (from cnt_book_sections)
  const {
    sections: dbSections,
    loadSections,
    createSection,
    deleteSection,
  } = useSection();

  // ============================================================================
  // Data Loading Effects
  // ============================================================================

  // Load entities, worldLore, and sections when world/book changes
  // Uses syncedBookId (React state) instead of getActiveBookId() (ref callback)
  // because ref values don't trigger re-renders when changed
  useEffect(() => {
    const worldId = storageData?.book?.worldId;

    if (worldId) {
      loadEntities(worldId);
      loadWorldLore(worldId);  // Load WorldLore for AI context injection
    }
    if (syncedBookId) {
      loadSections(syncedBookId);
    }
  }, [storageData?.book?.worldId, syncedBookId, loadEntities, loadWorldLore, loadSections]);

  // ============================================================================
  // Items (Suggestions) Extraction
  // ============================================================================

  const items = useMemo<ItemsMap>(() => {
    const suggestions = storageData?.ui?.bookCreator?.suggestions;
    return {
      bookType: BOOK_TYPES,
      genre: suggestions?.genres ?? [],
      worldLore: [] as never[],  // WorldLore has separate handling
      setting: suggestions?.settings ?? [],
      audience: suggestions?.audiences ?? [],
      plot: suggestions?.plots ?? [],
      narrative: suggestions?.narratives ?? [],
      style: suggestions?.styles ?? [],
      character: suggestions?.characters ?? [],
      section: suggestions?.sections ?? [],
      review: [] as never[],
    };
  }, [storageData?.ui?.bookCreator?.suggestions]);

  /**
   * Get items for a specific step
   */
  const getItemsForStep = useCallback((step: BookCreatorStep): EntityItem[] => {
    if (step === 'bookType' || step === 'review') return [];
    return items[step] as EntityItem[];
  }, [items]);

  // ============================================================================
  // Selected Items Extraction
  // ============================================================================

  const selected = useMemo<SelectedMap>(() => {
    const book = storageData?.book;
    const seriesData = currentSeries?.seriesData;

    return {
      // Series-level entities: read from series_data (no fallback to book_data)
      // bookType: series-level with book-level fallback for standalone books
      bookType: (seriesData?.bookType as BookType) ?? book?.bookType ?? null,
      genre: (seriesData?.genre as Genre) ?? null,
      worldLore: null, // WorldLore has separate handling (stored in cnt_worlds.world_data)
      setting: (seriesData?.setting as Setting) ?? null,
      audience: (seriesData?.audience as Audience) ?? null,
      narrative: (seriesData?.narrative as Narrative) ?? null,
      style: (seriesData?.style as Style) ?? null,
      // Book-level entities: read from book_data
      plot: book?.plot ?? null,
      character: null, // Characters are multi-select
      section: null,   // Sections are multi-select
      review: null,
    };
  }, [storageData?.book, currentSeries?.seriesData]);

  /**
   * Get selected item for a specific step
   */
  const getSelectedForStep = useCallback((step: BookCreatorStep): EntityItem | BookType | null => {
    return selected[step];
  }, [selected]);

  /**
   * Select an item and persist to storage.
   * Series-level entities (genre, setting, audience, narrative, style) are written to series_data.
   * Book-level entities (bookType, plot) are written to book_data.
   *
   * @since BS02 - Series-level entities route to SeriesContext
   */
  const selectItem = useCallback(<T extends EntityItem | BookType>(
    step: BookCreatorStep,
    item: T | null
  ) => {
    // Series-level entities: write to series_data via PATCH merge
    if (isSeriesLevelStep(step) && currentSeries?.id) {
      const fieldUpdate = { [step]: item };
      updateSeriesDataField(currentSeries.id, fieldUpdate).catch((err) => {
        logger.error('Failed to update series data', {
          context: 'useBookCreatorData.selectItem',
          error: String(err),
          metadata: { step, seriesId: currentSeries.id },
        });
      });
      return;
    }

    // Book-level entities: write to book_data (unchanged)
    updateData(prev => {
      const newBook = { ...prev.book };

      switch (step) {
        case 'bookType':
          newBook.bookType = item as BookType;
          break;
        case 'plot':
          newBook.plot = item as Plot | undefined;
          break;
        // character and section are handled by add/remove functions (multi-select)
        // series-level steps handled above via updateSeriesDataField
      }

      return {
        ...prev,
        book: newBook,
      };
    });
  }, [updateData, currentSeries?.id, updateSeriesDataField]);

  // ============================================================================
  // Multi-Select: Characters (Database-backed via WorldContext)
  // ============================================================================

  const addedCharacters = useMemo<Character[]>(() => {
    const characterEntities = getEntitiesByType('character');
    return characterEntities.map(entityToCharacter);
  }, [getEntitiesByType]);

  const addCharacter = useCallback(async (character: Character) => {
    const worldId = storageData?.book?.worldId;
    if (!worldId) {
      logger.error('No worldId available - book must have a world', { context: 'useBookCreatorData' });
      toast.error(t('bookCreator.character.noWorld', 'Book must have a world to add characters'));
      return;
    }

    // Check if character already exists
    const existing = addedCharacters.find(c => c.name === character.name);
    if (existing) {
      logger.debug('Character already exists', { context: 'useBookCreatorData', metadata: { name: character.name } });
      return;
    }

    try {
      await createEntity(worldId, 'character', character.name, characterToEntityData(character));
      logger.debug('Character saved to database', { context: 'useBookCreatorData', metadata: { name: character.name } });
    } catch (error) {
      logger.error('Failed to save character', { context: 'useBookCreatorData', error: String(error) });
      toast.error(t('bookCreator.character.saveFailed', 'Failed to save character'));
    }
  }, [storageData?.book?.worldId, addedCharacters, createEntity, toast, t]);

  const removeCharacter = useCallback(async (character: Character) => {
    // Find the entity ID from the character
    const entity = entities.find(e => e.entityType === 'character' && e.name === character.name);
    if (!entity) {
      logger.warn('Character entity not found', { context: 'useBookCreatorData', metadata: { name: character.name } });
      return;
    }

    try {
      await deleteEntity(entity.id);
      logger.debug('Character deleted from database', { context: 'useBookCreatorData', metadata: { name: character.name } });
    } catch (error) {
      logger.error('Failed to delete character', { context: 'useBookCreatorData', error: String(error) });
      toast.error(t('bookCreator.character.deleteFailed', 'Failed to delete character'));
    }
  }, [entities, deleteEntity, toast, t]);

  const isCharacterAdded = useCallback((character: Character): boolean => {
    return addedCharacters.some(c => c.name === character.name);
  }, [addedCharacters]);

  const addAllCharacters = useCallback(async (characters: Character[]): Promise<void> => {
    const worldId = storageData?.book?.worldId;
    if (!worldId) {
      logger.error('No worldId available - book must have a world', { context: 'useBookCreatorData' });
      toast.error(t('bookCreator.character.noWorld', 'Book must have a world to add characters'));
      return;
    }

    // Filter out already added characters
    const charactersToAdd = characters.filter(
      char => !addedCharacters.some(c => c.name === char.name)
    );

    if (charactersToAdd.length === 0) {
      logger.debug('All characters already added', { context: 'useBookCreatorData' });
      return;
    }

    logger.debug('Adding characters in order', { context: 'useBookCreatorData', metadata: { count: charactersToAdd.length } });

    // Add characters sequentially to preserve order
    for (const character of charactersToAdd) {
      try {
        await createEntity(worldId, 'character', character.name, characterToEntityData(character));
        logger.debug('Character saved', { context: 'useBookCreatorData', metadata: { name: character.name } });
      } catch (error) {
        logger.error('Failed to save character', { context: 'useBookCreatorData', error: String(error), metadata: { name: character.name } });
        toast.error(t('bookCreator.character.saveFailed', 'Failed to save character'));
        // Continue with next character instead of stopping
      }
    }
  }, [storageData?.book?.worldId, addedCharacters, createEntity, toast, t]);

  // ============================================================================
  // Multi-Select: Sections (Database-backed via SectionContext)
  // ============================================================================

  const addedSections = useMemo<Section[]>(() => {
    return dbSections.map(bookSectionToSection);
  }, [dbSections]);

  const addSection = useCallback(async (section: Section) => {
    const bookId = getActiveBookId();
    if (!bookId) {
      logger.error('No bookId available - must have active book', { context: 'useBookCreatorData' });
      toast.error(t('bookCreator.section.noBook', 'Must have active book to add sections'));
      return;
    }

    // Check if section already exists
    const existing = addedSections.find(s => s.name === section.name);
    if (existing) {
      logger.debug('Section already exists', { context: 'useBookCreatorData', metadata: { name: section.name } });
      return;
    }

    try {
      await createSection(bookId, section.name, section.description || '');
      logger.debug('Section saved to database', { context: 'useBookCreatorData', metadata: { name: section.name } });
    } catch (error) {
      logger.error('Failed to save section', { context: 'useBookCreatorData', error: String(error) });
      toast.error(t('bookCreator.section.saveFailed', 'Failed to save section'));
    }
  }, [getActiveBookId, addedSections, createSection, toast, t]);

  const removeSection = useCallback(async (section: Section) => {
    // Find the section in database
    const dbSection = dbSections.find(s => s.name === section.name);
    if (!dbSection) {
      logger.warn('Section not found in database', { context: 'useBookCreatorData', metadata: { name: section.name } });
      return;
    }

    try {
      await deleteSection(dbSection.id);
      logger.debug('Section deleted from database', { context: 'useBookCreatorData', metadata: { name: section.name } });
    } catch (error) {
      logger.error('Failed to delete section', { context: 'useBookCreatorData', error: String(error) });
      toast.error(t('bookCreator.section.deleteFailed', 'Failed to delete section'));
    }
  }, [dbSections, deleteSection, toast, t]);

  const isSectionAdded = useCallback((section: Section): boolean => {
    return addedSections.some(s => s.name === section.name);
  }, [addedSections]);

  const addAllSections = useCallback(async (sections: Section[]): Promise<void> => {
    const bookId = getActiveBookId();
    if (!bookId) {
      logger.error('No bookId available - must have active book', { context: 'useBookCreatorData' });
      toast.error(t('bookCreator.section.noBook', 'Must have active book to add sections'));
      return;
    }

    // Filter out already added sections
    const sectionsToAdd = sections.filter(
      sec => !addedSections.some(s => s.name === sec.name)
    );

    if (sectionsToAdd.length === 0) {
      logger.debug('All sections already added', { context: 'useBookCreatorData' });
      return;
    }

    logger.debug('Adding sections in order', { context: 'useBookCreatorData', metadata: { count: sectionsToAdd.length } });

    // Add sections sequentially to preserve order
    for (const section of sectionsToAdd) {
      try {
        await createSection(bookId, section.name, section.description || '');
        logger.debug('Section saved', { context: 'useBookCreatorData', metadata: { name: section.name } });
      } catch (error) {
        logger.error('Failed to save section', { context: 'useBookCreatorData', error: String(error), metadata: { name: section.name } });
        toast.error(t('bookCreator.section.saveFailed', 'Failed to save section'));
        // Continue with next section instead of stopping
      }
    }
  }, [getActiveBookId, addedSections, createSection, toast, t]);

  // ============================================================================
  // Book Context
  // ============================================================================

  // Build series context for episode consistency (other episode summaries)
  const seriesContext = useMemo<BookCreatorSeriesContext | undefined>(() => {
    if (!currentSeries || seriesEpisodes.length === 0) {
      return undefined;
    }

    const activeBookId = getActiveBookId();

    // Find current episode by matching bookId
    const currentEpisode = seriesEpisodes.find(ep => ep.bookId === activeBookId);

    // Build other episodes array (excluding current episode)
    const otherEpisodes: OtherEpisodeContext[] = seriesEpisodes
      .filter(ep => ep.bookId !== activeBookId)
      .map(ep => ({
        episodeNumber: ep.episodeNumber,
        title: ep.title,
        description: ep.description || undefined,
        status: ep.status,
        bookSummary: ep.episodeData?.bookSummary || undefined,
      }));

    // Only create seriesContext if there are other episodes to reference
    if (otherEpisodes.length === 0) {
      return undefined;
    }

    return {
      seriesId: currentSeries.id,
      seriesTitle: currentSeries.title,
      currentEpisodeNumber: currentEpisode?.episodeNumber,
      mainPlot: currentSeries.seriesData?.mainPlot,
      otherEpisodes,
    };
  }, [currentSeries, seriesEpisodes, getActiveBookId]);

  const bookContext = useMemo<BookContext>(() => {
    const seriesData = currentSeries?.seriesData;
    return {
      bookId: getActiveBookId() ?? undefined,
      worldId: storageData?.book?.worldId ?? undefined,
      bookType: selected.bookType ?? undefined,
      language: storageData?.book?.language ?? undefined,
      // Series-level fields from series_data
      genre: (seriesData?.genre as Genre) ?? undefined,
      worldLore: worldLore ?? undefined,  // World-level consistency data
      seriesContext: seriesContext,  // Series context for episode consistency
      setting: (seriesData?.setting as Setting) ?? undefined,
      audience: (seriesData?.audience as Audience) ?? undefined,
      narrative: (seriesData?.narrative as Narrative) ?? undefined,
      // Book-level fields
      plot: selected.plot ?? undefined,
      characters: addedCharacters,
      sections: addedSections,
    };
  }, [getActiveBookId, selected, addedCharacters, addedSections, storageData?.book?.language, storageData?.book?.worldId, currentSeries?.seriesData, worldLore, seriesContext]);

  const compressionViewPreferences = useMemo<CompressionViewPreferences>(() => {
    return storageData?.ui?.bookCreator?.compressionViewPreferences ?? {};
  }, [storageData?.ui?.bookCreator?.compressionViewPreferences]);

  // ============================================================================
  // Reset
  // ============================================================================

  const reset = useCallback(() => {
    // Reset storage (metadata only - entities/sections are in database)
    // Series-level fields (genre, setting, audience, narrative, style) are NOT reset here
    // — they live in series_data and are managed via SeriesContext
    updateData(prev => ({
      ...prev,
      book: {
        ...prev.book,
        bookType: undefined,
        plot: undefined,
        // Don't reset characters/sections - they're in database
        // Don't reset genre/setting/audience/narrative/style - they're in series_data
      },
      ui: {
        ...prev.ui,
        bookCreator: {
          ...prev.ui.bookCreator,
          currentStep: 'bookType',
          suggestions: {
            genres: [],
            settings: [],
            audiences: [],
            plots: [],
            narratives: [],
            styles: [],
            characters: [],
            sections: [],
          },
        },
      },
    }));
  }, [updateData]);

  // ============================================================================
  // Return
  // ============================================================================

  return {
    // Items
    items,
    getItemsForStep,

    // Selection
    selected,
    selectItem,
    getSelectedForStep,

    // Multi-select: Characters
    addedCharacters,
    addCharacter,
    removeCharacter,
    isCharacterAdded,
    addAllCharacters,

    // Multi-select: Sections
    addedSections,
    addSection,
    removeSection,
    isSectionAdded,
    addAllSections,

    // Context
    bookContext,
    compressionViewPreferences,

    // Storage status
    isStorageLoading,

    // Reset
    reset,
  };
}

export default useBookCreatorData;
