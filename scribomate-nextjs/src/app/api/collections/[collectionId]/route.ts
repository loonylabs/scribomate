/**
 * Collection by ID API
 *
 * GET /api/collections/[collectionId] - Get collection with items + book data
 * PUT /api/collections/[collectionId] - Update collection
 * DELETE /api/collections/[collectionId] - Delete collection (items cascade)
 *
 * @since Plot Management - Collection System
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { createCollectionRepository } from '@/repositories/collection.repository';
import { createCollectionItemRepository } from '@/repositories/collection-item.repository';
import { updateCollectionSchema } from '@/lib/api/schemas/collection.schemas';

interface RouteParams {
  params: Promise<{ collectionId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { collectionId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const collectionRepo = createCollectionRepository();
    const collection = await collectionRepo.loadById(collectionId, user.id);

    if (!collection) {
      return errors.notFound('Collection');
    }

    const itemRepo = createCollectionItemRepository();
    const items = await itemRepo.loadByCollectionIdWithBooks(collectionId);

    return NextResponse.json({ success: true, collection, items });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load collection', {
      context: 'GET /api/collections/[collectionId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { collectionId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const validation = validateBody(body, updateCollectionSchema);
    if (!validation.success) return validation.response;

    const { title, description, collectionType } = validation.data;

    const collectionRepo = createCollectionRepository();
    const collection = await collectionRepo.update(collectionId, user.id, {
      title,
      description,
      collectionType,
    });

    logger.info('Collection updated', {
      context: 'PUT /api/collections/[collectionId]',
      metadata: { collectionId, userId: user.id },
    });

    return NextResponse.json({ success: true, collection });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update collection', {
      context: 'PUT /api/collections/[collectionId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { collectionId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Verify collection exists and belongs to user (RLS-scoped)
    const { data: existing } = await supabase
      .from('cnt_collections')
      .select('id')
      .eq('id', collectionId)
      .single();

    if (!existing) {
      return errors.notFound('Collection');
    }

    const collectionRepo = createCollectionRepository();
    await collectionRepo.delete(collectionId, user.id);

    logger.info('Collection deleted', {
      context: 'DELETE /api/collections/[collectionId]',
      metadata: { collectionId, userId: user.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete collection', {
      context: 'DELETE /api/collections/[collectionId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
