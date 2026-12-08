// @vitest-environment jsdom
/**
 * useBookCreatorData Hook Tests
 *
 * Tests the data extraction hook for items, selection, and multi-select.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Mock dependencies
vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: vi.fn(),
}));

vi.mock('@/lib/contexts/WorldContext', () => ({
  useWorld: vi.fn(),
}));

vi.mock('@/lib/contexts/SectionContext', () => ({
  useSection: vi.fn(),
}));

vi.mock('@/lib/contexts/SeriesContext', () => ({
  useSeries: vi.fn(),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: vi.fn(() => ({
    t: (key: string, fallback: string) => fallback,
  })),
}));

import { useBookCreatorData } from '@/lib/hooks/bookCreator/useBookCreatorData';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useSection } from '@/lib/contexts/SectionContext';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useToast } from '@/lib/hooks/useToast';
import { BOOK_TYPES } from '@/lib/hooks/bookCreator/types';

describe('useBookCreatorData', () => {
  const mockUpdateData = vi.fn();
  const mockCreateEntity = vi.fn();
  const mockDeleteEntity = vi.fn();
  const mockLoadEntities = vi.fn();
  const mockCreateSection = vi.fn();
  const mockDeleteSection = vi.fn();
  const mockLoadSections = vi.fn();
  const mockToast = {
    success: vi.fn(),
    error: vi.fn(),
    successWithQuota: vi.fn(),
  };

  const mockStorageData = {
    book: {
      worldId: 'mock-world-id',
      language: 'de',
      bookType: 'novel' as const,
      genre: { name: 'Fantasy', _id: 'genre-1', description: 'Fantasy genre', coreElements: [] },
      setting: null,
      audience: null,
      plot: null,
      narrative: null,
      style: null,
    },
    ui: {
      bookCreator: {
        currentStep: 'bookType' as const,
        suggestions: {
          genres: [{ name: 'Fantasy', _id: 'genre-1', description: 'Fantasy genre', coreElements: [] }, { name: 'Sci-Fi', _id: 'genre-2', description: 'Sci-Fi genre', coreElements: [] }],
          settings: [],
          audiences: [],
          plots: [],
          narratives: [],
          styles: [],
          characters: [],
          sections: [],
        },
        pinnedItems: {
          genres: [],
          settings: [],
          audiences: [],
          plots: [],
          narratives: [],
          styles: [],
          characters: [],
          sections: [],
        },
        compressionViewPreferences: {},
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useScribomateBookStorage).mockReturnValue({
      data: mockStorageData,
      updateData: mockUpdateData,
      isLoading: false,
      getActiveBookId: vi.fn(() => 'mock-book-id'),
    } as never);

    vi.mocked(useWorld).mockReturnValue({
      entities: [],
      getEntitiesByType: vi.fn(() => []),
      createEntity: mockCreateEntity,
      deleteEntity: mockDeleteEntity,
      loadEntities: mockLoadEntities,
      worldLore: null,
      loadWorldLore: vi.fn(),
    } as never);

    vi.mocked(useSection).mockReturnValue({
      sections: [],
      loadSections: mockLoadSections,
      createSection: mockCreateSection,
      deleteSection: mockDeleteSection,
    } as never);

    vi.mocked(useToast).mockReturnValue(mockToast as never);

    vi.mocked(useSeries).mockReturnValue({
      currentSeries: {
        id: 'mock-series-id',
        userId: 'mock-user-id',
        worldId: 'mock-world-id',
        title: 'Mock Series',
        description: '',
        status: 'draft' as const,
        seriesData: {
          genre: { name: 'Fantasy', _id: 'genre-1', description: 'Fantasy genre', coreElements: [] },
        },
        displayOrder: 0,
        createdAt: '',
        updatedAt: '',
      },
      updateSeriesDataField: vi.fn(),
      seriesList: [],
      isLoadingSeries: false,
      seriesError: null,
      episodes: [],
      isLoadingEpisodes: false,
      loadSeries: vi.fn(),
      loadSeriesById: vi.fn(),
      createSeries: vi.fn(),
      updateSeries: vi.fn(),
      deleteSeries: vi.fn(),
      setCurrentSeries: vi.fn(),
      loadEpisodes: vi.fn(),
      createEpisode: vi.fn(),
      updateEpisode: vi.fn(),
      deleteEpisode: vi.fn(),
    } as never);
  });

  describe('initialization', () => {
    it('returns all expected properties', () => {
      const { result } = renderHook(() => useBookCreatorData());

      // Items
      expect(result.current).toHaveProperty('items');
      expect(result.current).toHaveProperty('getItemsForStep');

      // Selection
      expect(result.current).toHaveProperty('selected');
      expect(result.current).toHaveProperty('selectItem');
      expect(result.current).toHaveProperty('getSelectedForStep');

      // Multi-select
      expect(result.current).toHaveProperty('addedCharacters');
      expect(result.current).toHaveProperty('addedSections');
      expect(result.current).toHaveProperty('addCharacter');
      expect(result.current).toHaveProperty('removeCharacter');
      expect(result.current).toHaveProperty('addSection');
      expect(result.current).toHaveProperty('removeSection');

      // Context
      expect(result.current).toHaveProperty('bookContext');
      expect(result.current).toHaveProperty('compressionViewPreferences');

      // Storage status
      expect(result.current).toHaveProperty('isStorageLoading');

      // Reset
      expect(result.current).toHaveProperty('reset');
    });
  });

  describe('items extraction', () => {
    it('extracts items from storage suggestions', () => {
      const { result } = renderHook(() => useBookCreatorData());

      expect(result.current.items.genre).toHaveLength(2);
      expect(result.current.items.genre[0].name).toBe('Fantasy');
      expect(result.current.items.genre[1].name).toBe('Sci-Fi');
    });

    it('provides BOOK_TYPES for bookType step', () => {
      const { result } = renderHook(() => useBookCreatorData());

      expect(result.current.items.bookType).toEqual(BOOK_TYPES);
    });

    it('returns empty array for review step', () => {
      const { result } = renderHook(() => useBookCreatorData());

      expect(result.current.items.review).toEqual([]);
    });

    it('getItemsForStep returns correct items', () => {
      const { result } = renderHook(() => useBookCreatorData());

      const genreItems = result.current.getItemsForStep('genre');
      expect(genreItems).toHaveLength(2);

      const bookTypeItems = result.current.getItemsForStep('bookType');
      expect(bookTypeItems).toEqual([]);

      const reviewItems = result.current.getItemsForStep('review');
      expect(reviewItems).toEqual([]);
    });
  });

  describe('selection', () => {
    it('extracts selected items from storage', () => {
      const { result } = renderHook(() => useBookCreatorData());

      expect(result.current.selected.bookType).toBe('novel');
      expect(result.current.selected.genre).toEqual({ name: 'Fantasy', _id: 'genre-1', description: 'Fantasy genre', coreElements: [] });
      expect(result.current.selected.setting).toBeNull();
    });

    it('selectItem routes series-level steps to updateSeriesDataField', () => {
      const mockUpdateSeriesDataField = vi.fn().mockResolvedValue({});
      vi.mocked(useSeries).mockReturnValue({
        ...vi.mocked(useSeries)(),
        updateSeriesDataField: mockUpdateSeriesDataField,
      } as never);

      const { result } = renderHook(() => useBookCreatorData());

      const newGenre = { name: 'Horror', _id: 'genre-3', description: 'Horror genre', coreElements: [] };

      act(() => {
        result.current.selectItem('genre', newGenre);
      });

      // Genre is series-level → should call updateSeriesDataField, NOT updateData
      expect(mockUpdateSeriesDataField).toHaveBeenCalledWith('mock-series-id', { genre: newGenre });
      expect(mockUpdateData).not.toHaveBeenCalled();
    });

    it('selectItem routes book-level steps to updateData', () => {
      const { result } = renderHook(() => useBookCreatorData());

      const newPlot = { name: 'Quest', _id: 'plot-1', description: 'A quest', keyMoments: [] };

      act(() => {
        result.current.selectItem('plot', newPlot);
      });

      expect(mockUpdateData).toHaveBeenCalled();
      const updateFn = mockUpdateData.mock.calls[0][0];
      const newState = updateFn(mockStorageData);
      expect(newState.book.plot).toEqual(newPlot);
    });

    it('getSelectedForStep returns correct selected item', () => {
      const { result } = renderHook(() => useBookCreatorData());

      expect(result.current.getSelectedForStep('bookType')).toBe('novel');
      expect(result.current.getSelectedForStep('genre')).toEqual({ name: 'Fantasy', _id: 'genre-1', description: 'Fantasy genre', coreElements: [] });
      expect(result.current.getSelectedForStep('setting')).toBeNull();
    });
  });

  describe('bookContext', () => {
    it('builds book context from selections', () => {
      const { result } = renderHook(() => useBookCreatorData());

      expect(result.current.bookContext).toEqual(expect.objectContaining({
        bookId: 'mock-book-id',
        worldId: 'mock-world-id',
        bookType: 'novel',
        language: 'de',
        genre: { name: 'Fantasy', _id: 'genre-1', description: 'Fantasy genre', coreElements: [] },
      }));
    });

    it('includes addedCharacters and addedSections in context', () => {
      const { result } = renderHook(() => useBookCreatorData());

      expect(result.current.bookContext.characters).toEqual([]);
      expect(result.current.bookContext.sections).toEqual([]);
    });
  });

  describe('reset', () => {
    it('resets storage state', () => {
      const { result } = renderHook(() => useBookCreatorData());

      act(() => {
        result.current.reset();
      });

      expect(mockUpdateData).toHaveBeenCalled();
      const updateFn = mockUpdateData.mock.calls[0][0];
      const newState = updateFn(mockStorageData);

      expect(newState.book.bookType).toBeUndefined();
      expect(newState.book.plot).toBeUndefined();
      // Genre is NOT reset - it lives in series_data, not book_data
      expect(newState.ui.bookCreator.currentStep).toBe('bookType');
      expect(newState.ui.bookCreator.suggestions.genres).toEqual([]);
    });
  });
});
