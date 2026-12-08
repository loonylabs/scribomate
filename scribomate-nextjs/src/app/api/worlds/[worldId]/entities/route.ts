/**
 * World Entities API
 *
 * GET /api/worlds/[worldId]/entities - List all entities in a world
 * POST /api/worlds/[worldId]/entities - Create a new entity in a world
 *
 * @since Entity Schema Refactoring
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createEntityRepository } from '@/repositories/entity.repository';
import type { Entity, EntityType } from '@/types/ScribomateBookData';
import { findJobByStoragePath, resolveJobImageFileId } from '@/lib/services/exports/exportJobLookup';

/**
 * Refresh image URLs for entities by looking up GDrive proxy URLs.
 *
 * GDrive proxy URLs are permanent, so "refreshing" means resolving
 * the proxy URL from sys_jobs_export for entities whose imageUrl
 * might be stale or empty.
 */
async function refreshEntityImageUrls(
  entities: Entity[],
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<Entity[]> {
  for (const entity of entities) {
    const imageData = entity.imageData;
    if (!imageData?.images?.length) continue;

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
  }

  return entities;
}

interface RouteParams {
  params: Promise<{ worldId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { worldId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Optional filter by entity type
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get('type') as EntityType | null;

    const entityRepo = createEntityRepository();

    let entities;
    if (entityType) {
      entities = await entityRepo.loadByType(worldId, user.id, entityType);
    } else {
      entities = await entityRepo.loadByWorldId(worldId, user.id);
    }

    // Refresh image URLs for entities with missing signedUrl
    const entitiesWithFreshUrls = await refreshEntityImageUrls(entities, supabase, user.id);

    return NextResponse.json({ success: true, entities: entitiesWithFreshUrls });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load entities', {
      context: 'GET /api/worlds/[worldId]/entities',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { worldId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const { entityType, name, description, data, tags, displayOrder } = body;

    if (!entityType || !name) {
      return errors.validation('entityType and name are required');
    }

    const validTypes: EntityType[] = ['character', 'location', 'faction', 'item', 'lore_rule', 'event'];
    if (!validTypes.includes(entityType)) {
      return errors.validation(`Invalid entityType. Must be one of: ${validTypes.join(', ')}`);
    }

    const entityRepo = createEntityRepository();
    const entity = await entityRepo.create({
      userId: user.id,
      worldId,
      entityType,
      name,
      description,
      data: data || {},
      tags: tags || [],
      displayOrder: displayOrder || 0,
    });

    logger.info('Entity created', {
      context: 'POST /api/worlds/[worldId]/entities',
      metadata: { entityId: entity.id, worldId, entityType, userId: user.id },
    });

    return NextResponse.json({ success: true, entity }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create entity', {
      context: 'POST /api/worlds/[worldId]/entities',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
