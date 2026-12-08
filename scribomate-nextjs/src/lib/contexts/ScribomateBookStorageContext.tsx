'use client';

/**
 * ScribomateBookStorageContext - Book data storage context for Next.js
 *
 * REFACTORED: Server-first architecture (no localStorage)
 * - Data fetched from server on demand
 * - State held in React only
 * - Active book ID tracked in React ref (not persisted locally)
 *
 * Previous: React Native pattern with AsyncStorage cache
 * Now: Pure server-sync with React state
 *
 * @since Entity Schema Refactoring:
 * - Section data is now managed by SectionContext (uses cnt_book_sections table)
 * - Entity data is now managed by WorldContext (uses cnt_entities table)
 * - book.sections and book.finalizedSections are deprecated in types
 * - book.worldId references the book's world in cnt_worlds table
 */

import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useCallback,
  useMemo,
  ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { logger } from '@/lib/logging';
import { upsertReadManifestIfChanged } from '@/lib/storage/offlineReadManifest.service';
import { emitReadStatusChanged } from '@/lib/hooks/pwa/useOfflineReadStatus';
import {
  ScribomateBookData,
  getEmptyScribomateBookData,
  migrateToV3,
} from '@/types/ScribomateBookData';

// Re-export types for convenience
export type { ScribomateBookData } from '@/types/ScribomateBookData';
export { getEmptyScribomateBookData } from '@/types/ScribomateBookData';

// Context type
type ScribomateBookStorageType = {
  data: ScribomateBookData;
  /** Book title from database (cnt_books.title), not from book_data */
  bookTitle: string | null;
  isLoading: boolean;
  error: string | null;
  isSyncing: boolean;
  lastSyncTime: string | null;
  /**
   * The book ID that has been successfully synced from server.
   * This is a React state (not ref) so it triggers re-renders when changed.
   * Use this as a dependency in useEffect to react to sync completion.
   */
  syncedBookId: string | null;
  updateData: (updater: (prev: ScribomateBookData) => ScribomateBookData) => Promise<void>;
  resetData: () => Promise<void>;
  syncFromServer: (bookId: string) => Promise<ScribomateBookData | null>;
  setActiveBook: (bookId: string) => Promise<void>;
  getActiveBookId: () => string | null;
  creationMode: 'whiteboard' | 'book-creator' | 'mira' | null;
  /** Top-level cnt_books column. Null until syncFromServer completes or if book has no series. */
  seriesId: string | null;
  /** Top-level cnt_books column. Null until syncFromServer completes or if book has no world. */
  worldId: string | null;
};

const ScribomateBookStorageContext = createContext<ScribomateBookStorageType | undefined>(
  undefined
);

