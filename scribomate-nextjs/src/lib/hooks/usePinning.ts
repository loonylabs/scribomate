// src/lib/hooks/usePinning.ts
/**
 * Generic hook for pinning/unpinning entities in ScribomateBookData
 * Used to mark entities as "favorites" or "pinned" for easy access
 */

import { useCallback } from 'react';
import { useScribomateBookStorage } from '../contexts/ScribomateBookStorageContext';
import type { BookCreatorStep } from '@/types/ScribomateBookData';

// Entity type to pinned items key mapping
const ENTITY_TO_PINNED_KEY: Record<BookCreatorStep, string> = {
  bookType: 'bookTypes',
  genre: 'genres',
  worldLore: 'worldLores', // WorldLore has separate handling, but needs key for completeness
  setting: 'settings',
  audience: 'audiences',
  plot: 'plots',
  narrative: 'narratives',
  style: 'styles',
  character: 'characters',
  section: 'sections',
  review: 'reviews',
};

/**
 * Get ID from an entity item
 */
export function getEntityId(item: any): string {
  return item._id || item.id || item.name || item.Name || '';
}

/**
 * Dedupe list by ID while preserving order
 */
export function dedupeById<T>(items: T[], idOf: (item: T) => string | undefined | null): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const it of items) {
    const id = idOf(it);
    const key = typeof id === 'string' ? id : '';
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(it);
    }
    if (!key && !seen.has('__noid__')) {
      seen.add('__noid__');
      result.push(it);
    }
  }
  return result;
}

/**
 * Hook for pinning/unpinning entities
 */
export function usePinning() {
  const { data, updateData } = useScribomateBookStorage();

  /**
   * Check if an entity is pinned
   */
  const isPinned = useCallback(
    (entityType: BookCreatorStep, item: any): boolean => {
      if (!data?.ui?.bookCreator?.pinnedItems) return false;
      const pinnedKey = ENTITY_TO_PINNED_KEY[entityType];
      const pinnedItems = (data.ui.bookCreator.pinnedItems as any)[pinnedKey] || [];
      const id = getEntityId(item);
      return pinnedItems.includes(id);
    },
    [data]
  );

  /**
   * Toggle pin state for an entity
   */
  const togglePin = useCallback(
    async (entityType: BookCreatorStep, item: any) => {
      if (!data?.ui?.bookCreator?.pinnedItems) return;

      const pinnedKey = ENTITY_TO_PINNED_KEY[entityType];
      const id = getEntityId(item);
      if (!id) return;

      await updateData((prev) => {
        const currentPinned = (prev.ui.bookCreator.pinnedItems as any)[pinnedKey] || [];
        const isPinned = currentPinned.includes(id);
        const newPinned = isPinned
          ? currentPinned.filter((i: string) => i !== id)
          : [...currentPinned, id];

        return {
          ...prev,
          ui: {
            ...prev.ui,
            bookCreator: {
              ...prev.ui.bookCreator,
              pinnedItems: {
                ...prev.ui.bookCreator.pinnedItems,
                [pinnedKey]: newPinned,
              },
            },
          },
        };
      });
    },
    [data, updateData]
  );

  /**
   * Pin an entity (add to pinned list if not already)
   */
  const pin = useCallback(
    async (entityType: BookCreatorStep, item: any) => {
      if (!isPinned(entityType, item)) {
        await togglePin(entityType, item);
      }
    },
    [isPinned, togglePin]
  );

  /**
   * Unpin an entity (remove from pinned list if present)
   */
  const unpin = useCallback(
    async (entityType: BookCreatorStep, item: any) => {
      if (isPinned(entityType, item)) {
        await togglePin(entityType, item);
      }
    },
    [isPinned, togglePin]
  );

  /**
   * Get all pinned IDs for an entity type
   */
  const getPinnedIds = useCallback(
    (entityType: BookCreatorStep): string[] => {
      if (!data?.ui?.bookCreator?.pinnedItems) return [];
      const pinnedKey = ENTITY_TO_PINNED_KEY[entityType];
      return (data.ui.bookCreator.pinnedItems as any)[pinnedKey] || [];
    },
    [data]
  );

  /**
   * Clear all pins for an entity type
   */
  const clearPins = useCallback(
    async (entityType: BookCreatorStep) => {
      const pinnedKey = ENTITY_TO_PINNED_KEY[entityType];
      await updateData((prev) => ({
        ...prev,
        ui: {
          ...prev.ui,
          bookCreator: {
            ...prev.ui.bookCreator,
            pinnedItems: {
              ...prev.ui.bookCreator.pinnedItems,
              [pinnedKey]: [],
            },
          },
        },
      }));
    },
    [updateData]
  );

  return {
    isPinned,
    togglePin,
    pin,
    unpin,
    getPinnedIds,
    clearPins,
    getEntityId,
    dedupeById,
  };
}

export default usePinning;
