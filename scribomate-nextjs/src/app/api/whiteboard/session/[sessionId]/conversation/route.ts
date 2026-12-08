/**
 * DELETE /api/whiteboard/session/[sessionId]/conversation
 *
 * Conversation deletion endpoint.
 * Clears sensitive conversation data while preserving:
 * - extractedPrompts (user's derived work product)
 * - entryStrategy (session configuration)
 * - context (accumulated creative context)
 *
 * Idempotent: Returns success even if no conversation exists.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';

type RouteContext = {
  params: Promise<{ sessionId: string }>;
};

/**
 * DELETE: Clear conversation history only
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

    logger.debug('Deleting conversation from whiteboard session', {
      context: 'DELETE /api/whiteboard/session/:sessionId/conversation',
      metadata: { sessionId, userId: user.id }
    });

    const repository = createWhiteboardSessionRepository();
    const result = await repository.deleteConversation(sessionId, user.id);

    logger.info('Conversation deletion completed', {
      context: 'DELETE /api/whiteboard/session/:sessionId/conversation',
      metadata: {
        sessionId,
        userId: user.id,
        success: result.success,
        message: result.message
      }
    });

    return NextResponse.json({
      success: result.success,
      message: result.message
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete conversation', {
      context: 'DELETE /api/whiteboard/session/:sessionId/conversation',
      metadata: { error: errorMessage }
    });

    return errors.internal(errorMessage);
  }
}
