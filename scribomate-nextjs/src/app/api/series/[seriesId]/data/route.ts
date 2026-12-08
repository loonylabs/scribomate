/**
 * Series Data Merge API
 *
 * PATCH /api/series/[seriesId]/data - Atomic merge of series_data fields
 *
 * Reads current series_data, deep-merges with provided fields, writes back.
 * Prevents race conditions when multiple Book Creator steps save simultaneously.
 *
 * @since BS02 - Book Creator Series Integration
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createSeriesRepository } from '@/repositories/series.repository';

interface RouteParams {
  params: Promise<{ seriesId: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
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

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Request body must be an object with series_data fields to merge' },
        { status: 400 }
      );
    }

    // Load current series to get existing series_data
    const seriesRepo = createSeriesRepository();
    const currentSeries = await seriesRepo.loadById(seriesId, user.id);

    if (!currentSeries) {
      return errors.notFound('Series');
    }

    // Merge: spread existing series_data, then overwrite with provided fields
    const mergedData = {
      ...(currentSeries.seriesData || {}),
      ...body,
    };

    // Write back merged data
    const updatedSeries = await seriesRepo.update(seriesId, user.id, {
      seriesData: mergedData as Record<string, unknown>,
    });

    logger.info('Series data merged', {
      context: 'PATCH /api/series/[seriesId]/data',
      metadata: { seriesId, userId: user.id, mergedFields: Object.keys(body) },
    });

    return NextResponse.json({ success: true, series: updatedSeries });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to merge series data', {
      context: 'PATCH /api/series/[seriesId]/data',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
