/**
 * /api/whiteboard/session/[sessionId]
 *
 * GET - Load specific session
 * PUT - Update session state
 * DELETE - Delete entire session
 *
 * Uses the new sess_whiteboard table
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { resolveBookLanguageFromBook } from '@/lib/whiteboard/resolveBookLanguage';
import type { WhiteboardSessionState } from '@/shared/types/whiteboard.types';

type RouteContext = {
  params: Promise<{ sessionId: string }>;
};

/**
 * GET: Load a specific whiteboard session
 */
export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { sessionId } = await context.params;

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    if (!sessionId) {
      return errors.validation('sessionId is required');
    }

    const repository = createWhiteboardSessionRepository();
    const session = await repository.loadBySessionId(sessionId, user.id);

    if (!session) {
      return errors.notFound('Session');
    }

    // bookLanguage is NOT persisted in sess_whiteboard — re-derive it from the
    // linked book so refreshSession() (realtime + post-message) doesn't wipe the
    // session's language and force the next AI turn to fall back to 'de'.
    if (session.linkedBookId) {
      const bookLanguage = await resolveBookLanguageFromBook(
        supabase,
        session.linkedBookId,
        user.id,
        'GET /api/whiteboard/session/:sessionId'
      );
      if (bookLanguage) session.bookLanguage = bookLanguage;
    }

    logger.info('Loaded whiteboard session', {
      context: 'GET /api/whiteboard/session/:sessionId',
      metadata: { sessionId, currentPhase: session.currentPhase, bookLanguage: session.bookLanguage }
    });

    return NextResponse.json({
      success: true,
      session
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load whiteboard session', {
      context: 'GET /api/whiteboard/session/:sessionId',
      metadata: { error: errorMessage }
    });

    return errors.internal(errorMessage);
  }
}

/**
 * PUT: Update whiteboard session state
 */
export async function PUT(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { sessionId } = await context.params;

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    if (!sessionId) {
      return errors.validation('sessionId is required');
    }

    const body: { session: Partial<WhiteboardSessionState>; bookId?: string } = await request.json();

    if (!body.session) {
      return errors.validation('session object is required in request body');
    }

    const repository = createWhiteboardSessionRepository();

    // Load existing session to merge
    const existingSession = await repository.loadBySessionId(sessionId, user.id);

    if (!existingSession) {
      return errors.notFound('Session');
    }

    // Merge updates with existing session
    const updatedSession: WhiteboardSessionState = {
      ...existingSession,
      ...body.session,
      sessionId, // Ensure sessionId is preserved
      lastSavedAt: new Date().toISOString()
    };

    await repository.saveSession(updatedSession, user.id, body.bookId);

    logger.info('Updated whiteboard session', {
      context: 'PUT /api/whiteboard/session/:sessionId',
      metadata: {
        sessionId,
        currentPhase: updatedSession.currentPhase,
        messageCount: updatedSession.conversationHistory?.length || 0
      }
    });

    return NextResponse.json({
      success: true,
      session: updatedSession
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update whiteboard session', {
      context: 'PUT /api/whiteboard/session/:sessionId',
      metadata: { error: errorMessage }
    });

    return errors.internal(errorMessage);
  }
}

/**
 * DELETE: Delete entire whiteboard session
 */
export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { sessionId } = await context.params;

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    if (!sessionId) {
      return errors.validation('sessionId is required');
    }

    const repository = createWhiteboardSessionRepository();
    const result = await repository.deleteSession(sessionId, user.id);

    logger.info('Deleted whiteboard session', {
      context: 'DELETE /api/whiteboard/session/:sessionId',
      metadata: { sessionId, deleted: result.deleted }
    });

    return NextResponse.json({
      success: true,
      deleted: result.deleted,
      message: result.deleted ? 'Session deleted' : 'Session not found (already deleted)'
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete whiteboard session', {
      context: 'DELETE /api/whiteboard/session/:sessionId',
      metadata: { error: errorMessage }
    });

    return errors.internal(errorMessage);
  }
}
