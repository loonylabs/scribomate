/**
 * Activate Book API
 *
 * POST /api/books/:bookId/activate
 * Sets a book as active (deactivates all others).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // Only deactivate books that are currently active and NOT the target book
    // This is more efficient than updating all books
    const { error: deactivateError } = await supabase.from('cnt_books')
      .update({ is_active: false })
      .eq('user_id', user.id)
      .eq('is_active', true)
      .neq('id', bookId);

    if (deactivateError) {
      logger.error('Failed to deactivate books', {
        context: 'api/books/[bookId]/activate.POST',
        error: deactivateError.message,
      });
      return errors.internal('Failed to activate book');
    }

    // Then activate the requested book
    const { data: book, error: activateError } = await supabase.from('cnt_books')
      .update({ is_active: true })
      .eq('id', bookId)
      .eq('user_id', user.id)
      .select()
      .single();

    if (activateError || !book) {
      logger.error('Failed to activate book', {
        context: 'api/books/[bookId]/activate.POST',
        error: activateError?.message,
      });
      return errors.internal('Failed to activate book');
    }

    logger.info('Book activated', {
      context: 'api/books/[bookId]/activate.POST',
      metadata: { bookId, userId: user.id },
    });

    return successResponse({ book });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Activate book error', {
      context: 'api/books/[bookId]/activate.POST',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
