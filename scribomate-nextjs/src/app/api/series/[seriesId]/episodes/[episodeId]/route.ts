/**
 * Series Episode by ID API
 *
 * PUT /api/series/[seriesId]/episodes/[episodeId] - Update an episode
 * DELETE /api/series/[seriesId]/episodes/[episodeId] - Delete an episode
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { createSeriesRepository } from '@/repositories/series.repository';
import { createSeriesEpisodeRepository } from '@/repositories/series-episode.repository';
import { updateEpisodeSchema } from '@/lib/api/schemas/series.schemas';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

interface RouteParams {
  params: Promise<{ seriesId: string; episodeId: string }>;
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId, episodeId } = await params;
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
    const validation = validateBody(body, updateEpisodeSchema);
    if (!validation.success) return validation.response;

    const { title, description, episodeNumber, status, bookId, whiteboardSessionId, displayOrder, episodeData } =
      validation.data;

    const episodeRepo = createSeriesEpisodeRepository();
    const episode = await episodeRepo.update(episodeId, {
      title,
      description,
      episodeNumber,
      status,
      bookId,
      whiteboardSessionId,
      displayOrder,
      episodeData,
    });

    logger.info('Episode updated', {
      context: 'PUT /api/series/[seriesId]/episodes/[episodeId]',
      metadata: { episodeId, seriesId, userId: user.id },
    });

    return NextResponse.json({ success: true, episode });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update episode', {
      context: 'PUT /api/series/[seriesId]/episodes/[episodeId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId, episodeId } = await params;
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

    // Parse cascade options from request body (if provided)
    let cascadeOptions;
    try {
      const body = await request.json();
      cascadeOptions = body.cascadeOptions;
    } catch {
      // No body or invalid JSON - use default behavior
    }

    // Use EntityCascadeService for cascade delete with options
    const result = await EntityCascadeService.deleteEpisode(episodeId, seriesId, user.id, cascadeOptions);

    if (!result.success) {
      logger.error('Failed to delete episode (cascade)', {
        context: 'DELETE /api/series/[seriesId]/episodes/[episodeId]',
        metadata: { episodeId, seriesId, userId: user.id, errors: result.errors },
      });
      return errors.internal('Failed to delete episode');
    }

    logger.info('Episode deleted with cascade', {
      context: 'DELETE /api/series/[seriesId]/episodes/[episodeId]',
      metadata: { episodeId, seriesId, userId: user.id, deleted: result.deleted },
    });

    return NextResponse.json({ success: true, deleted: result.deleted });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete episode', {
      context: 'DELETE /api/series/[seriesId]/episodes/[episodeId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