export const ScribomateBookStorageProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { isAuthenticated } = useAuth();
  const [data, setData] = useState<ScribomateBookData>(getEmptyScribomateBookData());
  const [bookTitle, setBookTitle] = useState<string | null>(null);
  const [creationMode, setCreationMode] = useState<'whiteboard' | 'book-creator' | 'mira' | null>(null);
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [worldId, setWorldId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);
  const [syncedBookId, setSyncedBookId] = useState<string | null>(null);

  // Track data for change detection (in memory only)
  const lastSavedDataRef = useRef<string>('');
  const dataRef = useRef<ScribomateBookData>(data);
  const activeBookIdRef = useRef<string | null>(null);

  // Keep dataRef in sync
  React.useEffect(() => {
    dataRef.current = data;
  }, [data]);

  /**
   * Check if data has changed since last save
   */
  const hasDataChanged = useCallback((currentData: ScribomateBookData): boolean => {
    try {
      if (!lastSavedDataRef.current) return true;
      const currentDataStr = JSON.stringify(currentData);
      return currentDataStr !== lastSavedDataRef.current;
    } catch {
      return true;
    }
  }, []);

  /**
   * Sync data to server (no local storage)
   */
  const _syncToServer = useCallback(
    async (dataToSync?: ScribomateBookData): Promise<void> => {
      if (!isAuthenticated || !activeBookIdRef.current) {
        return;
      }

      const dataToUse = dataToSync || dataRef.current;

      // Skip if no changes
      if (!hasDataChanged(dataToUse)) {
        return;
      }

      setIsSyncing(true);
      try {
        await apiClient.put(API_ENDPOINTS.BOOK_BY_ID(activeBookIdRef.current), {
          bookData: dataToUse,
        });

        // Update tracking
        lastSavedDataRef.current = JSON.stringify(dataToUse);
        const now = new Date().toISOString();
        setLastSyncTime(now);
      } catch (e) {
        logger.error('Sync failed', { context: 'ScribomateStorage', error: e instanceof Error ? e.message : 'Unknown error' });
        setError(`Sync failed: ${e instanceof Error ? e.message : 'Unknown error'}`);
      } finally {
        setIsSyncing(false);
      }
    },
    [isAuthenticated, hasDataChanged]
  );

  /**
   * Update data and sync to server
   * Note: We use dataRef.current instead of relying on setData callback
   * because React 18's automatic batching makes setData callbacks asynchronous
   */
  const updateData = useCallback(
    async (updater: (prev: ScribomateBookData) => ScribomateBookData): Promise<void> => {
      // Calculate new data synchronously using the ref (always up-to-date)
      const newData = updater(dataRef.current);

      // Update state (will batch/defer the actual render)
      setData(newData);

      // Update ref immediately so subsequent calls see the new data
      dataRef.current = newData;

      // Sync to server with the new data
      await _syncToServer(newData);
    },
    [_syncToServer]
  );

  /**
   * Set active book (in-memory only, no localStorage)
   */
  const setActiveBook = useCallback(async (bookId: string): Promise<void> => {
    activeBookIdRef.current = bookId;
    logger.debug('Active book set', { context: 'ScribomateStorage', metadata: { bookId } });
  }, []);

  /**
   * Get active book ID
   */
  const getActiveBookId = useCallback((): string | null => {
    return activeBookIdRef.current;
  }, []);

  /**
   * Sync data from server (replaces localStorage load)
   */
  const syncFromServer = useCallback(
    async (bookId: string): Promise<ScribomateBookData | null> => {
      if (!isAuthenticated) {
        logger.debug('Skipping sync - not authenticated', { context: 'ScribomateStorage' });
        return null;
      }

      setIsLoading(true);
      setIsSyncing(true);
      setError(null);

      try {
        // API returns { success: true, data: { book: {...} } }
        const response = await apiClient.get<{ success: boolean, data: { book: { title?: string, book_data: unknown, creation_mode?: string, entry_strategy?: string, series_id?: string | null, world_id?: string | null, version?: number, last_modified_at?: string } } }>(
          API_ENDPOINTS.BOOK_BY_ID(bookId)
        );
        const book = response.data?.book;
        const serverData = (book?.book_data as Record<string, unknown>) || {};

        // Extract book title from database (separate from book_data)
        const title = book?.title || null;

        // Determine creation mode
        // 1. Explicit creation_mode from API (top-level)
        // 2. entry_strategy present means whiteboard
        // 3. Fallback to null
        let mode = (book?.creation_mode as 'whiteboard' | 'book-creator' | 'mira') || null;
        if (!mode && book?.entry_strategy) {
          mode = 'whiteboard';
        }

        // Migrate data to v3.0 if needed
        const migratedData = migrateToV3(serverData);

        // Update state AND ref immediately (ref is used by updateData)
        setData(migratedData);
        setBookTitle(title);
        setCreationMode(mode);
        setSeriesId((book?.series_id as string | null) ?? null);
        setWorldId((book?.world_id as string | null) ?? null);
        dataRef.current = migratedData; // Critical: update ref immediately so updateData sees the latest data
        lastSavedDataRef.current = JSON.stringify(migratedData);
        activeBookIdRef.current = bookId;
        setSyncedBookId(bookId); // Trigger re-renders for consumers waiting on sync completion

        const now = new Date().toISOString();
        setLastSyncTime(now);

        // Auto-write the offline-read-manifest. The user just successfully
        // loaded book data online, which means /api/books/[id] (+ /sections
        // via SW NetworkFirst) is now in the SW cache and the book is
        // readable offline. We track that in IndexedDB so the UI can signal
        // "offline lesbar" without depending on Cache-API introspection.
        // Idempotent — only re-writes when the server version actually
        // advanced. AWAITED to eliminate the close-tab-before-write race
        // that left books showing as "not offline available" right after
        // a successful online open.
        if (typeof window !== 'undefined' && title?.trim()) {
          try {
            const didWrite = await upsertReadManifestIfChanged({
              bookId,
              title,
              lastKnownVersion: book?.version ?? 0,
              lastKnownModifiedAt: book?.last_modified_at ?? now,
              sectionCount: 0,
              totalBytes: 0,
            });
            if (didWrite) emitReadStatusChanged(bookId);
          } catch (err) {
            logger.warn('Read-manifest auto-write failed', {
              context: 'ScribomateStorage',
              error: String(err),
              metadata: { bookId },
            });
          }
        }

        logger.info('Loaded from server', { context: 'ScribomateStorage', metadata: { version: migratedData._meta.version, worldId: migratedData.book?.worldId } });
        return migratedData;
      } catch (e) {
        logger.error('Load from server failed', { context: 'ScribomateStorage', error: e instanceof Error ? e.message : 'Unknown error' });
        setError(`Load failed: ${e instanceof Error ? e.message : 'Unknown error'}`);
        return null;
      } finally {
        setIsLoading(false);
        setIsSyncing(false);
      }
    },
    [isAuthenticated]
  );

  /**
   * Reset data to empty state
   */
  const resetData = useCallback(async () => {
    const emptyData = getEmptyScribomateBookData();
    setData(emptyData);
    setCreationMode(null);
    setSeriesId(null);
    setWorldId(null);
    lastSavedDataRef.current = '';
    activeBookIdRef.current = null;
    setSyncedBookId(null);
    setLastSyncTime(null);
    setError(null);
  }, []);

  // Memoized context value to prevent unnecessary re-renders
  const contextValue = useMemo<ScribomateBookStorageType>(() => ({
    data,
    bookTitle,
    isLoading,
    error,
    isSyncing,
    lastSyncTime,
    syncedBookId,
    updateData,
    resetData,
    syncFromServer,
    setActiveBook,
    getActiveBookId,
    creationMode,
    seriesId,
    worldId,
  }), [
    data,
    bookTitle,
    isLoading,
    error,
    isSyncing,
    lastSyncTime,
    syncedBookId,
    updateData,
    resetData,
    syncFromServer,
    setActiveBook,
    getActiveBookId,
    creationMode,
    seriesId,
    worldId,
  ]);

  return (
    <ScribomateBookStorageContext.Provider value={contextValue}>
      {children}
    </ScribomateBookStorageContext.Provider>
  );
};

export const useScribomateBookStorage = (): ScribomateBookStorageType => {
  const context = useContext(ScribomateBookStorageContext);
  if (context === undefined) {
    throw new Error(
      'useScribomateBookStorage must be used within a ScribomateBookStorageProvider'
    );
  }
  return context;
};
