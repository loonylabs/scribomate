/**
 * POST /api/whiteboard/session - Create or load whiteboard session
 * GET /api/whiteboard/session - List all sessions for user
 *
 * Uses the new sess_whiteboard table for independent session management
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { gzippedJSON } from '@/lib/api/compressed-response';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { resolveBookLanguageFromBook } from '@/lib/whiteboard/resolveBookLanguage';
import type { WhiteboardSessionState } from '@/shared/types/whiteboard.types';

interface CreateSessionBody {
  sessionId?: string;
  bookId?: string;
  bookLanguage?: 'de' | 'en';  // Language for AI responses (matching Book Creator pattern)
  initialState?: Partial<WhiteboardSessionState>;
}

/**
 * POST: Create a new whiteboard session or return existing one
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body: CreateSessionBody = await request.json();
    const sessionId = body.sessionId || `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const bookId = body.bookId;
    let bookLanguage = body.bookLanguage;

    // The linked book's language is the single source of truth. Always prefer it
    // over the client-provided value, which can be a stale UI-locale fallback
    // (e.g. 'de') sent before bookData was hydrated on the client. Reading the
    // book here neutralises that race for any book-linked session.
    if (bookId) {
      const resolved = await resolveBookLanguageFromBook(
        supabase,
        bookId,
        user.id,
        'POST /api/whiteboard/session'
      );
      if (resolved) bookLanguage = resolved; // book wins over the client value
    }

    // Default to 'de' if still no language (matching existing behavior)
    bookLanguage = bookLanguage || 'de';

    logger.debug('Creating/loading whiteboard session', {
      context: 'POST /api/whiteboard/session',
      metadata: { userId: user.id, sessionId, bookId, bookLanguage }
    });

    const repository = createWhiteboardSessionRepository();

    // IDEMPOTENT: If bookId provided, check for existing session by bookId first
    // This ensures only ONE session per book (business rule)
    if (bookId) {
      const existingByBook = await repository.loadByBookId(bookId, user.id);
      if (existingByBook) {
        // Enrich with linkedBookId and bookLanguage (not stored in sess_whiteboard)
        const enrichedSession = { ...existingByBook, linkedBookId: bookId, bookLanguage };

        logger.info('Returning existing whiteboard session for book', {
          context: 'POST /api/whiteboard/session',
          metadata: {
            sessionId: existingByBook.sessionId,
            bookId,
            currentPhase: existingByBook.currentPhase,
            bookLanguage
          }
        });

        return NextResponse.json({
          success: true,
          session: enrichedSession,
          created: false
        });
      }
    }

    // Check if session already exists by sessionId (for sessions without bookId)
    const existingSession = await repository.loadBySessionId(sessionId, user.id);

    if (existingSession) {
      // Enrich session with linkedBookId and bookLanguage (not stored in sess_whiteboard)
      let enrichedSession = existingSession;
      if (bookId) {
        enrichedSession = { ...existingSession, linkedBookId: bookId, bookLanguage };
      }

      logger.info('Returning existing whiteboard session', {
        context: 'POST /api/whiteboard/session',
        metadata: { sessionId, currentPhase: existingSession.currentPhase, bookLanguage }
      });

      return NextResponse.json({
        success: true,
        session: enrichedSession,
        created: false
      });
    }

    // Create new session with optional initial state and language
    const now = new Date().toISOString();
    const initialState = body.initialState || {};

    const newSession: WhiteboardSessionState = {
      sessionId,
      linkedBookId: bookId,  // Track which book this session belongs to
      context: initialState.context || {},
      conversationHistory: initialState.conversationHistory || [],
      currentPhase: initialState.currentPhase || 'phase0',
      entryStrategy: initialState.entryStrategy,
      readinessScore: initialState.readinessScore || 0,
      smartOptions: initialState.smartOptions || [],
      bookLanguage,  // Set language for AI responses (matching Book Creator pattern)
      startedAt: now,
      lastSavedAt: now,
      isComplete: false
    };

    const dbId = await repository.saveSession(newSession, user.id, bookId);

    logger.info('Created new whiteboard session', {
      context: 'POST /api/whiteboard/session',
      metadata: { sessionId, bookId, bookLanguage, dbId }
    });

    return NextResponse.json({
      success: true,
      session: { ...newSession, dbId },
      created: true
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create whiteboard session', {
      context: 'POST /api/whiteboard/session',
      metadata: { error: errorMessage }
    });

    return errors.internal(errorMessage);
  }
}

/**
 * GET: List all whiteboard sessions for user
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Optional: filter by bookId
    const { searchParams } = new URL(request.url);
    const bookId = searchParams.get('bookId');

    const repository = createWhiteboardSessionRepository();

    if (bookId) {
      // Load session for specific book
      const session = await repository.loadByBookId(bookId, user.id);

      // Enrich session with bookLanguage from linked book (not stored in sess_whiteboard)
      let enrichedSession = session;
      if (session) {
        const language = await resolveBookLanguageFromBook(
          supabase,
          bookId,
          user.id,
          'GET /api/whiteboard/session'
        );
        enrichedSession = language
          ? { ...session, linkedBookId: bookId, bookLanguage: language }
          : { ...session, linkedBookId: bookId };
      }

      return gzippedJSON(request, {
        success: true,
        session: enrichedSession || null,
        bookId
      });
    }

    // Load all sessions for user
    const sessions = await repository.loadAllByUserId(user.id);

    logger.info('Loaded whiteboard sessions', {
      context: 'GET /api/whiteboard/session',
      metadata: { userId: user.id, count: sessions.length }
    });

    return gzippedJSON(request, {
      success: true,
      sessions,
      count: sessions.length
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load whiteboard sessions', {
      context: 'GET /api/whiteboard/session',
      metadata: { error: errorMessage }
    });

    return errors.internal(errorMessage);
  }
}
