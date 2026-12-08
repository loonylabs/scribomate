/**
 * Individual Entity API
 *
 * GET /api/worlds/[worldId]/entities/[entityId] - Get a single entity
 * PUT /api/worlds/[worldId]/entities/[entityId] - Update an entity
 * DELETE /api/worlds/[worldId]/entities/[entityId] - Delete an entity
 *
 * @since Hook Migration to Database Contexts
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createEntityRepository } from '@/repositories/entity.repository';
import type { Entity } from '@/types/ScribomateBookData';
import { findJobByStoragePath, resolveJobImageFileId } from '@/lib/services/exports/exportJobLookup';

/**
 * Refresh image URLs for a single entity by looking up GDrive proxy URLs.
 */
async function refreshSingleEntityImageUrls(
  entity: Entity,
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<Entity> {
  const imageData = entity.imageData;
  if (!imageData?.images?.length) return entity;

  for (const image of imageData.images) {
    if (!image.storagePath || image.imageUrl) continue;

    const job = await findJobByStoragePath(supabase, image.storagePath, userId);
    if (job) {
      const fileId = resolveJobImageFileId(job);
      if (fileId) {
        // Bare GDrive fileId — `<GDriveImage src={…}>` resolves to blob.
        image.imageUrl = fileId;
      }
    }
  }

  return entity;
}

interface RouteParams {
  params: Promise<{ worldId: string; entityId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { worldId, entityId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const entityRepo = createEntityRepository();
    const entity = await entityRepo.loadById(entityId, user.id);

    if (!entity) {
      return errors.notFound('Entity');
    }

    // Verify entity belongs to the specified world
    if (entity.worldId !== worldId) {
      return errors.notFound('Entity');
    }

    // Refresh image URL if signedUrl is missing
    const entityWithFreshUrls = await refreshSingleEntityImageUrls(entity, supabase, user.id);

    return NextResponse.json({ success: true, entity: entityWithFreshUrls });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load entity', {
      context: 'GET /api/worlds/[worldId]/entities/[entityId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { worldId, entityId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const { name, description, data, imageData, tags, displayOrder } = body;

    const entityRepo = createEntityRepository();

    // Verify entity exists and belongs to user
    const existing = await entityRepo.loadById(entityId, user.id);
    if (!existing) {
      return errors.notFound('Entity');
    }

    // Verify entity belongs to the specified world
    if (existing.worldId !== worldId) {
      return errors.notFound('Entity');
    }

    const entity = await entityRepo.update(entityId, user.id, {
      name,
      description,
      data,
      imageData,
      tags,
      displayOrder,
    });

    logger.info('Entity updated', {
      context: 'PUT /api/worlds/[worldId]/entities/[entityId]',
      metadata: { entityId, worldId, userId: user.id },
    });

    return NextResponse.json({ success: true, entity });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update entity', {
      context: 'PUT /api/worlds/[worldId]/entities/[entityId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { worldId, entityId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const entityRepo = createEntityRepository();

    // Verify entity exists and belongs to user
    const existing = await entityRepo.loadById(entityId, user.id);
    if (!existing) {
      return errors.notFound('Entity');
    }

    // Verify entity belongs to the specified world
    if (existing.worldId !== worldId) {
      return errors.notFound('Entity');
    }

    await entityRepo.delete(entityId, user.id);

    logger.info('Entity deleted', {
      context: 'DELETE /api/worlds/[worldId]/entities/[entityId]',
      metadata: { entityId, worldId, userId: user.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete entity', {
      context: 'DELETE /api/worlds/[worldId]/entities/[entityId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
