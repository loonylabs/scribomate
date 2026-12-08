'use client';

/**
 * WhiteboardSessionContext - Dedicated whiteboard session storage
 *
 * Uses the new sess_whiteboard table via /api/whiteboard/session endpoints.
 * Completely independent from book storage (ScribomateBookStorageContext).
 *
 * Features:
 * - Session lifecycle independent from books (book_id is optional)
 * - Conversation deletion
 * - Auto-save on state changes (debounced)
 * - Optimistic updates with server sync
 */

import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useCallback,
  useMemo,
  useEffect,
  ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { createClient } from '@/lib/supabase/client';
import { onPostgresChanges } from '@/lib/realtime/subscribeToTableUpdates';
import { logger } from '@/lib/logging';
import type { WhiteboardSessionState } from '@/shared/types/whiteboard.types';

// Re-export for convenience
export type { WhiteboardSessionState } from '@/shared/types/whiteboard.types';

// API response types
interface SessionResponse {
  success: boolean;
  session?: WhiteboardSessionState;
  created?: boolean;
  error?: string;
}

interface DeleteResponse {
  success: boolean;
  message?: string;
  deleted?: boolean;
  error?: string;
}

// Context type
interface WhiteboardSessionContextType {
  // Session state
  session: WhiteboardSessionState | null;
  sessionId: string | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;

  /**
   * True until the session has been loaded (or created) for the first time.
   * Combines `isLoading` (in-flight) with `session === null` (never loaded).
   * Consumers should gate interactive UI on this flag to avoid rendering
   * panels with half-initialised state during the initial bootstrap.
   */
  isBootstrapping: boolean;

  // Session lifecycle
  createSession: (bookId?: string, bookLanguage?: 'de' | 'en') => Promise<WhiteboardSessionState | null>;
  loadSession: (sessionId: string) => Promise<WhiteboardSessionState | null>;
  loadSessionByBookId: (bookId: string) => Promise<WhiteboardSessionState | null>;
  loadOrCreateSession: (bookId?: string, bookLanguage?: 'de' | 'en') => Promise<WhiteboardSessionState | null>;

  // Session updates
  updateSession: (updater: (prev: WhiteboardSessionState) => WhiteboardSessionState) => Promise<void>;
  saveSession: () => Promise<void>;

  // Deletion
  deleteConversation: () => Promise<boolean>;
  deleteSession: () => Promise<boolean>;

  // Utilities
  linkToBook: (bookId: string) => Promise<void>;
  resetSession: () => void;
  refreshSession: () => Promise<void>;
  hasSession: boolean;

  // Legacy methods (kept for compatibility)
  setPhase: (phase: string) => void;
  startSession: () => void;
  clearSession: () => void;
}

const WhiteboardSessionContext = createContext<WhiteboardSessionContextType | undefined>(
  undefined
);

// Generate unique session ID
const generateSessionId = (): string => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

// API endpoints
const API_BASE = '/api/whiteboard/session';

