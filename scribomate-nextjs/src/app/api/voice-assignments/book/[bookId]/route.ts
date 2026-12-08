/**
 * GET /api/voice-assignments/book/[bookId]
 *
 * Returns voice assignments for ALL sections of a book.
 * Used by Quick Assignment Buttons to show voices from other sections.
 * Auth: user must own the book (enforced via RLS).
 */

import { NextRequest } from 'next/server';
import { requireAuthWithClient } from '@/lib/api/auth';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';

const ROUTE_NAME = 'voice-assignments-book';

interface RouteParams {
  params: Promise<{ bookId: string }>;
}

export async function GET(
  _request: NextRequest,
  { params }: RouteParams,
) {
  try {
    const { supabase } = await requireAuthWithClient();
    const { bookId } = await params;

    // Fetch all sections for this book that have voice assignments.
    // RLS on cnt_book_sections filters by book ownership automatically.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('cnt_book_sections')
      .select('id, voice_assignments')
      .eq('book_id', bookId)
      .not('voice_assignments', 'is', null);

    if (error) {
      return errors.internal('Failed to fetch voice assignments');
    }

    const assignments = (data ?? []).map(
      (row: { id: string; voice_assignments: unknown }) => ({
        sectionId: row.id,
        assignments: row.voice_assignments,
      }),
    );

    return successResponse({ assignments });
  } catch (error) {
    return handleAPIError(error, {
      routeName: ROUTE_NAME,
      apiPath: 'api/voice-assignments/book/[bookId].GET',
    });
  }
}
