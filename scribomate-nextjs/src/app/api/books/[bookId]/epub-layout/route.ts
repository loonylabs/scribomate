/**
 * EPUB Page Layout API
 *
 * GET /api/books/:bookId/epub-layout
 * Retrieves current EPUB page layout from book_data.illustration.momentLayout.epubLayout.
 *
 * PUT /api/books/:bookId/epub-layout
 * Saves EPUB page layout, merging with existing momentLayout (preserves timeline etc.).
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody, successResponse } from '@/lib/api';
import { epubBookLayoutSchema } from '@/lib/api/schemas/epub.schemas';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { MomentLayout } from '@/shared/types/tti.layout.types';
import type { Json } from '@/lib/supabase/database.types';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

/**
 * GET - Retrieve EPUB page layout
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('id, book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (error || !book) {
      return errors.notFound('Book');
    }

    const bookData = book.book_data as { illustration?: IllustrationData } | null;
    const epubLayout = bookData?.illustration?.momentLayout?.epubLayout ?? null;

    return successResponse({ epubLayout });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Get EPUB layout error', {
      context: 'api/books/[bookId]/epub-layout.GET',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

/**
 * PUT - Save EPUB page layout (merges with existing momentLayout)
 */
export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // Validate request body
    const body = await request.json();
    const validation = validateBody(body, epubBookLayoutSchema);

    if (!validation.success) {
      return validation.response;
    }

    const epubLayout = validation.data;

    // Fetch current book data
    const { data: book, error: fetchError } = await supabase
      .from('cnt_books')
      .select('id, book_data, version')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !book) {
      return errors.notFound('Book');
    }

    // Merge: preserve existing momentLayout fields (selectedMoments, timeline, etc.)
    const currentBookData = (book.book_data || {}) as Record<string, unknown>;
    const currentIllustration = (currentBookData.illustration || {
      sections: {},
    }) as Record<string, unknown>;
    const currentMomentLayout = (currentIllustration.momentLayout || {}) as Record<string, unknown>;

    // Build updated momentLayout: preserve all existing fields, only update epubLayout
    const updatedMomentLayout: Record<string, unknown> = {
      ...currentMomentLayout,
      epubLayout,
      updatedAt: new Date().toISOString(),
    };

    const updatedIllustration: Record<string, unknown> = {
      ...currentIllustration,
      momentLayout: updatedMomentLayout,
    };

    const updatedBookData = {
      ...currentBookData,
      illustration: updatedIllustration,
    };

    // Update book
    const { data: updatedBook, error: updateError } = await supabase
      .from('cnt_books')
      .update({
        book_data: updatedBookData as unknown as Json,
        version: (book.version || 0) + 1,
      })
      .eq('id', bookId)
      .eq('user_id', user.id)
      .select('id')
      .single();

    if (updateError || !updatedBook) {
      logger.error('Failed to update EPUB layout', {
        context: 'api/books/[bookId]/epub-layout.PUT',
        error: updateError?.message,
      });
      return errors.internal('Failed to save EPUB layout');
    }

    logger.info('EPUB layout updated', {
      context: 'api/books/[bookId]/epub-layout.PUT',
      metadata: {
        bookId,
        userId: user.id,
        pageCount: epubLayout.pages.length,
      },
    });

    return successResponse({ epubLayout });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Update EPUB layout error', {
      context: 'api/books/[bookId]/epub-layout.PUT',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
