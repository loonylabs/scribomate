/**
 * Book Regeneration Preview API
 *
 * GET /api/books/[bookId]/regenerate-preview
 *
 * Returns a dependency check for the Whiteboard "Story neu erstellen" flow.
 * Reports per-entity whether it is safe to delete during cleanup, plus
 * counts of what will be removed/reset. The caller (RegenerationPreviewDialog)
 * uses this to either block the regenerate (when entities are still in use
 * elsewhere) or show a confirm-with-counts modal.
 *
 * @since Whiteboard Story Regeneration
 */

import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    const check = await EntityCascadeService.checkBookRegenerationDependencies(
      bookId,
      user.id
    );

    logger.info('Regeneration preview generated', {
      context: 'GET /api/books/[bookId]/regenerate-preview',
      metadata: {
        bookId,
        canCleanup: check.canCleanup,
        entityCount: check.entities.length,
        blockedCount: check.blockedBy.length,
      },
    });

    return successResponse({ check });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to generate regeneration preview', {
      context: 'GET /api/books/[bookId]/regenerate-preview',
      error: errorMessage,
    });

    if (errorMessage.includes('not found') || errorMessage.includes('access denied')) {
      return errors.notFound('Book');
    }

    return errors.internal('Internal server error');
  }
}
