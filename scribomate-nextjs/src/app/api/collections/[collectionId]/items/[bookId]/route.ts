/**
 * Collection Item by Book ID API
 *
 * DELETE /api/collections/[collectionId]/items/[bookId] - Remove book from collection
 *
 * @since Plot Management - Collection System
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createCollectionRepository } from '@/repositories/collection.repository';
import { createCollectionItemRepository } from '@/repositories/collection-item.repository';

interface RouteParams {
  params: Promise<{ collectionId: string; bookId: string }>;
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { collectionId, bookId } = await params;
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

    const itemRepo = createCollectionItemRepository();
    await itemRepo.removeItem(collectionId, bookId);

    logger.info('Book removed from collection', {
      context: 'DELETE /api/collections/[collectionId]/items/[bookId]',
      metadata: { collectionId, bookId, userId: user.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to remove book from collection', {
      context: 'DELETE /api/collections/[collectionId]/items/[bookId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
