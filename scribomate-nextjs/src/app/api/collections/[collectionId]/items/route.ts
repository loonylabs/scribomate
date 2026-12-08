/**
 * Collection Items API
 *
 * POST /api/collections/[collectionId]/items - Add book(s) to collection
 *
 * @since Plot Management - Collection System
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { createCollectionRepository } from '@/repositories/collection.repository';
import { createCollectionItemRepository } from '@/repositories/collection-item.repository';
import { addCollectionItemsSchema } from '@/lib/api/schemas/collection.schemas';

interface RouteParams {
  params: Promise<{ collectionId: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { collectionId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Verify collection ownership
    const collectionRepo = createCollectionRepository();
    const collection = await collectionRepo.loadById(collectionId, user.id);
    if (!collection) {
      return errors.notFound('Collection');
    }

    const body = await request.json();
    const validation = validateBody(body, addCollectionItemsSchema);
    if (!validation.success) return validation.response;

    const { bookIds } = validation.data;

    const itemRepo = createCollectionItemRepository();
    const items = await itemRepo.addItems(collectionId, bookIds);

    logger.info('Books added to collection', {
      context: 'POST /api/collections/[collectionId]/items',
      metadata: { collectionId, bookCount: bookIds.length, userId: user.id },
    });

    return NextResponse.json({ success: true, items }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to add books to collection', {
      context: 'POST /api/collections/[collectionId]/items',
      error: errorMessage,
    });

    // Handle unique constraint violation (book already in collection)
    if (errorMessage.includes('duplicate key') || errorMessage.includes('unique constraint')) {
      return errors.conflict('One or more books are already in this collection');
    }

    return errors.internal('Internal server error');
  }
}
