/**
 * Worlds API
 *
 * GET /api/worlds - List all worlds for authenticated user
 * POST /api/worlds - Create a new world
 *
 * @since Entity Schema Refactoring
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createWorldRepository } from '@/repositories/world.repository';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const worldRepo = createWorldRepository();
    const worlds = await worldRepo.loadByUserIdWithCounts(user.id);

    return NextResponse.json({ success: true, worlds });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load worlds', {
      context: 'GET /api/worlds',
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
    const { name } = body;

    const worldRepo = createWorldRepository();
    const world = await worldRepo.create(user.id, name);

    logger.info('World created', {
      context: 'POST /api/worlds',
      metadata: { worldId: world.id, userId: user.id },
    });

    return NextResponse.json({ success: true, world }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create world', {
      context: 'POST /api/worlds',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
