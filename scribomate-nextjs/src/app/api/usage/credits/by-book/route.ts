/**
 * Credits by Book API
 *
 * GET /api/usage/credits/by-book
 * Returns aggregated credits used per book for the authenticated user.
 *
 * Aggregation runs in Postgres via `get_credits_by_book` RPC. The previous
 * client-side reduction silently truncated at Supabase's 1000-row default
 * limit, leaving Power-Users with zero credits on books whose logs fell
 * outside the window.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { data, error } = await supabase.rpc('get_credits_by_book', {
      p_user_id: user.id,
    });

    if (error) {
      logger.error('Failed to fetch credits by book', {
        context: 'api/usage/credits/by-book.GET',
        error: error.message,
      });
      return errors.internal('Failed to fetch credits data');
    }

    const creditsByBook: Record<string, number> = {};
    (data || []).forEach((row) => {
      if (row.book_id) {
        creditsByBook[row.book_id] = Number(row.total_credits) || 0;
      }
    });

    return NextResponse.json(creditsByBook);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Credits by book error', {
      context: 'api/usage/credits/by-book.GET',
      error: errorMessage,
    });
    return errors.internal();
  }
}
