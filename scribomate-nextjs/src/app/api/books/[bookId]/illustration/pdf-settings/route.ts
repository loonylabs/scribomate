/**
 * PDF Settings API
 *
 * PUT /api/books/:bookId/illustration/pdf-settings
 * Saves PDF moment selection settings to book_data.illustration.pdfSettings.
 *
 * GET /api/books/:bookId/illustration/pdf-settings
 * Retrieves current PDF settings.
 *
 * @since PDF Moment Images Feature v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody, successResponse } from '@/lib/api';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { MomentLayout } from '@/shared/types/tti.layout.types';
import type { Json } from '@/lib/supabase/database.types';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

// Validation schema for position override
const momentPositionOverrideSchema = z.object({
  afterParagraphIndex: z.number().int().min(-1),
  setAt: z.string(),
});

// Validation schema for PUT request
const pdfSettingsSchema = z.object({
  selectedMoments: z.record(z.string(), z.array(z.string())),
  momentPositions: z.record(z.string(), momentPositionOverrideSchema).optional(),
});

/**
 * GET - Retrieve PDF settings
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

    // Fetch book with minimal data
    const { data: book, error } = await supabase.from('cnt_books')
      .select('id, book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (error || !book) {
      return errors.notFound('Book');
    }

    const bookData = book.book_data as { illustration?: IllustrationData } | null;
    const pdfSettings = bookData?.illustration?.pdfSettings || null;

    return successResponse({
      pdfSettings,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Get PDF settings error', {
      context: 'api/books/[bookId]/illustration/pdf-settings.GET',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

/**
 * PUT - Update PDF settings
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
    const validation = validateBody(body, pdfSettingsSchema);

    if (!validation.success) {
      return validation.response;
    }

    const { selectedMoments, momentPositions } = validation.data;

    // Fetch current book data
    const { data: book, error: fetchError } = await supabase.from('cnt_books')
      .select('id, book_data, version')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !book) {
      return errors.notFound('Book');
    }

    // Build new settings (legacy route writes to momentLayout)
    const pdfSettings: MomentLayout = {
      selectedMoments,
      momentPlacements: momentPositions || {},
      updatedAt: new Date().toISOString(),
    };

    // Merge into existing book_data
    const currentBookData = (book.book_data || {}) as Record<string, unknown>;
    const currentIllustration = currentBookData.illustration || {
      sections: {},
    };

    const updatedIllustration = {
      ...currentIllustration as Record<string, unknown>,
      pdfSettings,
    };

    const updatedBookData = {
      ...currentBookData,
      illustration: updatedIllustration,
    };

    // Update book
    const { data: updatedBook, error: updateError } = await supabase.from('cnt_books')
      .update({
        book_data: updatedBookData as unknown as Json,
        version: (book.version || 0) + 1,
      })
      .eq('id', bookId)
      .eq('user_id', user.id)
      .select('id')
      .single();

    if (updateError || !updatedBook) {
      logger.error('Failed to update PDF settings', {
        context: 'api/books/[bookId]/illustration/pdf-settings.PUT',
        error: updateError?.message,
      });
      return errors.internal('Failed to save PDF settings');
    }

    logger.info('PDF settings updated', {
      context: 'api/books/[bookId]/illustration/pdf-settings.PUT',
      metadata: {
        bookId,
        userId: user.id,
        sectionCount: Object.keys(selectedMoments).length,
      },
    });

    return successResponse({
      pdfSettings,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Update PDF settings error', {
      context: 'api/books/[bookId]/illustration/pdf-settings.PUT',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
