// @vitest-environment jsdom
/**
 * ScribomateBookStorageContext Tests
 *
 * Tests for the book storage context, specifically focusing on
 * API response format parsing to prevent regressions.
 *
 * Background: A bug was introduced when API routes were migrated to use
 * successResponse() which wraps data in { success, data: {...} }, but
 * syncFromServer was not updated to read from response.data.book.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import React, { ReactNode } from 'react';

// Mock the apiClient before importing the context
vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

// Mock supabase client
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'test-token' } },
      }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
  }),
}));

// Mock AuthContext
vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isLoading: false,
    user: { id: 'test-user-id' },
  }),
}));

import { apiClient } from '@/lib/services/api.client';
import {
  ScribomateBookStorageProvider,
  useScribomateBookStorage,
} from '@/lib/contexts/ScribomateBookStorageContext';

// Test wrapper component
function TestWrapper({ children }: { children: ReactNode }) {
  return (
    <ScribomateBookStorageProvider>
      {children}
    </ScribomateBookStorageProvider>
  );
}

describe('ScribomateBookStorageContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Clear localStorage
    if (typeof window !== 'undefined') {
      localStorage.clear();
    }
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('syncFromServer - API Response Format', () => {
    /**
     * CRITICAL TEST: Ensures syncFromServer correctly parses the API response format.
     *
     * The API returns: { success: true, data: { book: { ... } } }
     * NOT: { book: { ... } }
     *
     * This test prevents regression of the bug where response.book was accessed
     * instead of response.data.book, causing all book data to be undefined.
     */
    it('correctly parses { success, data: { book } } API response format', async () => {
      // Arrange: Mock API to return the ACTUAL format used by successResponse()
      const mockBookData = {
        book: {
          bookType: 'novel',
          language: 'de',
          worldId: 'world-123',
          creationMode: 'whiteboard',
        },
        _meta: {
          version: '3.0',
        },
      };

      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-123',
            title: 'Test Book',
            book_data: mockBookData,
            creation_mode: 'whiteboard',
            entry_strategy: 'wild-ideas',
          },
        },
      });

      // Act: Render hook and trigger syncFromServer
      const { result } = renderHook(() => useScribomateBookStorage(), {
        wrapper: TestWrapper,
      });

      await act(async () => {
        await result.current.syncFromServer('book-123');
      });

      // Assert: Book data should be correctly parsed
      await waitFor(() => {
        expect(result.current.data?.book?.bookType).toBe('novel');
        expect(result.current.data?.book?.language).toBe('de');
        expect(result.current.data?.book?.worldId).toBe('world-123');
      });

      // Verify apiClient was called with correct endpoint
      expect(apiClient.get).toHaveBeenCalledWith('/api/books/book-123');
    });

    it('handles missing book data gracefully', async () => {
      // Arrange: Mock API to return empty book_data
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-456',
            title: 'Empty Book',
            book_data: {},
          },
        },
      });

      // Act
      const { result } = renderHook(() => useScribomateBookStorage(), {
        wrapper: TestWrapper,
      });

      await act(async () => {
        await result.current.syncFromServer('book-456');
      });

      // Assert: Should not crash, data should be migrated to v3.0 structure
      await waitFor(() => {
        expect(result.current.data?._meta?.version).toBe('3.0');
      });
    });

    it('extracts book title from API response', async () => {
      // Arrange
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-789',
            title: 'My Amazing Book',
            book_data: { book: {} },
          },
        },
      });

      // Act
      const { result } = renderHook(() => useScribomateBookStorage(), {
        wrapper: TestWrapper,
      });

      await act(async () => {
        await result.current.syncFromServer('book-789');
      });

      // Assert: Title should be extracted from top-level book object
      await waitFor(() => {
        expect(result.current.bookTitle).toBe('My Amazing Book');
      });
    });

    it('determines creation mode from API response', async () => {
      // Arrange: Test whiteboard detection via entry_strategy
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-wb',
            title: 'Whiteboard Book',
            book_data: {},
            entry_strategy: 'dialog', // Has entry_strategy = whiteboard origin
          },
        },
      });

      // Act
      const { result } = renderHook(() => useScribomateBookStorage(), {
        wrapper: TestWrapper,
      });

      await act(async () => {
        await result.current.syncFromServer('book-wb');
      });

      // Assert: Should detect whiteboard as creation mode
      await waitFor(() => {
        expect(result.current.creationMode).toBe('whiteboard');
      });
    });
  });

  describe('API Response Format Contract', () => {
    /**
     * This test documents the expected API response format.
     * If the API format changes, this test should be updated along with syncFromServer.
     */
    it('documents expected GET /api/books/:id response format', () => {
      // This is the format that successResponse({ book }) produces
      const expectedFormat = {
        success: true,
        data: {
          book: {
            id: 'string',
            title: 'string',
            book_data: {
              // ScribomateBookData structure
              book: {
                bookType: 'novel | childrens_book | young_adult',
                language: 'de | en',
                worldId: 'uuid',
              },
              _meta: {
                version: '3.0',
              },
            },
            creation_mode: 'whiteboard | book-creator | story-spark | null',
            entry_strategy: 'dialog | decomposition | wild-ideas | null',
          },
        },
      };

      // This test serves as documentation - it always passes
      expect(expectedFormat.success).toBe(true);
      expect(expectedFormat.data.book).toBeDefined();
    });
  });

  describe('syncedBookId - F5 Reload Fix', () => {
    /**
     * CRITICAL TEST: Verifies that syncedBookId is set after successful syncFromServer.
     *
     * This state is used by useSectionCreator to trigger section loading.
     * Unlike getActiveBookId() which returns a ref value (doesn't trigger re-renders),
     * syncedBookId is React state that triggers component re-renders when changed.
     *
     * Bug: F5 page reload on Section Creator showed empty data because:
     * 1. After refresh, activeBookIdRef.current was null
     * 2. syncFromServer() set the ref after API call completed
     * 3. But useSectionCreator's useEffect had getActiveBookId as dependency
     * 4. Since getActiveBookId (the callback reference) didn't change, the effect didn't re-run
     * 5. Sections were never loaded
     *
     * Fix: Added syncedBookId state that changes when sync completes, triggering re-renders.
     */
    it('sets syncedBookId after successful syncFromServer', async () => {
      // Arrange
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-sync-test',
            title: 'Sync Test Book',
            book_data: { book: {} },
          },
        },
      });

      // Act
      const { result } = renderHook(() => useScribomateBookStorage(), {
        wrapper: TestWrapper,
      });

      // Initially syncedBookId should be null
      expect(result.current.syncedBookId).toBeNull();

      await act(async () => {
        await result.current.syncFromServer('book-sync-test');
      });

      // Assert: syncedBookId should be set to the book ID
      await waitFor(() => {
        expect(result.current.syncedBookId).toBe('book-sync-test');
      });
    });

    it('syncedBookId updates when syncing a different book', async () => {
      // Arrange
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-1',
            title: 'Book 1',
            book_data: { book: {} },
          },
        },
      });

      const { result } = renderHook(() => useScribomateBookStorage(), {
        wrapper: TestWrapper,
      });

      // Sync first book
      await act(async () => {
        await result.current.syncFromServer('book-1');
      });

      await waitFor(() => {
        expect(result.current.syncedBookId).toBe('book-1');
      });

      // Arrange: Mock for second book
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-2',
            title: 'Book 2',
            book_data: { book: {} },
          },
        },
      });

      // Sync second book
      await act(async () => {
        await result.current.syncFromServer('book-2');
      });

      // Assert: syncedBookId should update to new book
      await waitFor(() => {
        expect(result.current.syncedBookId).toBe('book-2');
      });
    });

    it('resetData clears syncedBookId', async () => {
      // Arrange: First sync a book
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: {
          book: {
            id: 'book-to-reset',
            title: 'Reset Test',
            book_data: { book: {} },
          },
        },
      });

      const { result } = renderHook(() => useScribomateBookStorage(), {
        wrapper: TestWrapper,
      });

      await act(async () => {
        await result.current.syncFromServer('book-to-reset');
      });

      await waitFor(() => {
        expect(result.current.syncedBookId).toBe('book-to-reset');
      });

      // Act: Reset data
      await act(async () => {
        await result.current.resetData();
      });

      // Assert: syncedBookId should be null
      await waitFor(() => {
        expect(result.current.syncedBookId).toBeNull();
      });
    });
  });
});
