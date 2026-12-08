/**
 * Books Reorder API
 *
 * PUT /api/books/reorder - Batch update sort_order for multiple books
 *
 * Used after drag-and-drop to persist new ordering in a single request.
 */

import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody, successResponse } from '@/lib/api';
import { reorderBooksSchema } from '@/lib/api/schemas/books.schema';

export async function PUT(request: NextRequest) {
  const context = 'api/books/reorder.PUT';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const validation = validateBody(body, reorderBooksSchema);

    if (!validation.success) {
      return validation.response;
    }

    const { items } = validation.data;

    // Update each book's sort_order (all must belong to authenticated user via RLS)
    const updatePromises = items.map(({ id, sort_order }) =>
      supabase.from('cnt_books')
        .update({ sort_order })
        .eq('id', id)
        .eq('user_id', user.id)
    );

    const results = await Promise.all(updatePromises);

    // Check for errors
    const failedUpdates = results.filter(r => r.error);
    if (failedUpdates.length > 0) {
      logger.error('Some reorder updates failed', {
        context,
        metadata: { failedCount: failedUpdates.length, errors: failedUpdates.map(r => r.error?.message) },
      });
      return errors.internal('Failed to reorder some books');
    }

    logger.info('Books reordered', {
      context,
      metadata: { userId: user.id, count: items.length },
    });

    return successResponse({ updated: items.length });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Reorder books error', { context, error: errorMessage });
    return errors.internal('Internal server error');
  }
}
