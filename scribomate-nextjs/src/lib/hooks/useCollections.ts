/**
 * useCollections hook
 *
 * Manages collection state for the Plot Manager UI:
 * - Loads collections with item counts
 * - Maintains a bookCollectionMap for quick-assign checkmarks
 * - Provides CRUD wrappers and optimistic toggle
 *
 * @since Plot Management - Collection System
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { CollectionService } from '@/lib/services/collection.service';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import type { CollectionWithItemCount, CollectionType } from '@/types/collection.types';

/** Map of bookId → array of collectionIds the book belongs to */
export type BookCollectionMap = Record<string, string[]>;

export function useCollections() {
  const toast = useToast();

  const [collections, setCollections] = useState<CollectionWithItemCount[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [bookCollectionMap, setBookCollectionMap] = useState<BookCollectionMap>({});

  const loadCollections = useCallback(async () => {
    try {
      setIsLoading(true);
      const [fetched, memberships] = await Promise.all([
        CollectionService.fetchCollections(),
        CollectionService.fetchMemberships(),
      ]);

      setCollections(fetched);

      // Build bookCollectionMap
      const map: BookCollectionMap = {};
      for (const m of memberships) {
        if (!map[m.bookId]) map[m.bookId] = [];
        map[m.bookId].push(m.collectionId);
      }
      setBookCollectionMap(map);
    } catch (error) {
      logger.error('Failed to load collections', { context: 'useCollections', error: String(error) });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  const createCollection = useCallback(async (
    title: string,
    options?: { description?: string; collectionType?: CollectionType }
  ) => {
    try {
      const collection = await CollectionService.createCollection(title, options);
      setCollections((prev) => [{ ...collection, itemCount: 0 }, ...prev]);
      return collection;
    } catch (error) {
      logger.error('Failed to create collection', { context: 'useCollections', error: String(error) });
      throw error;
    }
  }, []);

  const updateCollection = useCallback(async (
    collectionId: string,
    updates: { title?: string; description?: string; collectionType?: CollectionType }
  ) => {
    try {
      const updated = await CollectionService.updateCollection(collectionId, updates);
      setCollections((prev) =>
        prev.map((c) => (c.id === collectionId ? { ...c, ...updated } : c))
      );
      return updated;
    } catch (error) {
      logger.error('Failed to update collection', { context: 'useCollections', error: String(error) });
      throw error;
    }
  }, []);

  const deleteCollection = useCallback(async (collectionId: string) => {
    try {
      await CollectionService.deleteCollection(collectionId);
      setCollections((prev) => prev.filter((c) => c.id !== collectionId));
      if (selectedCollectionId === collectionId) {
        setSelectedCollectionId(null);
      }
      // Clean up bookCollectionMap
      setBookCollectionMap((prev) => {
        const next = { ...prev };
        for (const bookId of Object.keys(next)) {
          next[bookId] = next[bookId].filter((cid) => cid !== collectionId);
          if (next[bookId].length === 0) delete next[bookId];
        }
        return next;
      });
    } catch (error) {
      logger.error('Failed to delete collection', { context: 'useCollections', error: String(error) });
      throw error;
    }
  }, [selectedCollectionId]);

  const toggleBookCollection = useCallback(async (collectionId: string, bookId: string) => {
    const currentIds = bookCollectionMap[bookId] || [];
    const isInCollection = currentIds.includes(collectionId);

    // Optimistic update
    setBookCollectionMap((prev) => {
      const next = { ...prev };
      if (isInCollection) {
        next[bookId] = (next[bookId] || []).filter((cid) => cid !== collectionId);
        if (next[bookId].length === 0) delete next[bookId];
      } else {
        next[bookId] = [...(next[bookId] || []), collectionId];
      }
      return next;
    });

    // Optimistic item count update
    setCollections((prev) =>
      prev.map((c) => {
        if (c.id !== collectionId) return c;
        return { ...c, itemCount: c.itemCount + (isInCollection ? -1 : 1) };
      })
    );

    try {
      if (isInCollection) {
        await CollectionService.removeBookFromCollection(collectionId, bookId);
      } else {
        await CollectionService.addBooksToCollection(collectionId, [bookId]);
      }
    } catch (error) {
      // Rollback on failure
      setBookCollectionMap((prev) => {
        const next = { ...prev };
        if (isInCollection) {
          next[bookId] = [...(next[bookId] || []), collectionId];
        } else {
          next[bookId] = (next[bookId] || []).filter((cid) => cid !== collectionId);
          if (next[bookId].length === 0) delete next[bookId];
        }
        return next;
      });
      setCollections((prev) =>
        prev.map((c) => {
          if (c.id !== collectionId) return c;
          return { ...c, itemCount: c.itemCount + (isInCollection ? 1 : -1) };
        })
      );
      logger.error('Failed to toggle book collection', { context: 'useCollections', error: String(error) });
      toast.error('Failed to update collection');
    }
  }, [bookCollectionMap, toast]);

  return {
    collections,
    isLoading,
    selectedCollectionId,
    setSelectedCollectionId,
    bookCollectionMap,
    loadCollections,
    createCollection,
    updateCollection,
    deleteCollection,
    toggleBookCollection,
  };
}
