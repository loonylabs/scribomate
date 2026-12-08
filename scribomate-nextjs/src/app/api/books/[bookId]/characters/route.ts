/**
 * GET /api/books/[bookId]/characters
 *
 * Returns the merged character list for a book via the canonical
 * `loadBookCharacterDetails()` loader (entity > whiteboard > illustration
 * priority). This is the single entry point for any client that needs to
 * display or operate on a book's characters after R37.
 *
 * @since character-data consolidation (entity-backed characters)
 */

import { NextResponse } from 'next/server';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import { logger } from '@/lib/logging';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> },
) {
  try {
    const { bookId } = await params;
    const { user, supabase } = await requireAuthWithClient();

    // Ownership check — loader does not filter by user, we gate here.
    const { data: book, error: bookErr } = await supabase
      .from('cnt_books')
      .select('id, user_id')
      .eq('id', bookId)
      .single();

    if (bookErr || !book) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }
    if (book.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const includeProvenance = new URL(request.url).searchParams.get('provenance') === '1';
    const characters = await loadBookCharacterDetails(bookId, supabase, { includeProvenance });

    logger.debug('[GET /books/:bookId/characters] loaded', {
      context: 'bookCharacters',
      metadata: { bookId, count: characters.length },
    });

    return NextResponse.json({
      success: true,
      data: { characters },
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'books/characters',
      apiPath: 'GET /api/books/[bookId]/characters',
    });
  }
}
