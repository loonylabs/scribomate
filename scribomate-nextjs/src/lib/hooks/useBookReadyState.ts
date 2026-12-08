/**
 * useBookReadyState
 *
 * Surface-agnostic SSOT for "Story has been generated and is ready to export".
 * Trigger source: `book_data.book.whiteboardStoryConfig.generatedAt`. Mira Cards
 * runs through the same pipeline as the Whiteboard flow and writes the same
 * config marker, so a single check covers both creation modes.
 *
 * Section presence is intentionally NOT queried here — the config marker is
 * persisted before the section-writing loop completes, and that is the right
 * "ready to think about export" signal; cards/details inside the export sheet
 * handle empty-section loading states themselves.
 */

import { useMemo } from 'react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';

export interface BookReadyState {
  /** True when the book identified by `bookId` has a generated story. */
  isReady: boolean;
  /** True while the underlying book-storage context is fetching/syncing. */
  isLoading: boolean;
}

interface BookConfigShape {
  whiteboardStoryConfig?: { generatedAt?: string };
}

export function useBookReadyState(bookId: string | null): BookReadyState {
  const { data, syncedBookId, isLoading, isSyncing } = useScribomateBookStorage();

  const isReady = useMemo(() => {
    if (!bookId) return false;
    // Defense: only trust the loaded book_data when it belongs to the requested bookId.
    if (syncedBookId !== bookId) return false;

    const book = data?.book as BookConfigShape | undefined;
    return !!book?.whiteboardStoryConfig?.generatedAt;
  }, [bookId, syncedBookId, data]);

  return {
    isReady,
    isLoading: isLoading || isSyncing,
  };
}