export const WhiteboardSessionProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { user, isAuthenticated } = useAuth();

  // State
  const [session, setSession] = useState<WhiteboardSessionState | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refs for tracking changes
  const sessionRef = useRef<WhiteboardSessionState | null>(null);
  const lastSavedRef = useRef<string>('');
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentBookIdRef = useRef<string | null>(null);
  // Track pending loadOrCreateSession requests to prevent duplicates (race condition fix)
  const pendingLoadOrCreateRef = useRef<Map<string, Promise<WhiteboardSessionState | null>>>(new Map());

  // Keep ref in sync
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  /**
   * Check if session has unsaved changes
   */
  const hasUnsavedChanges = useCallback((): boolean => {
    if (!session) return false;
    try {
      const currentStr = JSON.stringify(session);
      return currentStr !== lastSavedRef.current;
    } catch {
      return false;
    }
  }, [session]);

  /**
   * Sync session to server
   */
  const syncToServer = useCallback(async (sessionToSave: WhiteboardSessionState): Promise<void> => {
    if (!isAuthenticated || !sessionToSave.sessionId) return;

    setIsSaving(true);
    try {
      await apiClient.put(`${API_BASE}/${sessionToSave.sessionId}`, {
        session: sessionToSave,
        bookId: currentBookIdRef.current,
      });

      lastSavedRef.current = JSON.stringify(sessionToSave);
      logger.debug('Saved to server', { context: 'WhiteboardSession' });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      logger.error('Save failed', { context: 'WhiteboardSession', error: errorMessage });

      // Handle 404: Session was deleted from server (DB cleanup, manual deletion, etc.)
      // Reset local state so the next page navigation can create a fresh session
      if (errorMessage.includes('Session not found') || errorMessage.includes('404')) {
        logger.warn('Session not found on server, clearing local state', { context: 'WhiteboardSession' });
        setSession(null);
        lastSavedRef.current = '';
        currentBookIdRef.current = null;
        setError(null); // Don't show error - user can create new session via navigation
        return;
      }

      setError(`Save failed: ${errorMessage}`);
    } finally {
      setIsSaving(false);
    }
  }, [isAuthenticated]);

  /**
   * Debounced save (300ms delay)
   */
  const debouncedSave = useCallback((sessionToSave: WhiteboardSessionState) => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      syncToServer(sessionToSave);
    }, 300);
  }, [syncToServer]);

  /**
   * Create a new session
   * @param bookId - Optional book ID to link the session to
   * @param bookLanguage - Language for AI responses (de/en), matching Book Creator pattern
   */
  const createSession = useCallback(async (bookId?: string, bookLanguage?: 'de' | 'en'): Promise<WhiteboardSessionState | null> => {
    if (!isAuthenticated) {
      setError('Authentication required');
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      const newSessionId = generateSessionId();

      const response = await apiClient.post<SessionResponse>(API_BASE, {
        sessionId: newSessionId,
        bookId,
        bookLanguage, // Pass language to API for session initialization
      });

      if (response.success && response.session) {
        setSession(response.session);
        lastSavedRef.current = JSON.stringify(response.session);
        currentBookIdRef.current = bookId || null;
        logger.info('Session created', { context: 'WhiteboardSession', metadata: { sessionId: newSessionId, bookLanguage: response.session.bookLanguage } });
        return response.session;
      } else {
        throw new Error(response.error || 'Failed to create session');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create session';
      setError(message);
      logger.error('Create failed', { context: 'WhiteboardSession', error: message });
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  /**
   * Load session by ID
   */
  const loadSession = useCallback(async (sessionId: string): Promise<WhiteboardSessionState | null> => {
    if (!isAuthenticated) {
      setError('Authentication required');
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await apiClient.get<SessionResponse>(`${API_BASE}/${sessionId}`);

      if (response.success && response.session) {
        setSession(response.session);
        lastSavedRef.current = JSON.stringify(response.session);
        logger.debug('Session loaded', { context: 'WhiteboardSession', metadata: { sessionId } });
        return response.session;
      } else {
        // Session not found - return null without error
        return null;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load session';
      setError(message);
      logger.error('Load failed', { context: 'WhiteboardSession', error: message });
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  /**
   * Load session by book ID
   */
  const loadSessionByBookId = useCallback(async (bookId: string): Promise<WhiteboardSessionState | null> => {
    if (!isAuthenticated) {
      setError('Authentication required');
      return null;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await apiClient.get<SessionResponse & { bookId: string }>(
        `${API_BASE}?bookId=${encodeURIComponent(bookId)}`
      );

      if (response.success && response.session) {
        setSession(response.session);
        lastSavedRef.current = JSON.stringify(response.session);
        currentBookIdRef.current = bookId;
        logger.debug('Session loaded for book', { context: 'WhiteboardSession', metadata: { bookId } });
        return response.session;
      } else {
        // No session for this book - return null (not an error)
        return null;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load session';
      setError(message);
      logger.error('Load by bookId failed', { context: 'WhiteboardSession', error: message });
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  /**
   * Load existing session or create new one
   * @param bookId - Optional book ID to link the session to
   * @param bookLanguage - Language for AI responses (de/en), used when creating new session
   *
   * DEDUPLICATION: Uses pending request tracking to prevent race conditions.
   * If called multiple times for the same bookId before completion, returns the same promise.
   */
  const loadOrCreateSession = useCallback(async (bookId?: string, bookLanguage?: 'de' | 'en'): Promise<WhiteboardSessionState | null> => {
    const cacheKey = bookId || '__no_book__';

    // Check if there's already a pending request for this bookId
    const pendingRequest = pendingLoadOrCreateRef.current.get(cacheKey);
    if (pendingRequest) {
      logger.debug('Deduplicating loadOrCreateSession call', { context: 'WhiteboardSession', metadata: { cacheKey } });
      return pendingRequest;
    }

    // Create the actual request promise
    const requestPromise = (async () => {
      try {
        // Try to load existing session for this book
        if (bookId) {
          const existing = await loadSessionByBookId(bookId);
          if (existing) return existing;
        }

        // Create new session with language
        return createSession(bookId, bookLanguage);
      } finally {
        // Clean up pending request tracking
        pendingLoadOrCreateRef.current.delete(cacheKey);
      }
    })();

    // Store the pending request
    pendingLoadOrCreateRef.current.set(cacheKey, requestPromise);

    return requestPromise;
  }, [loadSessionByBookId, createSession]);

  /**
   * Update session with debounced save
   */
  const updateSession = useCallback(async (
    updater: (prev: WhiteboardSessionState) => WhiteboardSessionState
  ): Promise<void> => {
    setSession((prev) => {
      if (!prev) {
        logger.warn('Cannot update - no session', { context: 'WhiteboardSession' });
        return prev;
      }

      const updated = updater(prev);
      updated.lastSavedAt = new Date().toISOString();

      // Trigger debounced save
      debouncedSave(updated);

      return updated;
    });
  }, [debouncedSave]);

  /**
   * Immediate save (flush pending changes)
   */
  const saveSession = useCallback(async (): Promise<void> => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    if (sessionRef.current && hasUnsavedChanges()) {
      await syncToServer(sessionRef.current);
    }
  }, [hasUnsavedChanges, syncToServer]);

  /**
   * Delete conversation only
   */
  const deleteConversation = useCallback(async (): Promise<boolean> => {
    if (!session?.sessionId) {
      logger.warn('No session to delete conversation from', { context: 'WhiteboardSession' });
      return false;
    }

    try {
      const response = await apiClient.delete<DeleteResponse>(
        `${API_BASE}/${session.sessionId}/conversation`
      );

      if (response.success) {
        // Update local state
        setSession((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            currentPhase: 'phase0',
            conversationHistory: [],
            readinessScore: 0,
            smartOptions: [],
            messagesSinceTopicSwitch: 0,
            isComplete: false,
            lastSavedAt: new Date().toISOString(),
            // Preserved: extractedPrompts, entryStrategy, context
          };
        });
        logger.info('Conversation deleted', { context: 'WhiteboardSession' });
        return true;
      }

      return false;
    } catch (err) {
      logger.error('Delete conversation failed', { context: 'WhiteboardSession', error: err instanceof Error ? err.message : String(err) });
      return false;
    }
  }, [session?.sessionId]);

  /**
   * Delete entire session
   */
  const deleteSession = useCallback(async (): Promise<boolean> => {
    if (!session?.sessionId) {
      logger.warn('No session to delete', { context: 'WhiteboardSession' });
      return false;
    }

    try {
      const response = await apiClient.delete<DeleteResponse>(
        `${API_BASE}/${session.sessionId}`
      );

      if (response.success) {
        setSession(null);
        lastSavedRef.current = '';
        currentBookIdRef.current = null;
        logger.info('Session deleted', { context: 'WhiteboardSession' });
        return true;
      }

      return false;
    } catch (err) {
      logger.error('Delete session failed', { context: 'WhiteboardSession', error: err instanceof Error ? err.message : String(err) });
      return false;
    }
  }, [session?.sessionId]);

  /**
   * Link session to a book
   */
  const linkToBook = useCallback(async (bookId: string): Promise<void> => {
    if (!session?.sessionId) {
      logger.warn('No session to link', { context: 'WhiteboardSession' });
      return;
    }

    try {
      await apiClient.put(`${API_BASE}/${session.sessionId}`, {
        session: {},
        bookId,
      });
      currentBookIdRef.current = bookId;
      logger.info('Linked to book', { context: 'WhiteboardSession', metadata: { bookId } });
    } catch (err) {
      logger.error('Link to book failed', { context: 'WhiteboardSession', error: err instanceof Error ? err.message : String(err) });
    }
  }, [session?.sessionId]);

  /**
   * Silently re-fetch session from server and update local state.
   * Does NOT set isLoading — safe to call during polling without UI disruption.
   * Cancels any pending debounced save before overwriting with server state.
   */
  const refreshSession = useCallback(async (): Promise<void> => {
    if (!isAuthenticated) return;
    const currentSessionId = sessionRef.current?.sessionId;
    if (!currentSessionId) return;

    try {
      const response = await apiClient.get<SessionResponse>(`${API_BASE}/${currentSessionId}`);
      if (response.success && response.session) {
        if (saveTimeoutRef.current) {
          clearTimeout(saveTimeoutRef.current);
        }
        setSession(response.session);
        lastSavedRef.current = JSON.stringify(response.session);
      }
    } catch {
      // Silent failure — will be retried on next poll
    }
  }, [isAuthenticated]);

  // Realtime subscription on sess_whiteboard. Replaces the legacy 2s polling
  // loop that lived in whiteboard/conversation/page.tsx during pipeline runs.
  // RLS (`user_id = auth.uid()`) is enforced by Supabase Realtime via the
  // authenticated JWT, so the client-side `session_id` filter is just for
  // performance, not for security. Self-echoes (1 GET per own PUT) are
  // accepted as the simplification cost — still ~10x cheaper than polling.
  useEffect(() => {
    const sid = session?.sessionId;
    if (!isAuthenticated || !sid) return;

    const supabase = createClient();
    const channel = onPostgresChanges(
      supabase.channel(`sess_whiteboard_${sid}`),
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'sess_whiteboard',
        filter: `session_id=eq.${sid}`,
      },
      () => {
        void refreshSession();
      },
    ).subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, [session?.sessionId, isAuthenticated, refreshSession]);

  /**
   * Reset session (local only)
   */
  const resetSession = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    setSession(null);
    lastSavedRef.current = '';
    currentBookIdRef.current = null;
    setError(null);
  }, []);

  // ========== Legacy Methods (kept for compatibility) ==========

  const startSession = useCallback(() => {
    createSession();
  }, [createSession]);

  const clearSession = useCallback(() => {
    resetSession();
  }, [resetSession]);

  const setPhase = useCallback((phase: string) => {
    updateSession((prev) => ({
      ...prev,
      currentPhase: phase as WhiteboardSessionState['currentPhase'],
    }));
  }, [updateSession]);

  // Memoized context value to prevent unnecessary re-renders
  const contextValue = useMemo<WhiteboardSessionContextType>(() => ({
    // State
    session,
    sessionId: session?.sessionId || null,
    isLoading,
    isSaving,
    error,
    isBootstrapping: isLoading || session === null,

    // Lifecycle
    createSession,
    loadSession,
    loadSessionByBookId,
    loadOrCreateSession,

    // Updates
    updateSession,
    saveSession,

    // Deletion
    deleteConversation,
    deleteSession,

    // Utilities
    linkToBook,
    resetSession,
    refreshSession,
    hasSession: session !== null,

    // Legacy
    setPhase,
    startSession,
    clearSession,
  }), [
    session,
    isLoading,
    isSaving,
    error,
    createSession,
    loadSession,
    loadSessionByBookId,
    loadOrCreateSession,
    updateSession,
    saveSession,
    deleteConversation,
    deleteSession,
    linkToBook,
    resetSession,
    refreshSession,
    setPhase,
    startSession,
    clearSession,
  ]);

  return (
    <WhiteboardSessionContext.Provider value={contextValue}>
      {children}
    </WhiteboardSessionContext.Provider>
  );
};

export const useWhiteboardSession = (): WhiteboardSessionContextType => {
  const context = useContext(WhiteboardSessionContext);
  if (context === undefined) {
    throw new Error(
      'useWhiteboardSession must be used within a WhiteboardSessionProvider'
    );
  }
  return context;
};
