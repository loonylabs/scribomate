/**
 * Preferences Server Actions Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getModelSelections,
  setModelSelection,
  bulkSetModelSelections,
  getValidUseCases,
} from '@/app/actions/preferences';
import { createMockSupabaseClient } from '../../mocks/supabase';

// Mock the server Supabase client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Mock next/cache
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

describe('Preferences Server Actions', () => {
  const mockUserId = 'test-user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getModelSelections', () => {
    it('returns model selections for authenticated user', async () => {
      // Arrange
      const mockPreferences = [
        { preference_key: 'generate-genre', preference_value: 'gemini-2.5-flash' },
        { preference_key: 'generate-critique', preference_value: 'claude-sonnet-4-5' },
      ];

      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          user_preferences: { data: mockPreferences, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await getModelSelections();

      // Assert
      expect(result.selections['generate-genre']).toBe('gemini-2.5-flash');
      expect(result.selections['generate-critique']).toBe('claude-sonnet-4-5');
    });

    it('returns empty object when no preferences exist', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          user_preferences: { data: [], error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await getModelSelections();

      // Assert
      expect(result.selections).toEqual({});
    });

    it('throws error when not authenticated', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: null,
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act & Assert
      await expect(getModelSelections()).rejects.toThrow('Unauthorized');
    });
  });

  describe('setModelSelection', () => {
    it('saves model selection for valid use case', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          user_preferences: { data: null, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await setModelSelection('generate-genre', 'gemini-2.5-flash');

      // Assert
      expect(result.success).toBe(true);
      expect(revalidatePath).toHaveBeenCalledWith('/settings');
    });

    it('throws error for invalid use case', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act & Assert
      await expect(setModelSelection('invalid-use-case', 'model')).rejects.toThrow(
        'Invalid use case'
      );
    });

    it('throws error for invalid model ID', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act & Assert
      await expect(setModelSelection('generate-genre', '')).rejects.toThrow(
        'Invalid or missing modelId'
      );
    });

    it('throws error for model ID exceeding max length', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      const longModelId = 'a'.repeat(151);

      // Act & Assert
      await expect(setModelSelection('generate-genre', longModelId)).rejects.toThrow(
        'Invalid or missing modelId'
      );
    });
  });

  describe('bulkSetModelSelections', () => {
    it('saves multiple model selections at once', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          user_preferences: { data: null, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      const selections = {
        'generate-genre': 'gemini-2.5-flash',
        'generate-critique': 'claude-sonnet-4-5',
        'generate-beats': 'claude-sonnet-4-5',
      };

      // Act
      const result = await bulkSetModelSelections(selections);

      // Assert
      expect(result.success).toBe(true);
      expect(result.count).toBe(3);
      expect(revalidatePath).toHaveBeenCalledWith('/settings');
    });

    it('filters out invalid use cases', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          user_preferences: { data: null, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      const selections = {
        'generate-genre': 'gemini-2.5-flash',
        'invalid-use-case': 'some-model',
        'generate-critique': 'claude-sonnet-4-5',
      };

      // Act
      const result = await bulkSetModelSelections(selections);

      // Assert
      expect(result.success).toBe(true);
      expect(result.count).toBe(2); // Only valid use cases
    });

    it('returns count 0 when all entries are invalid', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      const selections = {
        'invalid-1': 'model',
        'invalid-2': 'model',
      };

      // Act
      const result = await bulkSetModelSelections(selections);

      // Assert
      expect(result.success).toBe(true);
      expect(result.count).toBe(0);
    });

    it('throws error when exceeding max entries', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Create object with 101 entries
      const selections: Record<string, string> = {};
      for (let i = 0; i < 101; i++) {
        selections[`key-${i}`] = 'model';
      }

      // Act & Assert
      await expect(bulkSetModelSelections(selections)).rejects.toThrow(
        'Too many selections (max 100)'
      );
    });
  });

  describe('getValidUseCases', () => {
    it('returns list of valid use cases', async () => {
      // Act
      const result = await getValidUseCases();

      // Assert
      expect(result.useCases).toContain('generate-genre');
      expect(result.useCases).toContain('generate-critique');
      expect(result.useCases).toContain('whiteboard-chat');
      expect(result.useCases.length).toBeGreaterThan(10);
    });
  });
});
