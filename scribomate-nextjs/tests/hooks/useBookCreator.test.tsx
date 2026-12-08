// @vitest-environment jsdom
/**
 * useBookCreator Hook Tests
 *
 * Tests the book creator hook's integration with WorldContext and SectionContext.
 * Verifies character and section operations flow correctly to database contexts.
 *
 * @since Entity Schema Refactoring
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import React, { ReactNode } from 'react';
import {
  createMockWorldContext,
  createMockSectionContext,
  createMockStorageContext,
  createMockToastContext,
  createMockTranslation,
  createMockCharacter,
  createMockSection,
  createMockEntity,
  createMockBookSection,
  MockWorldContextValue,
  MockSectionContextValue,
  MockStorageContextValue,
} from '../mocks/contexts';

// Mock all dependencies
vi.mock('@/lib/contexts/WorldContext', () => ({
  useWorld: vi.fn(),
}));

vi.mock('@/lib/contexts/SectionContext', () => ({
  useSection: vi.fn(),
}));

vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: vi.fn(),
}));

vi.mock('@/lib/contexts/SeriesContext', () => ({
  useSeries: vi.fn().mockReturnValue({
    currentSeries: null,
    updateSeriesDataField: vi.fn(),
  }),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: vi.fn(),
}));

vi.mock('@/lib/services/bookCreator.service', () => ({
  bookCreatorService: {
    generateEntity: vi.fn().mockResolvedValue([{ name: 'Generated Entity' }]),
  },
}));

vi.mock('@/lib/utils/promptEnrichment', () => ({
  enrichBookContext: vi.fn(),
}));

vi.mock('@/lib/contexts/ModelSelectionContext', () => ({
  useModelSelection: vi.fn().mockReturnValue({
    selectedModel: 'mock-model',
    updateModel: vi.fn(),
  }),
}));

// Import the hook and mocked modules
import { useBookCreator } from '@/lib/hooks/bookCreator/useBookCreator';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useSection } from '@/lib/contexts/SectionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useToast } from '@/lib/hooks/useToast';
import { useTranslation } from 'react-i18next';

describe('useBookCreator', () => {
  let mockWorldContext: MockWorldContextValue;
  let mockSectionContext: MockSectionContextValue;
  let mockStorageContext: MockStorageContextValue;
  let mockToastContext: ReturnType<typeof createMockToastContext>;
  let mockTranslation: ReturnType<typeof createMockTranslation>;

  beforeEach(() => {
    vi.clearAllMocks();

    // Create fresh mocks for each test
    mockWorldContext = createMockWorldContext();
    mockSectionContext = createMockSectionContext();
    mockStorageContext = createMockStorageContext();
    mockToastContext = createMockToastContext();
    mockTranslation = createMockTranslation();

    // Set up the mocks
    vi.mocked(useWorld).mockReturnValue(mockWorldContext as never);
    vi.mocked(useSection).mockReturnValue(mockSectionContext as never);
    vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);
    vi.mocked(useToast).mockReturnValue(mockToastContext as any);
    vi.mocked(useTranslation).mockReturnValue(mockTranslation as never);
  });

  describe('initialization', () => {
    it('returns expected properties', () => {
      const { result } = renderHook(() => useBookCreator());

      expect(result.current).toHaveProperty('addCharacter');
      expect(result.current).toHaveProperty('removeCharacter');
      expect(result.current).toHaveProperty('isCharacterAdded');
      expect(result.current).toHaveProperty('addSection');
      expect(result.current).toHaveProperty('removeSection');
      expect(result.current).toHaveProperty('isSectionAdded');
      expect(result.current).toHaveProperty('addedCharacters');
      expect(result.current).toHaveProperty('addedSections');
    });

    it('starts with empty addedCharacters when no entities exist', () => {
      mockWorldContext.getEntitiesByType.mockReturnValue([]);

      const { result } = renderHook(() => useBookCreator());

      expect(result.current.addedCharacters).toEqual([]);
    });

    it('converts entities to characters on load', () => {
      const mockEntities = [
        createMockEntity({
          id: 'entity-1',
          name: 'Hero',
          entityType: 'character',
          data: { description: 'A brave hero', appearance: 'Tall' },
        }),
        createMockEntity({
          id: 'entity-2',
          name: 'Villain',
          entityType: 'character',
          data: { description: 'An evil villain' },
        }),
      ];

      mockWorldContext.getEntitiesByType.mockReturnValue(mockEntities);

      const { result } = renderHook(() => useBookCreator());

      expect(result.current.addedCharacters).toHaveLength(2);
      expect(result.current.addedCharacters[0].name).toBe('Hero');
      expect(result.current.addedCharacters[1].name).toBe('Villain');
    });
  });

  describe('addCharacter', () => {
    it('calls createEntity with correct parameters', async () => {
      const character = createMockCharacter({ name: 'New Hero', description: 'A new hero' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.addCharacter(character);
      });

      expect(mockWorldContext.createEntity).toHaveBeenCalledWith(
        'mock-world-id',
        'character',
        'New Hero',
        expect.objectContaining({
          description: 'A new hero',
        })
      );
    });

    it('does not call createEntity when worldId is missing', async () => {
      mockStorageContext.data = { book: {} }; // No worldId
      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);

      const character = createMockCharacter({ name: 'Test' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.addCharacter(character);
      });

      expect(mockWorldContext.createEntity).not.toHaveBeenCalled();
      expect(mockToastContext.error).toHaveBeenCalled();
    });

    it('does not add duplicate character', async () => {
      const existingEntity = createMockEntity({
        id: 'entity-1',
        name: 'Existing Hero',
        entityType: 'character',
      });

      mockWorldContext.getEntitiesByType.mockReturnValue([existingEntity]);

      const character = createMockCharacter({ name: 'Existing Hero' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.addCharacter(character);
      });

      expect(mockWorldContext.createEntity).not.toHaveBeenCalled();
    });

    it('shows error toast on createEntity failure', async () => {
      mockWorldContext.createEntity.mockRejectedValue(new Error('Database error'));

      const character = createMockCharacter({ name: 'Test' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.addCharacter(character);
      });

      expect(mockToastContext.error).toHaveBeenCalled();
    });
  });

  describe('removeCharacter', () => {
    it('calls deleteEntity with correct entity id', async () => {
      const mockEntity = createMockEntity({
        id: 'entity-to-delete',
        name: 'Hero to Delete',
        entityType: 'character',
      });

      mockWorldContext.entities = [mockEntity];
      vi.mocked(useWorld).mockReturnValue(mockWorldContext as never);

      const character = createMockCharacter({ name: 'Hero to Delete' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.removeCharacter(character);
      });

      expect(mockWorldContext.deleteEntity).toHaveBeenCalledWith('entity-to-delete');
    });

    it('does not call deleteEntity when character not found', async () => {
      mockWorldContext.entities = []; // No entities

      const character = createMockCharacter({ name: 'Non-existent' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.removeCharacter(character);
      });

      expect(mockWorldContext.deleteEntity).not.toHaveBeenCalled();
    });

    it('shows error toast on deleteEntity failure', async () => {
      const mockEntity = createMockEntity({
        id: 'entity-1',
        name: 'Hero',
        entityType: 'character',
      });

      mockWorldContext.entities = [mockEntity];
      mockWorldContext.deleteEntity.mockRejectedValue(new Error('Delete failed'));
      vi.mocked(useWorld).mockReturnValue(mockWorldContext as never);

      const character = createMockCharacter({ name: 'Hero' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.removeCharacter(character);
      });

      expect(mockToastContext.error).toHaveBeenCalled();
    });
  });

  describe('isCharacterAdded', () => {
    it('returns true when character is in addedCharacters', () => {
      const mockEntity = createMockEntity({
        name: 'Existing Hero',
        entityType: 'character',
      });

      mockWorldContext.getEntitiesByType.mockReturnValue([mockEntity]);

      const { result } = renderHook(() => useBookCreator());

      const character = createMockCharacter({ name: 'Existing Hero' });

      expect(result.current.isCharacterAdded(character)).toBe(true);
    });

    it('returns false when character is not in addedCharacters', () => {
      mockWorldContext.getEntitiesByType.mockReturnValue([]);

      const { result } = renderHook(() => useBookCreator());

      const character = createMockCharacter({ name: 'New Hero' });

      expect(result.current.isCharacterAdded(character)).toBe(false);
    });
  });

  describe('addSection', () => {
    it('calls createSection with correct parameters', async () => {
      const section = createMockSection({ name: 'Chapter 1', description: 'The beginning' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.addSection(section);
      });

      expect(mockSectionContext.createSection).toHaveBeenCalledWith(
        'mock-book-id',
        'Chapter 1',
        'The beginning'
      );
    });

    it('does not call createSection when bookId is missing', async () => {
      mockStorageContext.getActiveBookId.mockReturnValue(null);
      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);

      const section = createMockSection({ name: 'Test Section' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.addSection(section);
      });

      expect(mockSectionContext.createSection).not.toHaveBeenCalled();
      expect(mockToastContext.error).toHaveBeenCalled();
    });

    it('does not add duplicate section', async () => {
      const existingSection = createMockBookSection({ name: 'Existing Chapter' });
      mockSectionContext.sections = [existingSection];
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const section = createMockSection({ name: 'Existing Chapter' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.addSection(section);
      });

      expect(mockSectionContext.createSection).not.toHaveBeenCalled();
    });
  });

  describe('removeSection', () => {
    it('calls deleteSection with correct section id', async () => {
      const existingSection = createMockBookSection({
        id: 'section-to-delete',
        name: 'Chapter to Delete',
      });

      mockSectionContext.sections = [existingSection];
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const section = createMockSection({ name: 'Chapter to Delete' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.removeSection(section);
      });

      expect(mockSectionContext.deleteSection).toHaveBeenCalledWith('section-to-delete');
    });

    it('does not call deleteSection when section not found', async () => {
      mockSectionContext.sections = [];

      const section = createMockSection({ name: 'Non-existent' });

      const { result } = renderHook(() => useBookCreator());

      await act(async () => {
        await result.current.removeSection(section);
      });

      expect(mockSectionContext.deleteSection).not.toHaveBeenCalled();
    });
  });

  describe('isSectionAdded', () => {
    it('returns true when section is in addedSections', () => {
      const existingSection = createMockBookSection({ name: 'Existing Chapter' });
      mockSectionContext.sections = [existingSection];
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useBookCreator());

      const section = createMockSection({ name: 'Existing Chapter' });

      expect(result.current.isSectionAdded(section)).toBe(true);
    });

    it('returns false when section is not in addedSections', () => {
      mockSectionContext.sections = [];

      const { result } = renderHook(() => useBookCreator());

      const section = createMockSection({ name: 'New Chapter' });

      expect(result.current.isSectionAdded(section)).toBe(false);
    });
  });
});
