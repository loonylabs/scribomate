/**
 * Book Regeneration Cleanup API
 *
 * v2: also wipes stale sys_jobs_llm + sys_jobs_pipeline rows.
 * POST /api/books/[bookId]/regenerate-cleanup
 *
 * Executes the destructive cleanup before the Whiteboard story-only pipeline
 * restarts. Re-runs the dependency check defensively (TOCTOU-protection)
 * before any deletion. Always returns 200 — partial failures are reported
 * via `result.success` + `result.errors`.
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

export async function POST(_request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // Light pre-auth: verify the book belongs to the user before delegating.
    // The service does its own auth-check, but failing fast here yields a
    // cleaner 404 instead of a generic 500.
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    const result = await EntityCascadeService.cleanupBookForRegeneration(
      bookId,
      user.id
    );

    logger.info('Regeneration cleanup executed', {
      context: 'POST /api/books/[bookId]/regenerate-cleanup',
      metadata: {
        bookId,
        success: result.success,
        deleted: result.deleted,
        reset: result.reset,
        errorCount: result.errors.length,
      },
    });

    return successResponse({ result });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to execute regeneration cleanup', {
      context: 'POST /api/books/[bookId]/regenerate-cleanup',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
