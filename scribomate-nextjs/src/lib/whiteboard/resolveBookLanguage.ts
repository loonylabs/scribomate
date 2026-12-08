import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logging';

/**
 * Resolves the whiteboard session language from the linked book's
 * `book_data.book.language`. This is the single source of truth for the
 * session language — it is intentionally NOT persisted in sess_whiteboard, so
 * every read path (POST create, GET ?bookId, GET /:sessionId) must re-derive it
 * here to keep the in-memory session's language stable across refreshes.
 *
 * Returns 'de' | 'en' when the book declares a supported language, otherwise
 * `undefined` (caller decides the fallback).
 */
export async function resolveBookLanguageFromBook(
  supabase: SupabaseClient,
  bookId: string,
  userId: string,
  context: string,
): Promise<'de' | 'en' | undefined> {
  try {
    const { data, error } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single() as unknown as { data: { book_data: Record<string, unknown> | null } | null; error: Error | null };

    if (error || !data?.book_data) return undefined;

    const bookObj = data.book_data.book as Record<string, unknown> | undefined;
    const language = bookObj?.language as string | undefined;

    if (language === 'de' || language === 'en') {
      logger.debug('Resolved bookLanguage from linked book', {
        context,
        metadata: { bookId, bookLanguage: language },
      });
      return language;
    }
    return undefined;
  } catch (err) {
    logger.debug('Could not load bookLanguage from book', {
      context,
      metadata: { bookId, error: err instanceof Error ? err.message : 'Unknown' },
    });
    return undefined;
  }
}
