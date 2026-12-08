/**
 * WhiteboardSessionRepository for Next.js
 *
 * Handles persistence of whiteboard sessions in the dedicated sess_whiteboard table.
 * After column consolidation (Variante C), the table has 10 columns:
 * id, user_id, book_id, session_id, current_phase, is_complete,
 * session_data (JSONB), generated_content (JSONB), created_at, updated_at
 *
 * Features:
 * - Independent lifecycle from books (book_id is optional)
 * - Conversation deletion (preserves extracted_prompts)
 * - Consolidated session state in session_data JSONB column
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json, Database } from '@/lib/supabase/database.types';
import type {
  WhiteboardSessionState,
  WhiteboardContext,
  ConversationMessage,
  ExtractedPromptsPartial,
  SessionData,
} from '@/shared/types/whiteboard.types';

/**
 * Database row type for sess_whiteboard table (post-consolidation)
 */
interface WhiteboardSessionRow {
  id: string;
  user_id: string;
  book_id: string | null;
  session_id: string;
  current_phase: string;
  is_complete: boolean;
  session_data: Json;
  generated_content: Json | null;
  created_at: string;
  updated_at: string;
}

/**
 * Maps database row to WhiteboardSessionState
 */
function mapRowToState(row: WhiteboardSessionRow): WhiteboardSessionState {
  const sd = (row.session_data || {}) as unknown as Partial<SessionData>;

  return {
    dbId: row.id,
    sessionId: row.session_id,
    // Derive linkedBookId from the DB column (source of truth). Previously this was only
    // enriched by some caller routes (POST, GET?bookId=...) but not by the single-session
    // GET /:sessionId route that refreshSession() hits — causing the client's linkedBookId
    // to be wiped on every refresh. That broke `useWhiteboardStoryFlow` which keys on it.
    linkedBookId: row.book_id ?? undefined,
    context: (sd.context || {}) as WhiteboardContext,
    entryStrategy: sd.entryStrategy as WhiteboardSessionState['entryStrategy'],
    decompositionTags: sd.decompositionTags || [],
    conversationHistory: (sd.conversationHistory || []) as ConversationMessage[],
    smartOptions: sd.smartOptions || [],
    // Note: bookLanguage is NOT stored in sess_whiteboard - it comes from the linked book
    messagesSinceTopicSwitch: sd.messagesSinceTopicSwitch ?? 0,
    readinessScore: sd.readinessScore ?? undefined,
    extractedPrompts: (sd.extractedPrompts ?? undefined) as ExtractedPromptsPartial | undefined,
    currentPhase: row.current_phase as WhiteboardSessionState['currentPhase'],
    startedAt: row.created_at,       // created_at → startedAt (backwards compat)
    lastSavedAt: row.updated_at,     // updated_at → lastSavedAt (backwards compat)
    isComplete: row.is_complete,
    lastNavigatedTo: sd.lastNavigatedTo ?? undefined,
    navigatedAt: sd.navigatedAt ?? undefined,
    // whiteboardStory is derived from book_data.book.whiteboardStoryConfig + cnt_book_sections —
    // it is no longer persisted to sess_whiteboard.
    storyIntelligence: sd.storyIntelligence ?? undefined,
  };
}

/**
 * Maps WhiteboardSessionState to database insert/update object
 */
function mapStateToRow(
  state: WhiteboardSessionState,
  userId: string,
  bookId?: string
): Record<string, unknown> {
  const sessionData: SessionData = {
    entryStrategy: state.entryStrategy || undefined,
    conversationHistory: (state.conversationHistory || []) as ConversationMessage[],
    readinessScore: state.readinessScore ?? 0,
    smartOptions: state.smartOptions || [],
    extractedPrompts: (state.extractedPrompts ?? null) as ExtractedPromptsPartial | null,
    context: (state.context || {}) as WhiteboardContext,
    decompositionTags: state.decompositionTags || [],
    messagesSinceTopicSwitch: state.messagesSinceTopicSwitch ?? 0,
    navigatedAt: state.navigatedAt || undefined,
    lastNavigatedTo: state.lastNavigatedTo || undefined,
    // whiteboardStory is derived state (see R26) — intentionally not persisted.
    ...(state.storyIntelligence !== undefined && { storyIntelligence: state.storyIntelligence }),
  };

  return {
    user_id: userId,
    book_id: bookId || null,
    session_id: state.sessionId,
    current_phase: state.currentPhase || 'phase0',
    is_complete: state.isComplete,
    session_data: sessionData as unknown as Json,
    // generated_content NOT included (managed by separate code path)
    // created_at / updated_at managed by DB defaults + trigger
  };
}

