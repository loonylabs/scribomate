'use client';

/**
 * useEnsureSeries Hook
 *
 * Ensures that a book has a series associated with it.
 * If the book doesn't have a series_id, creates one on-demand.
 *
 * This supports the series architecture where:
 * - Genre, Setting, Audience, Narrative, Style live at series level
 * - Plot and Sections remain at book level
 * - Series is created transparently when entering BookCreator
 *
 * Pattern: Same as useEnsureBookWorld (idempotent, useRef guards)
 *
 * @since BS02 - Book Creator Series Integration
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { API_ENDPOINTS } from '@/config/api.endpoints';

export interface UseEnsureSeriesOptions {
  /** If true, skips the series creation check. */
  skip?: boolean;
}

export interface UseEnsureSeriesResult {
  /** True when the book has a series (either existing or newly created) */
  isReady: boolean;
  /** True while creating a series for the book */
  isCreatingSeries: boolean;
  /** Error message if series creation failed */
  error: string | null;
  /** The series ID (existing or newly created) */
  seriesId: string | null;
}

interface BookResponse {
  success: boolean;
  data: {
    book: {
      id: string;
      title: string;
      world_id: string | null;
      series_id: string | null;
    };
  };
}

export function useEnsureSeries(
  bookId: string | null,
  worldId: string | null,
  options?: UseEnsureSeriesOptions
): UseEnsureSeriesResult {
  const { skip = false } = options || {};
  const { createSeries, loadSeriesById, createEpisode } = useSeries();
  const { data: storageData } = useScribomateBookStorage();

  const [isReady, setIsReady] = useState(false);
  const [isCreatingSeries, setIsCreatingSeries] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seriesId, setSeriesId] = useState<string | null>(null);

  // Prevent double execution
  const isProcessingRef = useRef(false);
  const processedBookIdRef = useRef<string | null>(null);

  const ensureSeries = useCallback(async (id: string, wId: string) => {
    // Prevent double execution for same book
    if (isProcessingRef.current || processedBookIdRef.current === id) {
      return;
    }

    isProcessingRef.current = true;
    setError(null);

    try {
      // Fetch book to check series_id
      logger.debug('Checking series for book', { context: 'useEnsureSeries', metadata: { bookId: id } });
      const bookResponse = await apiClient.get<BookResponse>(API_ENDPOINTS.BOOK_BY_ID(id));

      if (!bookResponse.success) {
        throw new Error('Failed to fetch book');
      }

      const book = bookResponse.data.book;

      if (book.series_id) {
        // Book already has a series - load it into context
        logger.debug('Book has series', { context: 'useEnsureSeries', metadata: { seriesId: book.series_id } });
        setSeriesId(book.series_id);
        await loadSeriesById(book.series_id);
        processedBookIdRef.current = id;
        setIsReady(true);
        return;
      }

      // Book doesn't have a series - create one
      logger.debug('Creating series for book', { context: 'useEnsureSeries', metadata: { bookId: id, worldId: wId } });
      setIsCreatingSeries(true);

      const bookTitle = storageData?.book?.title || book.title || 'Untitled';
      const newSeries = await createSeries(wId, `${bookTitle} Series`);
      logger.debug('Series created', { context: 'useEnsureSeries', metadata: { seriesId: newSeries.id } });

      // Link book to series via API
      await apiClient.put(API_ENDPOINTS.BOOK_BY_ID(id), {
        seriesId: newSeries.id,
      });

      // Create first episode linking to this book
      await createEpisode(newSeries.id, bookTitle, {
        description: '',
        episodeNumber: 1,
        bookId: id,
      });

      logger.debug('Book linked to series, episode created', { context: 'useEnsureSeries' });

      // Load series into context (with episodes)
      await loadSeriesById(newSeries.id);
      setSeriesId(newSeries.id);
      processedBookIdRef.current = id;
      setIsReady(true);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to ensure book series';
      logger.error('Error ensuring book series', { context: 'useEnsureSeries', error: errorMessage });
      setError(errorMessage);
      // Still mark as ready even on error - let the UI decide how to handle
      setIsReady(true);
    } finally {
      isProcessingRef.current = false;
      setIsCreatingSeries(false);
    }
  }, [createSeries, createEpisode, loadSeriesById, storageData?.book?.title]);

  useEffect(() => {
    // If skip option is set, mark as ready immediately
    if (skip) {
      setIsReady(true);
      return;
    }

    // If no bookId or worldId yet, stay in "not ready" state (don't set ready=true!)
    if (!bookId || !worldId) {
      return;
    }

    // Reset state when bookId changes
    if (processedBookIdRef.current !== bookId) {
      setIsReady(false);
      setSeriesId(null);
      setError(null);
    }

    ensureSeries(bookId, worldId);
  }, [bookId, worldId, skip, ensureSeries]);

  return {
    isReady,
    isCreatingSeries,
    error,
    seriesId,
  };
}
