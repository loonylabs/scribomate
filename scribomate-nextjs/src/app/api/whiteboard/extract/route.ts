/**
 * POST /api/whiteboard/extract
 *
 * Phase 1 → 2: Extraction trigger - Initiates phase transition to extraction
 * Validates phase and updates state to phase2
 *
 * NOTE: No AI call - no quota tracking needed
 *
 * Request Body:
 * {
 *   scribomateBookData: { bookId: string };
 * }
 *
 * Response:
 * {
 *   success: boolean;
 *   status: 'extraction_ready';
 *   currentPhase: 'phase2';
 *   message: string;
 *   whiteboardState: WhiteboardSessionState;
 * }
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';

export async function POST(request: NextRequest) {
  const startTime = Date.now();

  try {
    // Authenticate user via Supabase (cookie-based)
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      logger.warn('[extract] Missing user authentication', {
        context: 'POST /api/whiteboard/extract',
        metadata: { hasUserId: false }
      });
      return errors.unauthorized();
    }

    const userId = user.id;

    // Parse request body
    const body = await request.json();
    const bookId = body?.scribomateBookData?.bookId;

    logger.info('[extract] Starting extraction trigger', {
      context: 'POST /api/whiteboard/extract',
      metadata: { bookId, userId, requestBodyKeys: Object.keys(body || {}) }
    });

    // Validation: Ensure bookId exists
    if (!bookId) {
      logger.error('[extract] Missing bookId', {
        context: 'POST /api/whiteboard/extract',
        metadata: { bookId, userId, hasBody: !!body }
      });
      return errors.validation('bookId is required in scribomateBookData');
    }

    // Load whiteboard session
    const whiteboardRepository = createWhiteboardSessionRepository();
    const whiteboardState = await whiteboardRepository.loadByBookId(bookId, userId);

    logger.info('[extract] Whiteboard session load result', {
      context: 'POST /api/whiteboard/extract',
      metadata: {
        bookId,
        userId,
        found: !!whiteboardState,
        currentPhase: whiteboardState?.currentPhase,
        hasConversation: !!(whiteboardState?.conversationHistory?.length)
      }
    });

    if (!whiteboardState) {
      return errors.notFound(`Whiteboard session for bookId=${bookId}`);
    }

    // Validation: Must be in Phase 1 or Phase 2 (idempotent)
    const currentPhase = whiteboardState.currentPhase;
    // Allow extraction from phase1, phase2, or complete (re-extraction)
    const allowedPhases = ['phase1', 'phase2', 'complete'];

    if (!allowedPhases.includes(currentPhase || '')) {
      return errors.validation(`Cannot extract from phase ${currentPhase}. Must be in phase1, phase2 or complete.`);
    }

    // Idempotent: If already in phase2, just return success without saving
    if (currentPhase === 'phase2') {
      logger.info('[extract] Already in phase2, returning success (idempotent)', {
        context: 'POST /api/whiteboard/extract',
        metadata: { bookId, userId, currentPhase }
      });

      return NextResponse.json({
        success: true,
        status: 'extraction_ready',
        currentPhase: 'phase2',
        message: 'Already in Phase 2 (Extraction). Ready to extract prompts.',
        whiteboardState
      });
    }

    // Update phase to 2 (Extraction)
    whiteboardState.currentPhase = 'phase2';
    whiteboardState.lastSavedAt = new Date().toISOString();

    // Save updated state
    await whiteboardRepository.saveSession(whiteboardState, userId, bookId);

    const responseTimeMs = Date.now() - startTime;

    logger.info('[extract] Extraction triggered successfully', {
      context: 'POST /api/whiteboard/extract',
      metadata: {
        bookId,
        userId,
        previousPhase: currentPhase,
        newPhase: 'phase2',
        conversationLength: whiteboardState.conversationHistory?.length || 0,
        responseTimeMs
      }
    });

    // Return success response
    return NextResponse.json({
      success: true,
      status: 'extraction_ready',
      currentPhase: whiteboardState.currentPhase,
      message: 'Extraction initiated. Phase 2 (Extraction) started.',
      whiteboardState
    });

  } catch (error) {
    const responseTimeMs = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('[extract] Request failed', {
      context: 'POST /api/whiteboard/extract',
      metadata: {
        error: errorMessage,
        responseTimeMs
      }
    });

    return errors.internal(errorMessage);
  }
}
