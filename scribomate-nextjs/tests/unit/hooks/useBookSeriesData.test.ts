// @vitest-environment jsdom
/**
 * useBookSeriesData Hook Tests
 *
 * Tests unified read access to book + series data.
 *
 * @since BS02 - Book Creator Series Integration
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

// Mock dependencies
vi.mock('@/lib/contexts/SeriesContext', () => ({
  useSeries: vi.fn(),
}));

vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: vi.fn(),
}));

import { useBookSeriesData, isSeriesLevelStep, SERIES_LEVEL_FIELDS } from '@/lib/hooks/useBookSeriesData';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';

const mockGenre = { name: 'Fantasy', description: 'A fantasy genre', _id: 'g-1' };
const mockSetting = { name: 'Medieval', description: 'Medieval setting', _id: 's-1' };
const mockAudience = { name: 'Young Adult', description: 'YA readers', _id: 'a-1' };
const mockNarrative = { name: 'First Person', description: 'First person POV', _id: 'n-1' };
const mockStyle = { name: 'Lyrical', description: 'Lyrical prose', _id: 'st-1' };
const mockPlot = { name: 'Quest', description: 'A quest plot', _id: 'p-1' };

describe('useBookSeriesData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns series-level fields from currentSeries.seriesData', () => {
    vi.mocked(useSeries).mockReturnValue({
      currentSeries: {
        id: 'series-1',
        seriesData: {
          genre: mockGenre,
          // setting is now book-level (episode-specific)
          audience: mockAudience,
          narrative: mockNarrative,
          style: mockStyle,
          bookType: 'novel',
        },
      },
    } as never);

    vi.mocked(useScribomateBookStorage).mockReturnValue({
      data: {
        book: {
          setting: mockSetting, // Setting is now book-level
          plot: mockPlot,
          language: 'de',
        },
      },
    } as never);

    const { result } = renderHook(() => useBookSeriesData());

    // Series-level fields
    expect(result.current.genre).toEqual(mockGenre);
    expect(result.current.audience).toEqual(mockAudience);
    expect(result.current.narrative).toEqual(mockNarrative);
    expect(result.current.style).toEqual(mockStyle);
    expect(result.current.bookType).toBe('novel');

    // Book-level fields (including setting - now episode-specific)
    expect(result.current.setting).toEqual(mockSetting);
    expect(result.current.plot).toEqual(mockPlot);
    expect(result.current.language).toBe('de');

    expect(result.current.seriesId).toBe('series-1');
    expect(result.current.isSeriesBound).toBe(true);
  });

  it('returns undefined series fields when no currentSeries', () => {
    vi.mocked(useSeries).mockReturnValue({
      currentSeries: null,
    } as never);

    vi.mocked(useScribomateBookStorage).mockReturnValue({
      data: {
        book: {
          genre: mockGenre, // This is in book_data but should NOT be returned
          plot: mockPlot,
          bookType: 'novel',
          language: 'en',
        },
      },
    } as never);

    const { result } = renderHook(() => useBookSeriesData());

    // Series-level: undefined (no fallback to book_data)
    expect(result.current.genre).toBeUndefined();
    expect(result.current.setting).toBeUndefined();
    expect(result.current.audience).toBeUndefined();
    expect(result.current.narrative).toBeUndefined();
    expect(result.current.style).toBeUndefined();

    // Book-level: from book_data
    expect(result.current.plot).toEqual(mockPlot);
    expect(result.current.bookType).toBe('novel');

    expect(result.current.seriesId).toBeNull();
    expect(result.current.isSeriesBound).toBe(false);
  });

  it('handles partially populated series data', () => {
    vi.mocked(useSeries).mockReturnValue({
      currentSeries: {
        id: 'series-2',
        seriesData: {
          genre: mockGenre,
          // setting, audience, narrative, style not yet set
        },
      },
    } as never);

    vi.mocked(useScribomateBookStorage).mockReturnValue({
      data: { book: {} },
    } as never);

    const { result } = renderHook(() => useBookSeriesData());

    expect(result.current.genre).toEqual(mockGenre);
    expect(result.current.setting).toBeUndefined();
    expect(result.current.isSeriesBound).toBe(true);
  });
});

describe('isSeriesLevelStep', () => {
  it('returns true for series-level steps', () => {
    expect(isSeriesLevelStep('genre')).toBe(true);
    expect(isSeriesLevelStep('audience')).toBe(true);
    expect(isSeriesLevelStep('narrative')).toBe(true);
    expect(isSeriesLevelStep('style')).toBe(true);
    expect(isSeriesLevelStep('bookType')).toBe(true);
  });

  it('returns false for book-level steps', () => {
    // Setting is now book-level (episode-specific) since WorldLore feature
    expect(isSeriesLevelStep('setting')).toBe(false);
    expect(isSeriesLevelStep('plot')).toBe(false);
    expect(isSeriesLevelStep('character')).toBe(false);
    expect(isSeriesLevelStep('section')).toBe(false);
    expect(isSeriesLevelStep('review')).toBe(false);
    expect(isSeriesLevelStep('worldLore')).toBe(false);
  });
});

describe('SERIES_LEVEL_FIELDS', () => {
  it('contains exactly the 5 series-level fields', () => {
    // Setting was moved to book-level (episode-specific), bookType added to series-level
    expect(SERIES_LEVEL_FIELDS).toEqual(['genre', 'audience', 'narrative', 'style', 'bookType']);
    expect(SERIES_LEVEL_FIELDS).toHaveLength(5);
  });
});
