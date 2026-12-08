/**
 * GET /api/admin/books/[id]/seo
 *
 * Returns YouTube SEO snapshot fields (shortDescription, tags) for a single
 * book, sourced from `book_data.book.seo.youtube`. Used by the CMS edit
 * dialog to offer "Load from Export Studio" autofill for `seoDescription`
 * and `seoKeywords` on the channel-book table.
 *
 * Reads directly from the new per-platform container — no fallback to the
 * pre-refactor flat shape. If the migration has not run, the YouTube bucket
 * is undefined and the snapshot is empty (the CMS dialog renders its
 * "no data yet" state).
 *
 * Requires admin role.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { errors } from '@/lib/api';

interface SeoSnapshot {
  shortDescription?: string;
  tags?: string[];
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return errors.unauthorized();

    const { id: bookId } = await params;

    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (error || !book) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    // Per-platform container: book_data.book.seo.youtube.{ shortDescription, tags }
    const bookObj = (book.book_data as Record<string, unknown> | null)
      ?.book as Record<string, unknown> | undefined;
    const seoContainer = bookObj?.seo as Record<string, unknown> | undefined;
    const youtube = seoContainer?.youtube as Record<string, unknown> | undefined;

    const snapshot: SeoSnapshot = {
      shortDescription: (youtube?.shortDescription as string) || undefined,
      tags: Array.isArray(youtube?.tags) ? (youtube.tags as string[]) : undefined,
    };

    return NextResponse.json({ data: snapshot });
  } catch {
    return errors.internal();
  }
}
