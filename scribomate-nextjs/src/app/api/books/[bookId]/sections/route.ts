/**
 * Book Sections API
 *
 * GET /api/books/[bookId]/sections - List all sections for a book
 * POST /api/books/[bookId]/sections - Create a new section
 *
 * @since Entity Schema Refactoring
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { createBookSectionRepository } from '@/repositories/book-section.repository';
import { errors } from '@/lib/api';
import { gzippedJSON } from '@/lib/api/compressed-response';

interface RouteParams {
  params: Promise<{ bookId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { bookId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Verify user owns this book
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    const sectionRepo = createBookSectionRepository();
    const sections = await sectionRepo.loadByBookId(bookId);

    return gzippedJSON(request, { success: true, sections });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load sections', {
      context: 'GET /api/books/[bookId]/sections',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { bookId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Verify user owns this book
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    const body = await request.json();
    const { name, description, sectionOrder } = body;

    if (!name) {
      return errors.validation('name is required');
    }

    // If sectionOrder not provided, calculate it
    let finalSectionOrder = sectionOrder;
    if (finalSectionOrder === undefined) {
      const sectionRepo = createBookSectionRepository();
      const existingSections = await sectionRepo.loadByBookId(bookId);
      finalSectionOrder = existingSections.length + 1;
    }

    const sectionRepo = createBookSectionRepository();
    const section = await sectionRepo.create({
      bookId,
      sectionOrder: finalSectionOrder,
      name,
      description,
    });

    logger.info('Section created', {
      context: 'POST /api/books/[bookId]/sections',
      metadata: { sectionId: section.id, bookId, userId: user.id },
    });

    return NextResponse.json({ success: true, section }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create section', {
      context: 'POST /api/books/[bookId]/sections',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
