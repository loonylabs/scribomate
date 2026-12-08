/**
 * Collections API
 *
 * GET /api/collections - List all collections with item counts for authenticated user
 * POST /api/collections - Create a new collection
 *
 * @since Plot Management - Collection System
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { createCollectionRepository } from '@/repositories/collection.repository';
import { createCollectionSchema } from '@/lib/api/schemas/collection.schemas';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const collectionRepo = createCollectionRepository();
    const collections = await collectionRepo.loadByUserId(user.id);

    return NextResponse.json({ success: true, collections });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load collections', {
      context: 'GET /api/collections',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const validation = validateBody(body, createCollectionSchema);
    if (!validation.success) return validation.response;

    const { title, description, collectionType } = validation.data;

    const collectionRepo = createCollectionRepository();
    const collection = await collectionRepo.create(user.id, title, {
      description,
      collectionType,
    });

    logger.info('Collection created', {
      context: 'POST /api/collections',
      metadata: { collectionId: collection.id, userId: user.id },
    });

    return NextResponse.json({ success: true, collection }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create collection', {
      context: 'POST /api/collections',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
