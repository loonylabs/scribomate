'use client';

/**
 * useEnsureBookWorld Hook
 *
 * Ensures that a book has a world associated with it.
 * If the book doesn't have a world_id, creates one on-demand.
 *
 * This supports the "world-less" book creation pattern where:
 * - Books are created without worlds (Story Spark, Whiteboard)
 * - World is created on-demand when entering BookCreator
 *
 * Usage:
 * ```typescript
 * const { isReady, isCreatingWorld, error } = useEnsureBookWorld(bookId);
 *
 * if (!isReady) return <LoadingState />;
 * ```
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { API_ENDPOINTS } from '@/config/api.endpoints';

export interface UseEnsureBookWorldOptions {
  /**
   * If true, skips the world creation check.
   * Useful for pages that don't need worlds.
   */
  skip?: boolean;
}

export interface UseEnsureBookWorldResult {
  /**
   * True when the book has a world (either existing or newly created)
   */
  isReady: boolean;

  /**
   * True while creating a world for the book
   */
  isCreatingWorld: boolean;

  /**
   * Error message if world creation failed
   */
  error: string | null;

  /**
   * The world ID (existing or newly created)
   */
  worldId: string | null;
}

interface BookResponse {
  success: boolean;
  data: {
    book: {
      id: string;
      title: string;
      world_id: string | null;
    };
  };
}

export function useEnsureBookWorld(
  bookId: string | null,
  options?: UseEnsureBookWorldOptions
): UseEnsureBookWorldResult {
  const { skip = false } = options || {};
  const { createWorld, setCurrentWorld } = useWorld();
  const { updateData } = useScribomateBookStorage();

  const [isReady, setIsReady] = useState(false);
  const [isCreatingWorld, setIsCreatingWorld] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [worldId, setWorldId] = useState<string | null>(null);

  // Prevent double execution
  const isProcessingRef = useRef(false);
  const processedBookIdRef = useRef<string | null>(null);

  const ensureWorld = useCallback(async (id: string) => {
    // Prevent double execution for same book
    if (isProcessingRef.current || processedBookIdRef.current === id) {
      return;
    }

    isProcessingRef.current = true;
    setError(null);

    try {
      // Fetch book to check world_id
      logger.debug('Checking world for book', { context: 'useEnsureBookWorld', metadata: { bookId: id } });
      const bookResponse = await apiClient.get<BookResponse>(API_ENDPOINTS.BOOK_BY_ID(id));

      if (!bookResponse.success) {
        throw new Error('Failed to fetch book');
      }

      const book = bookResponse.data.book;

      if (book.world_id) {
        // Book already has a world
        logger.debug('Book has world', { context: 'useEnsureBookWorld', metadata: { worldId: book.world_id } });
        setWorldId(book.world_id);
        // Sync to storage context so other hooks can access it
        await updateData((prev) => ({
          ...prev,
          book: { ...prev.book, worldId: book.world_id ?? undefined },
        }));
        processedBookIdRef.current = id;
        setIsReady(true);
        return;
      }

      // Book doesn't have a world - create one
      logger.debug('Creating world for book', { context: 'useEnsureBookWorld', metadata: { bookId: id } });
      setIsCreatingWorld(true);

      const newWorld = await createWorld(`${book.title}'s World`);
      logger.debug('World created', { context: 'useEnsureBookWorld', metadata: { worldId: newWorld.id } });

      // Update book with new world_id
      await apiClient.put(API_ENDPOINTS.BOOK_BY_ID(id), {
        worldId: newWorld.id,
      });
      logger.debug('Book updated with world_id', { context: 'useEnsureBookWorld' });

      // Set current world in context
      setCurrentWorld(newWorld);
      setWorldId(newWorld.id);
      // Sync to storage context so other hooks can access it
      await updateData((prev) => ({
        ...prev,
        book: { ...prev.book, worldId: newWorld.id },
      }));
      processedBookIdRef.current = id;
      setIsReady(true);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to ensure book world';
      logger.error('Error ensuring book world', { context: 'useEnsureBookWorld', error: errorMessage });
      setError(errorMessage);
      // Still mark as ready even on error - let the UI decide how to handle
      setIsReady(true);
    } finally {
      isProcessingRef.current = false;
      setIsCreatingWorld(false);
    }
  }, [createWorld, setCurrentWorld, updateData]);

  useEffect(() => {
    // If skip option is set, mark as ready immediately
    if (skip) {
      setIsReady(true);
      return;
    }

    // If no bookId yet, stay in "not ready" state (don't set ready=true!)
    if (!bookId) {
      return;
    }

    // Reset state when bookId changes
    if (processedBookIdRef.current !== bookId) {
      setIsReady(false);
      setWorldId(null);
      setError(null);
    }

    ensureWorld(bookId);
  }, [bookId, skip, ensureWorld]);

  return {
    isReady,
    isCreatingWorld,
    error,
    worldId,
  };
}
