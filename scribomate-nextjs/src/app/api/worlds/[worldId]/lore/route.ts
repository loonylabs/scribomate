/**
 * WorldLore API Route
 *
 * GET /api/worlds/[worldId]/lore - Get WorldLore for a world
 * PUT /api/worlds/[worldId]/lore - Update WorldLore for a world
 *
 * @since WorldLore Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWorldRepository } from '@/repositories/world.repository';
import type { WorldLore } from '@/types/world-lore.types';
import { isWorldLore } from '@/types/world-lore.types';

interface RouteParams {
  params: Promise<{ worldId: string }>;
}

/**
 * GET /api/worlds/[worldId]/lore
 * Returns the WorldLore for a specific world
 */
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
    const worldLore = await worldRepo.loadWorldLore(worldId, user.id);

    // Return null if no WorldLore exists yet (not an error)
    return NextResponse.json({
      success: true,
      worldLore: worldLore,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load WorldLore', {
      context: 'GET /api/worlds/[worldId]/lore',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

/**
 * PUT /api/worlds/[worldId]/lore
 * Updates the WorldLore for a specific world
 */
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
    const { worldLore } = body;

    // Validate WorldLore structure
    if (!worldLore || !isWorldLore(worldLore)) {
      return errors.validation('Invalid WorldLore structure');
    }

    const worldRepo = createWorldRepository();
    const savedWorldLore = await worldRepo.saveWorldLore(worldId, user.id, worldLore as WorldLore);

    logger.info('WorldLore updated', {
      context: 'PUT /api/worlds/[worldId]/lore',
      metadata: { worldId, userId: user.id },
    });

    return NextResponse.json({
      success: true,
      worldLore: savedWorldLore,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update WorldLore', {
      context: 'PUT /api/worlds/[worldId]/lore',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
