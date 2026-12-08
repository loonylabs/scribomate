/**
 * useIllustrationDataProvider Hook
 *
 * React hook wrapper for IllustrationDataProvider.
 * Creates and caches the appropriate provider based on book data.
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

'use client';

import { useMemo } from 'react';
import type { Locale } from '@/lib/ai/schemas/types';
import {
  createIllustrationDataProvider,
  canCreateProvider,
  type IllustrationDataProvider,
  type ProviderBookData,
} from '@/lib/illustration/providers';
import { useSeries } from '@/lib/contexts/SeriesContext';

interface UseIllustrationDataProviderParams {
  bookId: string;
  bookData: ProviderBookData | null;
  bookLanguage: Locale;
}

interface UseIllustrationDataProviderReturn {
  /** The provider instance (null if data not ready) */
  provider: IllustrationDataProvider | null;
  /** Whether the provider is ready to use */
  isReady: boolean;
  /** Error if provider creation failed */
  error: Error | null;
}

/**
 * Hook to get the IllustrationDataProvider for the current book.
 *
 * Usage:
 * ```typescript
 * const { provider, isReady, error } = useIllustrationDataProvider({
 *   bookId,
 *   bookData,
 *   bookLanguage,
 * });
 *
 * if (error) {
 *   // Handle error
 * }
 *
 * if (isReady && provider) {
 *   const context = provider.getStoryContext();
 * }
 * ```
 */
export function useIllustrationDataProvider({
  bookId,
  bookData,
  bookLanguage,
}: UseIllustrationDataProviderParams): UseIllustrationDataProviderReturn {
  // Enrich bookData with series-level entities (genre, setting, audience, narrative, style)
  const { currentSeries } = useSeries();
  const enrichedBookData = useMemo<ProviderBookData | null>(() => {
    if (!bookData) return null;
    const seriesData = currentSeries?.seriesData;
    if (!seriesData || !bookData.book) return bookData;
    return {
      ...bookData,
      book: {
        ...bookData.book,
        genre: (seriesData.genre as typeof bookData.book.genre) ?? bookData.book.genre,
        setting: (seriesData.setting as typeof bookData.book.setting) ?? bookData.book.setting,
        narrative: (seriesData.narrative as typeof bookData.book.narrative) ?? bookData.book.narrative,
      },
    };
  }, [bookData, currentSeries?.seriesData]);

  return useMemo(() => {
    // No data yet
    if (!enrichedBookData) {
      return {
        provider: null,
        isReady: false,
        error: null,
      };
    }

    // Check if we can create a provider
    if (!canCreateProvider(enrichedBookData)) {
      return {
        provider: null,
        isReady: false,
        error: new Error('Book data is not sufficient for illustration provider'),
      };
    }

    // Try to create the provider
    try {
      const provider = createIllustrationDataProvider(bookId, enrichedBookData, bookLanguage);
      return {
        provider,
        isReady: true,
        error: null,
      };
    } catch (err) {
      return {
        provider: null,
        isReady: false,
        error: err instanceof Error ? err : new Error('Failed to create illustration provider'),
      };
    }
  }, [bookId, enrichedBookData, bookLanguage]);
}
