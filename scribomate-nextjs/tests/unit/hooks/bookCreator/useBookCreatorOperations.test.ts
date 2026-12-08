// @vitest-environment jsdom
/**
 * useBookCreatorOperations Hook Tests
 *
 * Tests the API operations hook for generation with pinning preservation.
 * This is the most critical hook as it contains the complex merge logic.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Mock dependencies
vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: vi.fn(),
}));

vi.mock('@/lib/contexts/ModelSelectionContext', () => ({
  useModelSelection: vi.fn(),
}));

vi.mock('@/lib/contexts/JudyContext', () => ({
  useJudyOptional: vi.fn(),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: vi.fn(() => ({
    t: (key: string, fallback: string) => fallback,
  })),
}));

vi.mock('@/lib/services/bookCreator.service', () => ({
  bookCreatorService: {
    generateGenres: vi.fn(),
    generateSettings: vi.fn(),
    generateAudiences: vi.fn(),
    generatePlots: vi.fn(),
    generateNarratives: vi.fn(),
    generateStyles: vi.fn(),
    generateCharacters: vi.fn(),
    generateSections: vi.fn(),
  },
}));

vi.mock('@/lib/utils/promptEnrichment', () => ({
  enrichBookContext: vi.fn((context) => context),
}));

import { useBookCreatorOperations } from '@/lib/hooks/bookCreator/useBookCreatorOperations';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useJudyOptional } from '@/lib/contexts/JudyContext';
import { useToast } from '@/lib/hooks/useToast';
import { bookCreatorService } from '@/lib/services/bookCreator.service';
import type { LoadingMap } from '@/lib/hooks/bookCreator/types';

describe('useBookCreatorOperations', () => {
  // Config mock (simulating what wizard hook provides)
  const mockSetIsLoading = vi.fn();
  const mockSetError = vi.fn();
  const mockConfig = {
    setIsLoading: mockSetIsLoading,
    setError: mockSetError,
  };

  // Data deps mock (simulating what data hook provides)
  const mockDataDeps = {
    bookContext: {
      bookId: 'mock-book-id',
      worldId: 'mock-world-id',
      bookType: 'novel' as const,
      language: 'de' as const,
    },
    compressionViewPreferences: {},
    addedCharacters: [],
    addedSections: [],
  };

  const mockUpdateData = vi.fn();
  const mockToast = {
    success: vi.fn(),
    error: vi.fn(),
    successWithQuota: vi.fn(),
  };

  const mockStorageData = {
    book: {
      language: 'de' as const,
      genre: { name: 'Fantasy', _id: 'selected-genre', description: 'Fantasy genre', coreElements: [] },
    },
    ui: {
      bookCreator: {
        suggestions: {
          genres: [
            { name: 'Fantasy', _id: 'selected-genre', description: 'Fantasy genre', coreElements: [] },
            { name: 'Old Genre', _id: 'old-genre', description: 'Old genre', coreElements: [] },
          ],
          settings: [],
          audiences: [],
          plots: [],
          narratives: [],
          styles: [],
          characters: [],
          sections: [],
        },
        pinnedItems: {
          genres: ['pinned-genre'],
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
  };

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useScribomateBookStorage).mockReturnValue({
      data: mockStorageData,
      updateData: mockUpdateData,
      isLoading: false,
      getActiveBookId: vi.fn(() => 'mock-book-id'),
    } as never);

    vi.mocked(useModelSelection).mockReturnValue({
      getTemperature: vi.fn(() => 0.7),
      getTemperaturePreset: vi.fn(() => 'balanced'),
      getReasoningEffort: vi.fn(() => undefined),
      supportsReasoning: vi.fn(() => false),
      getSelectedModel: vi.fn(() => 'test-model'),
    } as never);

    vi.mocked(useJudyOptional).mockReturnValue({
      checkRules: vi.fn(),
    } as never);

    vi.mocked(useToast).mockReturnValue(mockToast as never);
  });

  describe('initialization', () => {
    it('returns generateForStep function', () => {
      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      expect(result.current).toHaveProperty('generateForStep');
      expect(typeof result.current.generateForStep).toBe('function');
    });
  });

  describe('generateForStep', () => {
    it('sets loading state during generation', async () => {
      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [{ name: 'New Genre', _id: 'new-genre', description: 'New genre', coreElements: [] }],
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      const generatePromise = act(async () => {
        await result.current.generateForStep('genre', 'Test prompt');
      });

      // Should set loading true at start
      expect(mockSetIsLoading).toHaveBeenCalledWith(expect.any(Function));

      await generatePromise;

      // Should set loading false at end
      const lastCall = mockSetIsLoading.mock.calls[mockSetIsLoading.mock.calls.length - 1];
      const setterFn = lastCall[0];
      const loadingState = setterFn({ genre: true } as LoadingMap);
      expect(loadingState.genre).toBe(false);
    });

    it('calls correct service method for each entity type', async () => {
      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [],
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test prompt', 'test-model');
      });

      expect(bookCreatorService.generateGenres).toHaveBeenCalledWith(
        'Test prompt',
        expect.any(Object),
        'test-model',
        'balanced',
        undefined
      );
    });

    it('shows success toast with quota info', async () => {
      const quotaInfo = { creditsUsed: 5, creditsRemaining: 95 };
      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [{ name: 'Genre', _id: 'g1', description: 'Genre description', coreElements: [] }],
        quotaInfo,
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test');
      });

      expect(mockToast.successWithQuota).toHaveBeenCalledWith(
        expect.any(String),
        quotaInfo
      );
    });

    it('sets error state on failure', async () => {
      const error = new Error('API Error');
      vi.mocked(bookCreatorService.generateGenres).mockRejectedValue(error);

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test');
      });

      expect(mockSetError).toHaveBeenCalledWith(error);
    });

    it('clears error before new generation', async () => {
      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [],
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test');
      });

      expect(mockSetError).toHaveBeenCalledWith(null);
    });

    it('ignores invalid step types', async () => {
      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        // @ts-expect-error - Testing invalid step
        await result.current.generateForStep('bookType', 'Test');
      });

      expect(bookCreatorService.generateGenres).not.toHaveBeenCalled();
      expect(mockSetIsLoading).not.toHaveBeenCalled();
    });
  });

  describe('pinning merge logic', () => {
    it('preserves pinned items during regeneration', async () => {
      const pinnedGenre = { name: 'Pinned Genre', _id: 'pinned-genre', description: 'Pinned genre', coreElements: [] };
      const newGenre = { name: 'New Genre', _id: 'new-genre', description: 'New genre', coreElements: [] };

      // Setup: pinned genre exists in previous suggestions
      const storageWithPinned = {
        ...mockStorageData,
        ui: {
          bookCreator: {
            suggestions: {
              ...mockStorageData.ui.bookCreator.suggestions,
              genres: [pinnedGenre, { name: 'Old', _id: 'old', description: 'Old genre', coreElements: [] }],
            },
            pinnedItems: {
              ...mockStorageData.ui.bookCreator.pinnedItems,
              genres: ['pinned-genre'],
            },
          },
        },
      };

      vi.mocked(useScribomateBookStorage).mockReturnValue({
        data: storageWithPinned,
        updateData: mockUpdateData,
        isLoading: false,
        getActiveBookId: vi.fn(() => 'mock-book-id'),
      } as never);

      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [newGenre],
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test');
      });

      expect(mockUpdateData).toHaveBeenCalled();
      const updateFn = mockUpdateData.mock.calls[0][0];
      const newState = updateFn(storageWithPinned);

      // Pinned item should be first
      expect(newState.ui.bookCreator.suggestions.genres[0]).toEqual(pinnedGenre);
      // New item should be included
      expect(newState.ui.bookCreator.suggestions.genres).toContainEqual(newGenre);
    });

    it('preserves selected items during regeneration', async () => {
      const selectedGenre = { name: 'Selected Genre', _id: 'selected-id', description: 'Selected genre', coreElements: [] };
      const newGenre = { name: 'New Genre', _id: 'new-genre', description: 'New genre', coreElements: [] };

      const storageWithSelected = {
        book: {
          language: 'de' as const,
          genre: selectedGenre,
        },
        ui: {
          bookCreator: {
            suggestions: {
              genres: [selectedGenre],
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
          },
        },
      };

      vi.mocked(useScribomateBookStorage).mockReturnValue({
        data: storageWithSelected,
        updateData: mockUpdateData,
        isLoading: false,
        getActiveBookId: vi.fn(() => 'mock-book-id'),
      } as never);

      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [newGenre],
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test');
      });

      const updateFn = mockUpdateData.mock.calls[0][0];
      const newState = updateFn(storageWithSelected);

      // Selected item should be preserved
      expect(newState.ui.bookCreator.suggestions.genres).toContainEqual(selectedGenre);
    });

    it('removes duplicates from merged results', async () => {
      const genre = { name: 'Same Genre', _id: 'same-id', description: 'Same genre', coreElements: [] };

      const storageWithDupe = {
        book: { language: 'de' as const },
        ui: {
          bookCreator: {
            suggestions: {
              genres: [genre],
              settings: [],
              audiences: [],
              plots: [],
              narratives: [],
              styles: [],
              characters: [],
              sections: [],
            },
            pinnedItems: {
              genres: ['same-id'], // Pinned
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
      };

      vi.mocked(useScribomateBookStorage).mockReturnValue({
        data: storageWithDupe,
        updateData: mockUpdateData,
        isLoading: false,
        getActiveBookId: vi.fn(() => 'mock-book-id'),
      } as never);

      // API returns same item (duplicate)
      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [genre],
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test');
      });

      const updateFn = mockUpdateData.mock.calls[0][0];
      const newState = updateFn(storageWithDupe);

      // Should only have one instance of the genre (deduped)
      expect(newState.ui.bookCreator.suggestions.genres).toHaveLength(1);
      expect(newState.ui.bookCreator.suggestions.genres[0]).toEqual(genre);
    });

    it('excludes addedCharacters from character suggestions (shown in sidepanel only)', async () => {
      const existingCharacter = { name: 'Hero', _id: 'hero-id', description: 'Hero character' };
      const newCharacter = { name: 'Villain', description: 'Villain character' }; // No _id (new from AI)

      const dataDepsWithCharacters = {
        ...mockDataDeps,
        addedCharacters: [existingCharacter],
      };

      vi.mocked(bookCreatorService.generateCharacters).mockResolvedValue({
        items: [newCharacter, { ...existingCharacter }], // API returns existing too (same name)
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, dataDepsWithCharacters)
      );

      await act(async () => {
        await result.current.generateForStep('character', 'Test');
      });

      const updateFn = mockUpdateData.mock.calls[0][0];
      const newState = updateFn(mockStorageData);

      // Only NEW characters should appear in suggestions (existing ones are in sidepanel)
      // The existing character (Hero) should be filtered out by name match
      expect(newState.ui.bookCreator.suggestions.characters).toHaveLength(1);
      expect(newState.ui.bookCreator.suggestions.characters[0].name).toEqual('Villain');
      // New character should have a temp UUID assigned
      expect(newState.ui.bookCreator.suggestions.characters[0]._id).toMatch(/^temp-/);
    });
  });

  describe('Judy integration', () => {
    it('increments generation count and checks rules', async () => {
      const mockCheckRules = vi.fn();
      vi.mocked(useJudyOptional).mockReturnValue({
        checkRules: mockCheckRules,
      } as never);

      vi.mocked(bookCreatorService.generateGenres).mockResolvedValue({
        items: [],
        quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
      });

      const { result } = renderHook(() =>
        useBookCreatorOperations(mockConfig, mockDataDeps)
      );

      await act(async () => {
        await result.current.generateForStep('genre', 'Test 1');
      });

      expect(mockCheckRules).toHaveBeenCalledWith({
        feature: 'book-creator',
        messageCount: 1,
        trigger: 'messageCount',
      });

      await act(async () => {
        await result.current.generateForStep('genre', 'Test 2');
      });

      expect(mockCheckRules).toHaveBeenCalledWith({
        feature: 'book-creator',
        messageCount: 2,
        trigger: 'messageCount',
      });
    });
  });

  describe('all entity types', () => {
    const entityTypes = [
      { type: 'genre', method: 'generateGenres' },
      { type: 'setting', method: 'generateSettings' },
      { type: 'audience', method: 'generateAudiences' },
      { type: 'plot', method: 'generatePlots' },
      { type: 'narrative', method: 'generateNarratives' },
      { type: 'style', method: 'generateStyles' },
      { type: 'character', method: 'generateCharacters' },
      { type: 'section', method: 'generateSections' },
    ] as const;

    entityTypes.forEach(({ type, method }) => {
      it(`calls ${method} for ${type} step`, async () => {
        vi.mocked(bookCreatorService[method]).mockResolvedValue({
          items: [],
          quotaInfo: { creditsUsed: 1, creditsRemaining: 99 },
        });

        const { result } = renderHook(() =>
          useBookCreatorOperations(mockConfig, mockDataDeps)
        );

        await act(async () => {
          await result.current.generateForStep(type, 'Test prompt');
        });

        expect(bookCreatorService[method]).toHaveBeenCalled();
      });
    });
  });
});
