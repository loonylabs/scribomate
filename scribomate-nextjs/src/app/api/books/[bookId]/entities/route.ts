/**
 * Book Entities API
 *
 * GET /api/books/[bookId]/entities - List all entities linked to a book
 * POST /api/books/[bookId]/entities - Link an entity to a book
 *
 * @since Entity Schema Refactoring
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { createBookEntityRepository } from '@/repositories/book-entity.repository';
import { errors } from '@/lib/api';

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

    // Check if we should include full entity data
    const { searchParams } = new URL(request.url);
    const includeEntities = searchParams.get('include') === 'entities';

    const bookEntityRepo = createBookEntityRepository();

    let entities;
    if (includeEntities) {
      entities = await bookEntityRepo.loadByBookIdWithEntities(bookId);
    } else {
      entities = await bookEntityRepo.loadByBookId(bookId);
    }

    return NextResponse.json({ success: true, entities });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load book entities', {
      context: 'GET /api/books/[bookId]/entities',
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
    const { entityId, role, overrides, notes, displayOrder } = body;

    if (!entityId) {
      return errors.validation('entityId is required');
    }

    // Verify entity exists and belongs to user
    const { data: entity, error: entityError } = await supabase
      .from('cnt_entities')
      .select('id')
      .eq('id', entityId)
      .eq('user_id', user.id)
      .single();

    if (entityError || !entity) {
      return errors.notFound('Entity');
    }

    const bookEntityRepo = createBookEntityRepository();

    // Check if already linked
    const isLinked = await bookEntityRepo.isLinked(bookId, entityId);
    if (isLinked) {
      return NextResponse.json(
        { error: 'Entity is already linked to this book' },
        { status: 409 }
      );
    }

    const link = await bookEntityRepo.create({
      bookId,
      entityId,
      role,
      overrides,
      notes,
      displayOrder,
    });

    logger.info('Entity linked to book', {
      context: 'POST /api/books/[bookId]/entities',
      metadata: { linkId: link.id, bookId, entityId, userId: user.id },
    });

    return NextResponse.json({ success: true, link }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to link entity to book', {
      context: 'POST /api/books/[bookId]/entities',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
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
    const { entityId } = body;

    if (!entityId) {
      return errors.validation('entityId is required');
    }

    const bookEntityRepo = createBookEntityRepository();
    await bookEntityRepo.deleteByBookAndEntity(bookId, entityId);

    logger.info('Entity unlinked from book', {
      context: 'DELETE /api/books/[bookId]/entities',
      metadata: { bookId, entityId, userId: user.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to unlink entity from book', {
      context: 'DELETE /api/books/[bookId]/entities',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
