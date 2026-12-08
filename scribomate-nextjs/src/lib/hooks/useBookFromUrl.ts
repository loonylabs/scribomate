'use client';

/**
 * useBookFromUrl Hook
 *
 * Automatically loads a book from URL parameters and syncs it with the current storage context.
 * This is the single source of truth pattern for book context management.
 *
 * Features:
 * - Reads ?bookId from URL using useSearchParams
 * - Automatically syncs book from server when URL bookId differs from active bookId
 * - Prevents double-loading with deduplication logic
 * - Shows loading state while syncing
 * - Handles authentication check before loading
 * - Optional redirect if required but missing
 * - Integrates seamlessly with ScribomateBookStorageContext
 *
 * Usage:
 * ```typescript
 * const { bookId, isLoading, error, isReady } = useBookFromUrl({
 *   required: true,
 *   redirectTo: '/'
 * });
 *
 * if (!isReady) return <LoadingState />;
 * if (error) return <ErrorState message={error} />;
 * ```
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { logger } from '@/lib/logging';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useAuth } from '@/lib/contexts/AuthContext';

export interface UseBookFromUrlOptions {
  /**
   * If true, requires a bookId in URL and redirects if missing.
   * Default: false
   */
  required?: boolean;

  /**
   * Path to redirect to if bookId is required but missing.
   * Only used if required=true and no bookId in URL.
   * Default: '/' (landing page)
   */
  redirectTo?: string;

  /**
   * If true, skips the sync even if URL has bookId.
   * Useful for pages that handle their own loading.
   * Default: false
   */
  skipSync?: boolean;
}

export interface UseBookFromUrlResult {
  /**
   * The bookId from URL (or null if not found)
   */
  bookId: string | null;

  /**
   * True while syncing book data from server
   */
  isLoading: boolean;

  /**
   * Error message if sync or auth failed (null if no error)
   */
  error: string | null;

  /**
   * True when:
   * - BookId matches activeBookId in storage
   * - Data has been fully synced
   * - No errors occurred
   *
   * Use this to determine when to show content.
   */
  isReady: boolean;

  /**
   * Manually trigger a sync (useful for refresh scenarios)
   */
  refresh: () => Promise<void>;
}

export function useBookFromUrl(options?: UseBookFromUrlOptions): UseBookFromUrlResult {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const {
    getActiveBookId,
    syncFromServer,
    isLoading: isStorageLoading,
    // Note: We intentionally do NOT use isSyncing here.
    // isStorageLoading = true only during initial syncFromServer() (full page load)
    // isSyncing = true during background syncs (_syncToServer) after user interactions
    // Using isSyncing would cause full-screen loader on every selection/edit
    error: storageError,
  } = useScribomateBookStorage();

  // Extract options with defaults
  const { required = false, redirectTo = '/', skipSync = false } = options || {};

  // Local state
  const [error, setError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [hasSynced, setHasSynced] = useState(false);

  // Track which bookId we've already synced to prevent double-loading
  const lastSyncedBookIdRef = useRef<string | null>(null);
  const isMountedRef = useRef(false);
  const syncInProgressRef = useRef(false);

  // Get bookId from URL
  const urlBookId = searchParams.get('bookId');

  // Get active bookId from storage
  const activeBookId = getActiveBookId();

  // Determine if we need to sync
  const needsSync = useCallback((): boolean => {
    // Don't sync if explicitly skipped
    if (skipSync) return false;

    // Don't sync if not authenticated yet
    if (!isAuthenticated) return false;

    // Don't sync if no bookId in URL
    if (!urlBookId) return false;

    // Don't sync if already syncing
    if (syncInProgressRef.current) return false;

    // Don't sync if this hook instance already synced this book
    if (lastSyncedBookIdRef.current === urlBookId) return false;

    // Don't sync if context already holds this book — another mount (e.g. parent
    // layout, prior page in nav stack) loaded it. The fast-path in the effect
    // below marks this instance as synced without an HTTP fetch. Saves a
    // duplicate /api/books/[bookId] on hard-refresh of nested whiteboard pages,
    // where the layout's session-guard redirect dance remounts useBookFromUrl.
    if (urlBookId === activeBookId) return false;

    // URL book differs from active context — must sync
    return true;
  }, [skipSync, isAuthenticated, urlBookId, activeBookId]);

  // Sync function that can be called manually or automatically
  const performSync = useCallback(async (bookId: string) => {
    if (syncInProgressRef.current) {
      logger.debug('Sync already in progress, skipping', { context: 'useBookFromUrl' });
      return;
    }

    syncInProgressRef.current = true;
    setIsSyncing(true);
    setError(null);

    try {
      logger.debug('Syncing book', { context: 'useBookFromUrl', metadata: { bookId } });
      await syncFromServer(bookId);

      // Mark this bookId as synced
      lastSyncedBookIdRef.current = bookId;
      setHasSynced(true);
      logger.debug('Sync complete', { context: 'useBookFromUrl', metadata: { bookId } });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load book';
      logger.error('Sync failed', { context: 'useBookFromUrl', error: errorMessage });
      setError(errorMessage);
    } finally {
      syncInProgressRef.current = false;
      setIsSyncing(false);
    }
  }, [syncFromServer]);

  // Manual refresh function
  const refresh = useCallback(async () => {
    if (urlBookId) {
      // Reset sync state to force re-sync
      lastSyncedBookIdRef.current = null;
      setHasSynced(false);
      await performSync(urlBookId);
    }
  }, [urlBookId, performSync]);

  // Handle redirect if required but missing
  useEffect(() => {
    // Wait for auth to be determined
    if (isAuthLoading) return;

    // Only redirect after component has mounted to avoid SSR issues
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }

    if (required && !urlBookId && isAuthenticated) {
      logger.debug('Required bookId missing, redirecting', { context: 'useBookFromUrl', metadata: { redirectTo } });
      router.replace(redirectTo);
    }
  }, [required, urlBookId, isAuthenticated, isAuthLoading, redirectTo, router]);

  // Sync book data when URL bookId changes
  useEffect(() => {
    isMountedRef.current = true;

    // Wait for auth to be determined
    if (isAuthLoading) return;

    // Skip if sync not needed
    if (!needsSync()) {
      // If URL matches active and we have data, mark as synced
      if (urlBookId && urlBookId === activeBookId && !hasSynced) {
        logger.debug('Book already active, marking as synced', { context: 'useBookFromUrl' });
        lastSyncedBookIdRef.current = urlBookId;
        setHasSynced(true);
      }
      return;
    }

    if (!urlBookId) {
      return;
    }

    performSync(urlBookId);
  }, [urlBookId, activeBookId, isAuthLoading, needsSync, hasSynced, performSync]);

  // Propagate storage errors
  useEffect(() => {
    if (storageError && !error) {
      setError(storageError);
    }
  }, [storageError, error]);

  // Determine if ready
  // Ready means: we have a bookId, it matches active, sync is done, no errors
  // Note: We do NOT include isStorageSyncing here - that's for background syncs only
  const isReady =
    !isAuthLoading &&
    !isSyncing &&
    !isStorageLoading &&
    !error &&
    urlBookId !== null &&
    urlBookId === activeBookId &&
    hasSynced;

  // Combined loading state (for full-screen loader)
  // Note: isStorageSyncing is intentionally excluded - it triggers on every
  // user interaction (selection, edit, save) and would cause disruptive full-screen loading
  const isLoading = isAuthLoading || isSyncing || isStorageLoading;

  return {
    bookId: urlBookId,
    isLoading,
    error,
    isReady,
    refresh,
  };
}
