'use client';

/**
 * useBookSeriesData Hook
 *
 * Provides unified read access to book + series data.
 * Series-level entities (genre, audience, narrative, style, bookType) come from SeriesContext.
 * Book-level entities (setting, plot, language) come from ScribomateBookStorageContext.
 *
 * Setting is now episode-specific (book-level) to allow different settings per episode
 * while maintaining world consistency via WorldLore.
 *
 * bookType uses dual storage: series_data has priority, fallback to book_data for standalone books.
 * No fallback to book_data for other series-level fields — consumers always read from series_data.
 * Story Spark / Whiteboard books have no series → fields come from book_data.
 *
 * @since BS02 - Book Creator Series Integration
 * @since BS05 - bookType moved to series level with book-level fallback
 * @since WorldLore - Setting moved to episode (book) level
 */

import { useMemo } from 'react';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import type { Genre, Setting, Audience, Narrative, Style, Plot } from '@/types/ScribomateBookData';
import { BookType } from '@/types/ScribomateBookData';
import type { BookLanguage } from '@/types/ScribomateBookData';

export interface BookSeriesData {
  // Series-level (from series_data)
  genre?: Genre;
  audience?: Audience;
  narrative?: Narrative;
  style?: Style;

  // Book-level (from book_data)
  setting?: Setting;
  plot?: Plot;
  bookType?: BookType;
  language?: BookLanguage;

  // Meta
  seriesId: string | null;
  isSeriesBound: boolean;
}

/**
 * SERIES_LEVEL_FIELDS - The 5 entities that live at series level.
 * Used by multiple consumers to determine routing logic.
 * bookType is series-level for consistency across episodes, with book-level fallback for standalone books.
 *
 * Note: 'setting' was moved to book-level to allow episode-specific settings while
 * maintaining world consistency via WorldLore.
 */
export const SERIES_LEVEL_FIELDS = ['genre', 'audience', 'narrative', 'style', 'bookType'] as const;
export type SeriesLevelField = typeof SERIES_LEVEL_FIELDS[number];

/**
 * Check if a Book Creator step writes to series-level data.
 */
export function isSeriesLevelStep(step: string): step is SeriesLevelField {
  return (SERIES_LEVEL_FIELDS as readonly string[]).includes(step);
}

export function useBookSeriesData(): BookSeriesData {
  const { currentSeries } = useSeries();
  const { data: storageData } = useScribomateBookStorage();

  return useMemo<BookSeriesData>(() => {
    const seriesData = currentSeries?.seriesData;
    const book = storageData?.book;

    return {
      // Series-level fields always from series_data (no fallback to book_data)
      genre: seriesData?.genre as Genre | undefined,
      audience: seriesData?.audience as Audience | undefined,
      narrative: seriesData?.narrative as Narrative | undefined,
      style: seriesData?.style as Style | undefined,

      // bookType: series-level with book-level fallback for standalone books
      bookType: (seriesData?.bookType as BookType | undefined) ?? book?.bookType,

      // Book-level fields from book_data
      // Setting is now episode-specific to allow different settings per episode
      setting: book?.setting,
      plot: book?.plot,
      language: book?.language,

      // Meta
      seriesId: currentSeries?.id ?? null,
      isSeriesBound: !!currentSeries,
    };
  }, [currentSeries, storageData?.book]);
}
