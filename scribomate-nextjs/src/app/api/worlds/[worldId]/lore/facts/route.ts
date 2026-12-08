/**
 * World Lore Facts API
 *
 * POST /api/worlds/[worldId]/lore/facts - Merge new facts into WorldLore
 *
 * Used by Section Creator to add discovered facts after each section is completed.
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validationError } from '@/lib/api';
import { createWorldLoreRepository } from '@/repositories/world-lore.repository';
import type { LoreFact } from '@/types/world-lore.types';

interface RouteParams {
  params: Promise<{ worldId: string }>;
}

/**
 * POST /api/worlds/[worldId]/lore/facts
 * Merge new facts into WorldLore
 */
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
    const { facts } = body as { facts: LoreFact[] };

    // Validate facts array
    if (!facts || !Array.isArray(facts) || facts.length === 0) {
      return validationError('Facts array is required and cannot be empty');
    }

    const worldLoreRepo = createWorldLoreRepository();
    await worldLoreRepo.mergeFacts(worldId, user.id, facts);

    logger.info('Lore facts merged', {
      context: 'POST /api/worlds/[worldId]/lore/facts',
      metadata: {
        worldId,
        userId: user.id,
        factsCount: facts.length,
      },
    });

    return NextResponse.json({ success: true, mergedCount: facts.length });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to merge lore facts', {
      context: 'POST /api/worlds/[worldId]/lore/facts',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
