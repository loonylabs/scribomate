/**
 * Admin Books API
 *
 * GET /api/admin/books - Returns admin's own books with metadata
 *
 * Requires admin role. Lists all books owned by the authenticated admin
 * with information needed for the CMS management page.
 *
 * @since Story lp02: Public Demo Books System
 * @updated Story cms03: Removed is_public/slug/seo_description (now in cms_channel_books)
 */

import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
interface AdminBook {
  id: string;
  title: string;
  created_at: string;
  section_count: number;
  has_audio: boolean;
  seoDescription?: string;
}

interface AdminBooksResponse {
  books: AdminBook[];
}

interface BookRow {
  id: string;
  title: string;
  created_at: string;
  book_data: { book?: { seo?: { shortDescription?: string } } } | null;
  cnt_book_sections: { id: string }[];
}

interface AudioJob {
  book_id: string;
}

export async function GET() {
  // Check admin role
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) {
    return adminError;
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Fetch admin's books with section info
    const { data: books, error: booksError } = await supabase
      .from('cnt_books')
      .select(
        `
        id,
        title,
        created_at,
        book_data,
        cnt_book_sections (id)
      `
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (booksError) {
      logger.error('[Admin Books API] Failed to fetch books', {
        context: 'api/admin/books.GET',
        error: booksError.message,
        metadata: { userId: user.id },
      });
      return errors.internal('Failed to fetch books');
    }

    const typedBooks = (books || []) as BookRow[];

    // Get audio availability per book
    const bookIds = typedBooks.map((b) => b.id);
    let booksWithAudio: Set<string> = new Set();

    if (bookIds.length > 0) {
      const { data: audioJobs } = await supabase
        .from('sys_jobs_export')
        .select('book_id')
        .in('book_id', bookIds)
        .eq('export_type', 'section-audio')
        .eq('status', 'COMPLETED');

      if (audioJobs) {
        const typedJobs = audioJobs as AudioJob[];
        booksWithAudio = new Set(typedJobs.map((j) => j.book_id));
      }
    }

    // Transform response
    const adminBooks: AdminBook[] = typedBooks.map((book) => ({
      id: book.id,
      title: book.title,
      created_at: book.created_at,
      section_count: book.cnt_book_sections?.length || 0,
      has_audio: booksWithAudio.has(book.id),
      seoDescription: book.book_data?.book?.seo?.shortDescription || undefined,
    }));

    const response: AdminBooksResponse = { books: adminBooks };

    logger.debug('[Admin Books API] Fetched admin books', {
      context: 'api/admin/books.GET',
      metadata: { userId: user.id, count: adminBooks.length },
    });

    return successResponse(response);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Admin Books API] Unexpected error', {
      context: 'api/admin/books.GET',
      error: errorMessage,
    });
    return errors.internal();
  }
}
