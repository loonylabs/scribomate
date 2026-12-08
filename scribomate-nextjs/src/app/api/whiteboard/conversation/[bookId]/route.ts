/**
 * DELETE /api/whiteboard/conversation/[bookId]
 *
 * Conversation deletion endpoint - Deletes conversation history while preserving extracted prompts.
 * Story 3.8 - Conversation Deletion
 *
 * This endpoint clears sensitive conversation data but preserves:
 * - extractedPrompts (user's derived work product)
 * - entryStrategy (session configuration)
 * - context (accumulated creative context)
 *
 * Idempotent: Returns success even if no session exists.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import type { WhiteboardSessionState } from '@/shared/types/whiteboard.types';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    // Get bookId from URL params (Next.js 15: params is a Promise)
    const { bookId } = await context.params;

    // Authenticate user via Supabase (cookie-based)
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Validation: Require bookId
    if (!bookId) {
      return errors.validation('bookId is required in URL params');
    }

    // Validation: Require authentication
    if (!user) {
      logger.warn('[delete-conversation] Missing user authentication', {
        context: 'DELETE /api/whiteboard/conversation/:bookId',
        metadata: { bookId }
      });
      return errors.unauthorized();
    }

    const userId = user.id;

    logger.debug('[delete-conversation] Deleting conversation history', {
      context: 'DELETE /api/whiteboard/conversation/:bookId',
      metadata: { bookId, userId }
    });

    // Load whiteboard session
    const repository = createWhiteboardSessionRepository();
    const whiteboardState = await repository.loadByBookId(bookId, userId);

    // Idempotent: Return success if no session exists
    if (!whiteboardState) {
      logger.warn('[delete-conversation] No whiteboard session found for deletion', {
        context: 'DELETE /api/whiteboard/conversation/:bookId',
        metadata: { bookId, userId }
      });

      return NextResponse.json({
        success: true,
        message: 'No conversation to delete'
      });
    }

    // Preserve these fields (GDPR: derived data remains user property)
    const extractedPrompts = whiteboardState.extractedPrompts;
    const entryStrategy = whiteboardState.entryStrategy;

    // Create updated state with deleted conversation data
    const updatedState: WhiteboardSessionState = {
      ...whiteboardState,
      currentPhase: 'phase0',                   // Return to strategy selection
      conversationHistory: [],                  // DELETED
      readinessScore: 0,                        // RESET to 0
      smartOptions: [],                         // Clear smart options
      // PRESERVED fields
      extractedPrompts,
      entryStrategy,
      // Metadata
      lastSavedAt: new Date().toISOString(),
      isComplete: false,
    };

    // Save updated state
    await repository.saveSession(updatedState, userId, bookId);

    logger.info('[delete-conversation] Conversation deleted successfully', {
      context: 'DELETE /api/whiteboard/conversation/:bookId',
      metadata: {
        bookId,
        userId,
        preservedPrompts: !!extractedPrompts,
        preservedStrategy: !!entryStrategy,
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Conversation deleted'
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[delete-conversation] Request failed', {
      context: 'DELETE /api/whiteboard/conversation/:bookId',
      metadata: { error: errorMessage }
    });

    return errors.internal(errorMessage);
  }
}
