/**
 * Series API
 *
 * GET /api/series - List all series for authenticated user
 * POST /api/series - Create a new series
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { gzippedJSON } from '@/lib/api/compressed-response';
import { createSeriesRepository } from '@/repositories/series.repository';
import { createSeriesSchema } from '@/lib/api/schemas/series.schemas';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const seriesRepo = createSeriesRepository();
    const series = await seriesRepo.loadByUserId(user.id);

    return gzippedJSON(request, { success: true, series });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load series', {
      context: 'GET /api/series',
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
    const validation = validateBody(body, createSeriesSchema);
    if (!validation.success) return validation.response;

    const { worldId, title, description, seriesData } = validation.data;

    const seriesRepo = createSeriesRepository();
    const series = await seriesRepo.create(user.id, worldId, title, {
      description,
      seriesData,
    });

    logger.info('Series created', {
      context: 'POST /api/series',
      metadata: { seriesId: series.id, userId: user.id },
    });

    return NextResponse.json({ success: true, series }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create series', {
      context: 'POST /api/series',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
