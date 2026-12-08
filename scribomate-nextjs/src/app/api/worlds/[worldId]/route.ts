/**
 * World by ID API
 *
 * GET /api/worlds/[worldId] - Get a specific world
 * PUT /api/worlds/[worldId] - Update a world
 * DELETE /api/worlds/[worldId] - Delete a world
 *
 * @since Entity Schema Refactoring
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWorldRepository } from '@/repositories/world.repository';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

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

    const worldRepo = createWorldRepository();
    const world = await worldRepo.loadById(worldId, user.id);

    if (!world) {
      return errors.notFound('World');
    }

    return NextResponse.json({ success: true, world });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load world', {
      context: 'GET /api/worlds/[worldId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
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
    const { name, description, defaultGenre, defaultTone, tags } = body;

    const worldRepo = createWorldRepository();
    const world = await worldRepo.update(worldId, user.id, {
      name,
      description,
      defaultGenre,
      defaultTone,
      tags,
    });

    logger.info('World updated', {
      context: 'PUT /api/worlds/[worldId]',
      metadata: { worldId, userId: user.id },
    });

    return NextResponse.json({ success: true, world });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update world', {
      context: 'PUT /api/worlds/[worldId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { worldId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Verify world exists and belongs to user (RLS-scoped)
    const { data: existing } = await supabase
      .from('cnt_worlds')
      .select('id')
      .eq('id', worldId)
      .single();

    if (!existing) {
      return errors.notFound('World');
    }

    // Parse cascade options from request body (if provided)
    let cascadeOptions;
    try {
      const body = await request.json();
      cascadeOptions = body.cascadeOptions;
    } catch {
      // No body or invalid JSON - use default behavior
    }

    // Use EntityCascadeService for cascade delete with options
    const result = await EntityCascadeService.deleteWorld(worldId, user.id, cascadeOptions);

    if (!result.success) {
      logger.error('Failed to delete world (cascade)', {
        context: 'DELETE /api/worlds/[worldId]',
        metadata: { worldId, userId: user.id, errors: result.errors },
      });
      return errors.internal('Failed to delete world');
    }

    logger.info('World cascade deleted', {
      context: 'DELETE /api/worlds/[worldId]',
      metadata: { worldId, userId: user.id, deleted: result.deleted },
    });

    return NextResponse.json({ success: true, deleted: result.deleted });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete world', {
      context: 'DELETE /api/worlds/[worldId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
