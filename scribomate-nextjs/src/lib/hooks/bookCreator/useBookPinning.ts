// src/lib/hooks/bookCreator/useBookPinning.ts
/**
 * Hook for managing pinned items in the BookCreator wizard
 * Pinned items stay at the top of suggestion lists across generations
 *
 * @since Hook Composition Refactoring:
 * - Now uses shared getTypedEntityId from types.ts (eliminates duplication)
 */

import { useCallback, useMemo } from 'react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import type {
  Genre,
  Setting,
  Audience,
  Plot,
  Narrative,
  Style,
  Character,
  Section,
} from '@/types/ScribomateBookData';
import { getTypedEntityId } from './types';

export interface UseBookPinningReturn {
  // Check if item is pinned
  isPinnedGenre: (item: Genre) => boolean;
  isPinnedSetting: (item: Setting) => boolean;
  isPinnedAudience: (item: Audience) => boolean;
  isPinnedPlot: (item: Plot) => boolean;
  isPinnedNarrative: (item: Narrative) => boolean;
  isPinnedStyle: (item: Style) => boolean;
  isPinnedCharacter: (item: Character) => boolean;
  isPinnedSection: (item: Section) => boolean;

  // Toggle pin state
  togglePinGenre: (item: Genre) => void;
  togglePinSetting: (item: Setting) => void;
  togglePinAudience: (item: Audience) => void;
  togglePinPlot: (item: Plot) => void;
  togglePinNarrative: (item: Narrative) => void;
  togglePinStyle: (item: Style) => void;
  togglePinCharacter: (item: Character) => void;
  togglePinSection: (item: Section) => void;

  // Generic helpers (from shared types)
  getEntityId: typeof getTypedEntityId;
}

/**
 * Hook for managing pinned items in the BookCreator
 * Pinned items persist across AI generations and stay at top of lists
 */
export function useBookPinning(): UseBookPinningReturn {
  const { data, updateData } = useScribomateBookStorage();

  // Get pinned items from storage
  const pinnedItems = useMemo(() => {
    return data?.ui?.bookCreator?.pinnedItems ?? {
      genres: [],
      settings: [],
      audiences: [],
      plots: [],
      narratives: [],
      styles: [],
      characters: [],
      sections: [],
    };
  }, [data?.ui?.bookCreator?.pinnedItems]);

  // isPinned functions
  const isPinnedGenre = useCallback((item: Genre) => {
    const id = getTypedEntityId.genre(item);
    return pinnedItems.genres.includes(id);
  }, [pinnedItems.genres]);

  const isPinnedSetting = useCallback((item: Setting) => {
    const id = getTypedEntityId.setting(item);
    return pinnedItems.settings.includes(id);
  }, [pinnedItems.settings]);

  const isPinnedAudience = useCallback((item: Audience) => {
    const id = getTypedEntityId.audience(item);
    return pinnedItems.audiences.includes(id);
  }, [pinnedItems.audiences]);

  const isPinnedPlot = useCallback((item: Plot) => {
    const id = getTypedEntityId.plot(item);
    return pinnedItems.plots.includes(id);
  }, [pinnedItems.plots]);

  const isPinnedNarrative = useCallback((item: Narrative) => {
    const id = getTypedEntityId.narrative(item);
    return pinnedItems.narratives.includes(id);
  }, [pinnedItems.narratives]);

  const isPinnedStyle = useCallback((item: Style) => {
    const id = getTypedEntityId.style(item);
    return pinnedItems.styles?.includes(id) ?? false;
  }, [pinnedItems.styles]);

  const isPinnedCharacter = useCallback((item: Character) => {
    const id = getTypedEntityId.character(item);
    return pinnedItems.characters.includes(id);
  }, [pinnedItems.characters]);

  const isPinnedSection = useCallback((item: Section) => {
    const id = getTypedEntityId.section(item);
    return pinnedItems.sections.includes(id);
  }, [pinnedItems.sections]);

  // Helper to create toggle function
  const createTogglePin = <T,>(
    entityType: 'genres' | 'settings' | 'audiences' | 'plots' | 'narratives' | 'styles' | 'characters' | 'sections',
    getId: (item: T) => string
  ) => {
    return (item: T) => {
      const id = getId(item);
      updateData(prev => {
        const currentPinned = prev.ui.bookCreator.pinnedItems[entityType] || [];
        const isPinned = currentPinned.includes(id);

        return {
          ...prev,
          ui: {
            ...prev.ui,
            bookCreator: {
              ...prev.ui.bookCreator,
              pinnedItems: {
                ...prev.ui.bookCreator.pinnedItems,
                [entityType]: isPinned
                  ? currentPinned.filter((i: string) => i !== id)
                  : [...currentPinned, id],
              },
            },
          },
        };
      });
    };
  };

  // Toggle pin functions
  const togglePinGenre = useCallback(
    createTogglePin<Genre>('genres', getTypedEntityId.genre),
    [updateData]
  );

  const togglePinSetting = useCallback(
    createTogglePin<Setting>('settings', getTypedEntityId.setting),
    [updateData]
  );

  const togglePinAudience = useCallback(
    createTogglePin<Audience>('audiences', getTypedEntityId.audience),
    [updateData]
  );

  const togglePinPlot = useCallback(
    createTogglePin<Plot>('plots', getTypedEntityId.plot),
    [updateData]
  );

  const togglePinNarrative = useCallback(
    createTogglePin<Narrative>('narratives', getTypedEntityId.narrative),
    [updateData]
  );

  const togglePinStyle = useCallback(
    createTogglePin<Style>('styles', getTypedEntityId.style),
    [updateData]
  );

  const togglePinCharacter = useCallback(
    createTogglePin<Character>('characters', getTypedEntityId.character),
    [updateData]
  );

  const togglePinSection = useCallback(
    createTogglePin<Section>('sections', getTypedEntityId.section),
    [updateData]
  );

  return {
    // isPinned
    isPinnedGenre,
    isPinnedSetting,
    isPinnedAudience,
    isPinnedPlot,
    isPinnedNarrative,
    isPinnedStyle,
    isPinnedCharacter,
    isPinnedSection,

    // togglePin
    togglePinGenre,
    togglePinSetting,
    togglePinAudience,
    togglePinPlot,
    togglePinNarrative,
    togglePinStyle,
    togglePinCharacter,
    togglePinSection,

    // Helpers (from shared types)
    getEntityId: getTypedEntityId,
  };
}

export default useBookPinning;
