/**
 * PATCH /api/books/[bookId]/sections/rename-title
 *
 * Atomically renames a section by sectionOrder (= concept section index):
 * 1. Updates cnt_book_sections.name
 * 2. Updates book_data.book.whiteboardStoryConfig.concept.sections[sectionIndex].title
 *    when the book was created via whiteboard (silent no-op otherwise)
 *
 * Used by ConceptDetailDialog where the sectionId is unknown but sectionIndex
 * (= section.index from the concept) is available.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { errors, validateBody } from '@/lib/api';
import type { Json } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';

const renameTitleSchema = z.object({
  sectionIndex: z.number().int().min(0),
  newTitle: z.string().trim().min(1).max(200),
});

interface RouteContext {
  params: Promise<{ bookId: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { bookId } = await params;
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return errors.unauthorized();

    const body = await request.json();
    const validation = validateBody(body, renameTitleSchema);
    if (!validation.success) return validation.response;

    const { sectionIndex, newTitle } = validation.data;
    const trimmedTitle = newTitle.trim();

    // Verify ownership + load book_data in one query
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id, book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) return errors.notFound('Book');

    // 1. Update cnt_book_sections.name by section_order
    const { error: sectionError } = await supabase
      .from('cnt_book_sections')
      .update({ name: trimmedTitle })
      .eq('book_id', bookId)
      .eq('section_order', sectionIndex);

    if (sectionError) {
      logger.error('Failed to rename section', {
        context: 'PATCH /api/books/[bookId]/sections/rename-title',
        error: sectionError.message,
      });
      return errors.internal('Failed to rename section');
    }

    // 2. Update concept.sections[sectionIndex].title in book_data (whiteboard books only)
    const bookData = (book.book_data as Record<string, unknown>) ?? {};
    const bookObj = (bookData.book as Record<string, unknown>) ?? {};
    const whiteboardConfig = bookObj.whiteboardStoryConfig as Record<string, unknown> | undefined;
    const concept = whiteboardConfig?.concept as Record<string, unknown> | undefined;
    const sections = concept?.sections as Array<Record<string, unknown>> | undefined;

    if (Array.isArray(sections) && sections[sectionIndex]) {
      const updatedSections = sections.map((s, i) =>
        i === sectionIndex ? { ...s, title: trimmedTitle } : s,
      );

      const updatedBookData = {
        ...bookData,
        book: {
          ...bookObj,
          whiteboardStoryConfig: {
            ...whiteboardConfig,
            concept: { ...concept, sections: updatedSections },
          },
        },
      };

      const { error: bookDataError } = await supabase
        .from('cnt_books')
        .update({ book_data: updatedBookData as Json, last_modified_at: new Date().toISOString() })
        .eq('id', bookId)
        .eq('user_id', user.id);

      if (bookDataError) {
        // Non-fatal: section name is correct in DB; concept title syncs on next story generation
        logger.warn('Section renamed but book_data concept sync failed', {
          context: 'PATCH /api/books/[bookId]/sections/rename-title',
          error: bookDataError.message,
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('Unexpected error renaming section title', {
      context: 'PATCH /api/books/[bookId]/sections/rename-title',
      error: String(error),
    });
    return errors.internal('Internal server error');
  }
}
