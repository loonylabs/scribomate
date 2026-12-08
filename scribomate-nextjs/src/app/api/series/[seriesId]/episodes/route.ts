/**
 * Series Episodes API
 *
 * POST /api/series/[seriesId]/episodes - Create a new episode
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { createSeriesRepository } from '@/repositories/series.repository';
import { createSeriesEpisodeRepository } from '@/repositories/series-episode.repository';
import { createEpisodeSchema } from '@/lib/api/schemas/series.schemas';

interface RouteParams {
  params: Promise<{ seriesId: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Verify series ownership
    const seriesRepo = createSeriesRepository();
    const series = await seriesRepo.loadById(seriesId, user.id);
    if (!series) {
      return errors.notFound('Series');
    }

    const body = await request.json();
    const validation = validateBody(body, createEpisodeSchema);
    if (!validation.success) return validation.response;

    const { title, description, episodeNumber, bookId } = validation.data;

    const episodeRepo = createSeriesEpisodeRepository();
    const episode = await episodeRepo.create(seriesId, title, {
      description,
      episodeNumber,
      bookId,
    });

    logger.info('Episode created', {
      context: 'POST /api/series/[seriesId]/episodes',
      metadata: { episodeId: episode.id, seriesId, userId: user.id },
    });

    return NextResponse.json({ success: true, episode }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create episode', {
      context: 'POST /api/series/[seriesId]/episodes',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
