/**
 * GET /api/books/[bookId]/cost-analysis
 *
 * Returns aggregated cost analysis for a specific book, grouped by module and operation type.
 * Only accessible by the book owner.
 */

import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { errors, successResponse } from '@/lib/api';
import { logger } from '@/lib/logging';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;
    const adminClient = getAdminClient();

    const { data, error } = await adminClient.rpc('get_book_cost_analysis', {
      p_book_id: bookId,
      p_user_id: user.id,
    });

    if (error) {
      logger.warn('[books/cost-analysis] RPC error', {
        context: 'GET /api/books/[bookId]/cost-analysis',
        metadata: { bookId, error: error.message },
      });
      if (error.message.includes('Access denied')) {
        return errors.forbidden();
      }
      return errors.internal('Failed to fetch cost analysis');
    }

    return successResponse(data);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[books/cost-analysis] Request failed', {
      context: 'GET /api/books/[bookId]/cost-analysis',
      metadata: { error: msg },
    });
    return errors.internal(msg);
  }
}
