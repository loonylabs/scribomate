/**
 * useWhiteboardStoryFlow Hook
 *
 * Derives the whiteboard story state from the canonical sources:
 * - `cnt_books.book_data.book.whiteboardStoryConfig` (via ScribomateBookStorageContext)
 * - `cnt_book_sections` (fetched per generatedAt via `loadWhiteboardStoryBook`)
 *
 * The story state is **not** persisted to sess_whiteboard anymore — it is derived
 * from the book data and its sections. The hook watches `whiteboardStoryConfig.generatedAt`
 * as the cache key: whenever bookData changes with a new timestamp, it re-fetches.
 *
 * `reloadFromBook()` is exposed for the narrow case where the agent pipeline writes
 * `whiteboardStoryConfig` (story phase) before sections land in `cnt_book_sections`
 * (section-writing phase). A poll during that window would leave state at idle with
 * an unchanged generatedAt, so the caller must force a reload after completion.
 *
 * `updateLocalSection()` performs optimistic updates for inline section edits.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { loadWhiteboardStoryBook } from '@/lib/services/whiteboardStory.service';
import type { WhiteboardStoryState } from '@/shared/types/whiteboard.types';
import type { ScribomateBookData } from '@/types/ScribomateBookData';
import { logger } from '@/lib/logging';

export interface UseWhiteboardStoryFlowReturn {
  whiteboardStory: WhiteboardStoryState;
  isLoadingFromBook: boolean;
  /** Optimistic local update for inline section edits. Caller is responsible for DB persistence. */
  updateLocalSection: (sectionIndex: number, newContent: string) => void;
  /** Reset to idle — used to clear the UI before re-running the pipeline. */
  resetStory: () => void;
  /** Force re-fetch from book_data + cnt_book_sections, bypassing the generatedAt dep check. */
  reloadFromBook: (freshBookData?: ScribomateBookData | null) => Promise<void>;
}

const IDLE_STATE: WhiteboardStoryState = { status: 'idle' };

function countWords(text: string): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function useWhiteboardStoryFlow(): UseWhiteboardStoryFlowReturn {
  const { session } = useWhiteboardSession();
  const { data: bookData } = useScribomateBookStorage();
  const [storyState, setStoryState] = useState<WhiteboardStoryState>(IDLE_STATE);
  const [isLoadingFromBook, setIsLoadingFromBook] = useState(false);

  const bookId = session?.linkedBookId ?? null;
  const generatedAt = (bookData?.book as { whiteboardStoryConfig?: { generatedAt?: string } } | undefined)
    ?.whiteboardStoryConfig?.generatedAt;

  // Keep latest bookData in a ref so doLoad has stable identity (avoids re-firing
  // the load effect on every bookData mutation). The effect itself watches
  // generatedAt as the cache key.
  const bookDataRef = useRef(bookData);
  bookDataRef.current = bookData;

  const doLoad = useCallback(async (bookIdToLoad: string, overrideBookData?: ScribomateBookData | null) => {
    setIsLoadingFromBook(true);
    try {
      const result = await loadWhiteboardStoryBook(bookIdToLoad, overrideBookData ?? bookDataRef.current);
      if (result.type === 'completed') {
        setStoryState({
          status: 'complete',
          sectionCount: result.config.sectionCount,
          sectionDensity: result.config.sectionDensity,
          concept: result.config.concept,
          generatedSections: result.sections,
          generatedAt: result.config.generatedAt,
          bookId: bookIdToLoad,
        });
      } else {
        setStoryState(IDLE_STATE);
      }
    } catch (error) {
      logger.error('Failed to load whiteboard story from book', {
        context: 'WhiteboardStoryFlow',
        error: String(error),
      });
    } finally {
      setIsLoadingFromBook(false);
    }
  }, []);

  useEffect(() => {
    if (!bookId || !generatedAt) {
      setStoryState(IDLE_STATE);
      return;
    }
    doLoad(bookId).catch(() => {
      // error already logged inside doLoad
    });
  }, [bookId, generatedAt, doLoad]);

  // React to section title renames that happen in other views (e.g. ExportStudio
  // ChapterDetail). generatedAt is unchanged on a plain rename, so the effect
  // above won't fire — this listener forces a fresh load instead.
  useEffect(() => {
    if (!bookId) return;
    const handleRename = (e: Event) => {
      const { bookId: renamedBookId } = (e as CustomEvent<{ bookId: string }>).detail;
      if (renamedBookId !== bookId) return;
      doLoad(bookId).catch(() => {});
    };
    window.addEventListener('section-title-renamed', handleRename);
    return () => window.removeEventListener('section-title-renamed', handleRename);
  }, [bookId, doLoad]);

  const reloadFromBook = useCallback(async (freshBookData?: ScribomateBookData | null) => {
    if (!bookId) return;
    await doLoad(bookId, freshBookData);
  }, [bookId, doLoad]);

  const updateLocalSection = useCallback((sectionIndex: number, newContent: string) => {
    setStoryState((prev) => {
      if (!prev.generatedSections) return prev;
      return {
        ...prev,
        generatedSections: prev.generatedSections.map((s, idx) =>
          idx === sectionIndex
            ? { ...s, content: newContent, wordCount: countWords(newContent) }
            : s
        ),
      };
    });
  }, []);

  const resetStory = useCallback(() => {
    setStoryState(IDLE_STATE);
  }, []);

  return {
    whiteboardStory: storyState,
    isLoadingFromBook,
    updateLocalSection,
    resetStory,
    reloadFromBook,
  };
}