export class WhiteboardSessionRepository {
  constructor(private readonly client?: RepositoryClient) {}

  // All columns for full session loads
  private static readonly SESSION_COLUMNS = `
    id, user_id, book_id, session_id, current_phase, is_complete,
    session_data, generated_content, created_at, updated_at
  `;

  // Metadata-only columns for existence checks and list views
  private static readonly SESSION_METADATA_COLUMNS = `
    id, user_id, book_id, session_id, current_phase, is_complete,
    session_data, created_at, updated_at
  `;

  /**
   * Load whiteboard session by session ID
   */
  async loadBySessionId(
    sessionId: string,
    userId: string
  ): Promise<WhiteboardSessionState | undefined> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Loading whiteboard session by sessionId', {
        context: 'WhiteboardSessionRepository.loadBySessionId',
        metadata: { sessionId, userId }
      });

      const { data, error } = await supabase
        .from('sess_whiteboard')
        .select(WhiteboardSessionRepository.SESSION_COLUMNS)
        .eq('session_id', sessionId)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          // No rows returned
          return undefined;
        }
        throw error;
      }

      if (!data) return undefined;

      return mapRowToState(data as unknown as WhiteboardSessionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load whiteboard session by sessionId', {
        context: 'WhiteboardSessionRepository.loadBySessionId',
        metadata: { sessionId, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load whiteboard session by book ID (for backward compatibility)
   * Returns the most recent session for the book
   */
  async loadByBookId(
    bookId: string,
    userId: string
  ): Promise<WhiteboardSessionState | undefined> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Loading whiteboard session by bookId', {
        context: 'WhiteboardSessionRepository.loadByBookId',
        metadata: { bookId, userId }
      });

      const { data, error } = await supabase
        .from('sess_whiteboard')
        .select(WhiteboardSessionRepository.SESSION_COLUMNS)
        .eq('book_id', bookId)
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return undefined;
        }
        throw error;
      }

      if (!data) return undefined;

      return mapRowToState(data as unknown as WhiteboardSessionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load whiteboard session by bookId', {
        context: 'WhiteboardSessionRepository.loadByBookId',
        metadata: { bookId, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all whiteboard sessions for a user
   */
  async loadAllByUserId(userId: string): Promise<WhiteboardSessionState[]> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('sess_whiteboard')
        .select(WhiteboardSessionRepository.SESSION_COLUMNS)
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((row: unknown) => mapRowToState(row as WhiteboardSessionRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load all whiteboard sessions', {
        context: 'WhiteboardSessionRepository.loadAllByUserId',
        metadata: { userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Save/update whiteboard session (upsert by user_id + session_id)
   * Includes retry logic for transient conflicts (e.g., concurrent saves)
   */
  async saveSession(
    state: WhiteboardSessionState,
    userId: string,
    bookId?: string,
    retryCount = 0
  ): Promise<string | undefined> {
    const MAX_RETRIES = 2;
    const supabase = await resolveClient(this.client);

    try {
      const rowData = mapStateToRow(state, userId, bookId);

      logger.debug('Saving whiteboard session', {
        context: 'WhiteboardSessionRepository.saveSession',
        metadata: { sessionId: state.sessionId, userId, bookId, retryCount }
      });

      type SessWhiteboardInsert = Database['public']['Tables']['sess_whiteboard']['Insert'];
      const { data, error } = await supabase
        .from('sess_whiteboard')
        .upsert(rowData as SessWhiteboardInsert, {
          onConflict: 'user_id,session_id'
        })
        .select('id')
        .single();

      if (error) throw error;

      logger.info('Whiteboard session saved', {
        context: 'WhiteboardSessionRepository.saveSession',
        metadata: {
          sessionId: state.sessionId,
          currentPhase: state.currentPhase,
          messageCount: state.conversationHistory?.length || 0
        }
      });

      return data?.id;
    } catch (error) {
      // Extract error message from various error formats (Supabase, PostgrestError, Error)
      const errorMessage = (() => {
        if (error && typeof error === 'object') {
          // PostgrestError from Supabase has message, code, details
          if ('message' in error) return (error as { message: string }).message;
          if ('error' in error) return String((error as { error: unknown }).error);
        }
        if (error instanceof Error) return error.message;
        return 'Unknown error';
      })();

      const errorCode = (error as { code?: string })?.code;

      logger.error('Failed to save whiteboard session', {
        context: 'WhiteboardSessionRepository.saveSession',
        metadata: {
          sessionId: state.sessionId,
          userId,
          error: errorMessage,
          errorCode,
          errorDetails: (error as { details?: string })?.details,
          retryCount,
        }
      });

      // Retry on transient errors (conflict, serialization failure, deadlock)
      const isRetryable = retryCount < MAX_RETRIES && (
        errorCode === '40001' || // serialization_failure
        errorCode === '40P01' || // deadlock_detected
        errorCode === '23505' || // unique_violation (concurrent insert)
        errorMessage.includes('conflict') ||
        errorMessage.includes('concurrent')
      );

      if (isRetryable) {
        logger.info('Retrying save after transient error', {
          context: 'WhiteboardSessionRepository.saveSession',
          metadata: { sessionId: state.sessionId, retryCount: retryCount + 1 }
        });
        // Small delay before retry
        await new Promise(resolve => setTimeout(resolve, 100 * (retryCount + 1)));
        return this.saveSession(state, userId, bookId, retryCount + 1);
      }

      throw new Error(errorMessage);
    }
  }

  /**
   * Initialize a new whiteboard session
   */
  async initializeSession(
    sessionId: string,
    userId: string,
    bookId?: string
  ): Promise<WhiteboardSessionState> {
    const now = new Date().toISOString();
    const newSession: WhiteboardSessionState = {
      sessionId,
      context: {},
      conversationHistory: [],
      currentPhase: 'phase0',
      startedAt: now,
      lastSavedAt: now,
      isComplete: false
    };

    await this.saveSession(newSession, userId, bookId);
    return newSession;
  }

  /**
   * Delete conversation history only
   * Preserves: extractedPrompts, entryStrategy, context, decompositionTags, navigatedAt, lastNavigatedTo
   * Clears: conversationHistory, readinessScore, smartOptions, messagesSinceTopicSwitch
   * Also clears: generated_content (separate column) and resets current_phase + is_complete
   */
  async deleteConversation(
    sessionId: string,
    userId: string
  ): Promise<{ success: boolean; message: string }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting conversation from whiteboard session', {
        context: 'WhiteboardSessionRepository.deleteConversation',
        metadata: { sessionId, userId }
      });

      // Load current session to preserve extracted data
      const current = await this.loadBySessionId(sessionId, userId);

      if (!current) {
        return { success: true, message: 'No session to delete' };
      }

      // Build session_data with cleared conversation but preserved derived data
      const preservedSessionData: SessionData = {
        entryStrategy: current.entryStrategy || undefined,
        conversationHistory: [],
        readinessScore: 0,
        smartOptions: [],
        extractedPrompts: (current.extractedPrompts ?? null) as ExtractedPromptsPartial | null,
        context: (current.context || {}) as WhiteboardContext,
        decompositionTags: current.decompositionTags || [],
        messagesSinceTopicSwitch: 0,
        navigatedAt: current.navigatedAt || undefined,
        lastNavigatedTo: current.lastNavigatedTo || undefined,
      };

      const { error } = await supabase
        .from('sess_whiteboard')
        .update({
          current_phase: 'phase0',
          is_complete: false,
          session_data: preservedSessionData as unknown as Json,
          generated_content: null,
        })
        .eq('session_id', sessionId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('Conversation deleted from whiteboard session', {
        context: 'WhiteboardSessionRepository.deleteConversation',
        metadata: {
          sessionId,
          userId,
          preservedPrompts: !!current.extractedPrompts
        }
      });

      return { success: true, message: 'Conversation deleted' };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete conversation', {
        context: 'WhiteboardSessionRepository.deleteConversation',
        metadata: { sessionId, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete entire session (for account deletion or explicit user request)
   */
  async deleteSession(
    sessionId: string,
    userId: string
  ): Promise<{ success: boolean; deleted: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting whiteboard session', {
        context: 'WhiteboardSessionRepository.deleteSession',
        metadata: { sessionId, userId }
      });

      const { error, count } = await supabase
        .from('sess_whiteboard')
        .delete({ count: 'exact' })
        .eq('session_id', sessionId)
        .eq('user_id', userId);

      if (error) throw error;

      const deleted = (count || 0) > 0;

      logger.info('Whiteboard session deleted', {
        context: 'WhiteboardSessionRepository.deleteSession',
        metadata: { sessionId, userId, deleted }
      });

      return { success: true, deleted };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete whiteboard session', {
        context: 'WhiteboardSessionRepository.deleteSession',
        metadata: { sessionId, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete all whiteboard sessions for a user (for account deletion)
   */
  async deleteAllByUserId(userId: string): Promise<{ success: boolean; count: number }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting all whiteboard sessions for user', {
        context: 'WhiteboardSessionRepository.deleteAllByUserId',
        metadata: { userId }
      });

      const { error, count } = await supabase
        .from('sess_whiteboard')
        .delete({ count: 'exact' })
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('All whiteboard sessions deleted for user', {
        context: 'WhiteboardSessionRepository.deleteAllByUserId',
        metadata: { userId, count }
      });

      return { success: true, count: count || 0 };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete all whiteboard sessions', {
        context: 'WhiteboardSessionRepository.deleteAllByUserId',
        metadata: { userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete all whiteboard sessions linked to a specific book
   * Used for cascade delete when a book is deleted
   */
  async deleteByBookId(
    bookId: string,
    userId: string
  ): Promise<{ success: boolean; count: number }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting whiteboard sessions for book', {
        context: 'WhiteboardSessionRepository.deleteByBookId',
        metadata: { bookId, userId }
      });

      const { error, count } = await supabase
        .from('sess_whiteboard')
        .delete()
        .eq('book_id', bookId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('Whiteboard sessions deleted for book', {
        context: 'WhiteboardSessionRepository.deleteByBookId',
        metadata: { bookId, userId, count }
      });

      return { success: true, count: count || 0 };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete whiteboard sessions for book', {
        context: 'WhiteboardSessionRepository.deleteByBookId',
        metadata: { bookId, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Link a whiteboard session to a book
   */
  async linkToBook(
    sessionId: string,
    userId: string,
    bookId: string
  ): Promise<void> {
    const supabase = await resolveClient(this.client);

    try {
      const { error } = await supabase
        .from('sess_whiteboard')
        .update({
          book_id: bookId,
          updated_at: new Date().toISOString()
        })
        .eq('session_id', sessionId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('Whiteboard session linked to book', {
        context: 'WhiteboardSessionRepository.linkToBook',
        metadata: { sessionId, userId, bookId }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to link whiteboard to book', {
        context: 'WhiteboardSessionRepository.linkToBook',
        metadata: { sessionId, userId, bookId, error: errorMessage }
      });
      throw error;
    }
  }
}

// Factory function to create repository instance
export function createWhiteboardSessionRepository(client?: RepositoryClient): WhiteboardSessionRepository {
  return new WhiteboardSessionRepository(client);
}
