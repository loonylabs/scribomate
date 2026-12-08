'use client';

/**
 * useActivateAndNavigate Hook
 *
 * Centralizes the 4-step book activation sequence that was duplicated across
 * PlotManagementContent, WorkflowChoiceDialog, BookManagementDialog, RecentBooks, etc.
 *
 * The activation sequence: resetData → activateBook → syncFromServer → setActiveBook
 *
 * @since Plot Management Refactoring (Feb 2026)
 */

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { BookSyncService, type BookSummary } from '@/lib/services/bookSync.service';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { getBookNavigationPath } from '@/lib/utils/bookNavigation';
import { getOnlineStatusSync } from '@/lib/hooks/pwa/useOnlineStatus';
import { getManifest } from '@/lib/storage/offlineBookManifest.service';
import { getReadManifest } from '@/lib/storage/offlineReadManifest.service';
import {
  isFetchNetworkError,
  handleOfflineFetchError,
} from '@/lib/hooks/pwa/handleOfflineFetchError';
import { logger } from '@/lib/logging';

export function useActivateAndNavigate() {
  const router = useRouter();
  const { resetData, syncFromServer, setActiveBook } = useScribomateBookStorage();
  const [isActivating, setIsActivating] = useState(false);

  /**
   * Core activation sequence without navigation.
   * Use this when the caller handles navigation separately (e.g. window.location.href)
   * or when no navigation is needed (e.g. BookManagementDialog which uses onClose callback).
   *
   * Online path: reset → server-activate (sets is_active flag) → syncFromServer
   *   (pulls full book_data into context) → setActiveBook (local pointer).
   * Offline + (audio-downloaded OR read-cached) path: skip both server calls —
   *   the book has its data either in SW cache (/api/books/*, NetworkFirst)
   *   or in the audio-bundle. We just reset+set the active-book pointer so
   *   the Reader page knows which book to load from its own cached fetches.
   * Offline + neither cached: throw; caller has shown a tooltip already, but
   *   we defend in depth by surfacing OFFLINE_NOT_DOWNLOADED for the toast.
   */
  const activateBook = useCallback(async (bookId: string) => {
    // Live online state — the React hook value can be stale-true on Android
    // wifi-without-internet scenarios for several seconds after mount.
    // We re-read at call time to make sure the offline branch wins as soon
    // as noteFetchFailure has flipped the store.
    if (!getOnlineStatusSync()) {
      const [audioManifest, readManifest] = await Promise.all([
        getManifest(bookId),
        getReadManifest(bookId),
      ]);
      if (!audioManifest && !readManifest) {
        throw new Error('OFFLINE_NOT_DOWNLOADED');
      }
      await resetData();
      await setActiveBook(bookId);
      return;
    }
    await resetData();
    await BookSyncService.activateBook(bookId);
    await syncFromServer(bookId);
    await setActiveBook(bookId);
  }, [resetData, syncFromServer, setActiveBook]);

  /**
   * Activate book and navigate via router.push.
   *
   * Errors are caught + surfaced as toasts (previously silent — `Weiter`
   * clicks would do nothing visible when the server-activate failed).
   *
   * @param bookId - The book ID to activate
   * @param book - Optional BookSummary for auto-navigation via getBookNavigationPath
   * @param targetPath - Optional explicit path (e.g. '/whiteboard'). bookId is appended as query param.
   */
  const activateAndNavigate = useCallback(async (
    bookId: string,
    book?: BookSummary | null,
    targetPath?: string,
  ) => {
    setIsActivating(true);
    try {
      await activateBook(bookId);

      // Routing override: when the read-manifest exists and we're offline
      // (live check, not React closure), force the Reader route regardless
      // of what getBookNavigationPath would pick. Without this, classic
      // whiteboard books fall through to /whiteboard — which needs a live
      // API roundtrip and breaks offline. The Reader page works purely off
      // the SW cache.
      // Explicit targetPath always wins (caller knows best).
      let path: string;
      if (targetPath) {
        path = `${targetPath}${targetPath.includes('?') ? '&' : '?'}bookId=${bookId}`;
      } else if (!getOnlineStatusSync()) {
        const readManifest = await getReadManifest(bookId);
        if (readManifest) {
          path = `/books/${bookId}/read`;
        } else {
          path = getBookNavigationPath(book);
        }
      } else {
        path = getBookNavigationPath(book);
      }
      router.push(path);
    } catch (err) {
      if (err instanceof Error && err.message === 'OFFLINE_NOT_DOWNLOADED') {
        handleOfflineFetchError();
      } else if (isFetchNetworkError(err)) {
        handleOfflineFetchError();
      } else {
        logger.error('activateAndNavigate failed', {
          context: 'useActivateAndNavigate',
          error: String(err),
          metadata: { bookId },
        });
      }
    } finally {
      setIsActivating(false);
    }
  }, [activateBook, router]);

  return { activateBook, activateAndNavigate, isActivating };
}
