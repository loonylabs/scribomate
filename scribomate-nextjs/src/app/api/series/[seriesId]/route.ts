/**
 * Series by ID API
 *
 * GET /api/series/[seriesId] - Get a specific series with episodes
 * PUT /api/series/[seriesId] - Update a series
 * DELETE /api/series/[seriesId] - Delete a series (cascade episodes)
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { createSeriesRepository } from '@/repositories/series.repository';
import { createSeriesEpisodeRepository } from '@/repositories/series-episode.repository';
import { updateSeriesSchema } from '@/lib/api/schemas/series.schemas';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

interface RouteParams {
  params: Promise<{ seriesId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const seriesRepo = createSeriesRepository();
    const series = await seriesRepo.loadById(seriesId, user.id);

    if (!series) {
      return errors.notFound('Series');
    }

    // Also load episodes
    const episodeRepo = createSeriesEpisodeRepository();
    const episodes = await episodeRepo.loadBySeriesId(seriesId);

    return NextResponse.json({ success: true, series, episodes });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load series', {
      context: 'GET /api/series/[seriesId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const validation = validateBody(body, updateSeriesSchema);
    if (!validation.success) return validation.response;

    const { title, description, status, seriesData, displayOrder } = validation.data;

    const seriesRepo = createSeriesRepository();
    const series = await seriesRepo.update(seriesId, user.id, {
      title,
      description,
      status,
      seriesData,
      displayOrder,
    });

    logger.info('Series updated', {
      context: 'PUT /api/series/[seriesId]',
      metadata: { seriesId, userId: user.id },
    });

    return NextResponse.json({ success: true, series });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update series', {
      context: 'PUT /api/series/[seriesId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Verify series exists and belongs to user (RLS-scoped)
    const { data: existing } = await supabase
      .from('cnt_series')
      .select('id')
      .eq('id', seriesId)
      .single();

    if (!existing) {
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
    const result = await EntityCascadeService.deleteSeries(seriesId, user.id, cascadeOptions);

    if (!result.success) {
      logger.error('Failed to delete series (cascade)', {
        context: 'DELETE /api/series/[seriesId]',
        metadata: { seriesId, userId: user.id, errors: result.errors },
      });
      return errors.internal('Failed to delete series');
    }

    logger.info('Series deleted with cascade', {
      context: 'DELETE /api/series/[seriesId]',
      metadata: { seriesId, userId: user.id, deleted: result.deleted },
    });

    return NextResponse.json({ success: true, deleted: result.deleted });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete series', {
      context: 'DELETE /api/series/[seriesId]',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
