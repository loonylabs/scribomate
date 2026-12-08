/**
 * Series Delete Preview API
 *
 * GET /api/series/[seriesId]/delete-preview
 *
 * Returns a preview of what will be affected when deleting this series,
 * allowing the user to make informed decisions about cascade deletion.
 *
 * @since Cascade Delete Strategy Implementation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
import type { SeriesDeletePreview, RelatedEntity } from '@/types/delete-preview.types';

type RouteContext = {
  params: Promise<{ seriesId: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { seriesId } = await context.params;

    // 1. Get the series
    const { data: series, error: seriesError } = await supabase
      .from('cnt_series')
      .select('id, title, world_id')
      .eq('id', seriesId)
      .eq('user_id', user.id)
      .single();

    if (seriesError || !series) {
      return errors.notFound('Series');
    }

    // 2. Count episodes
    const { count: episodeCount } = await supabase
      .from('cnt_series_episodes')
      .select('*', { count: 'exact', head: true })
      .eq('series_id', seriesId);

    // 3. Get books linked to episodes
    const { data: episodes } = await supabase
      .from('cnt_series_episodes')
      .select('book_id')
      .eq('series_id', seriesId)
      .not('book_id', 'is', null);

    const bookIds = (episodes?.map((e) => e.book_id).filter((id): id is string => !!id)) || [];
    const linkedBooks: RelatedEntity[] = [];

    if (bookIds.length > 0) {
      const { data: books } = await supabase
        .from('cnt_books')
        .select('id, title')
        .in('id', bookIds);

      if (books) {
        for (const book of books) {
          // Get section count for each book
          const { count: sectionCount } = await supabase
            .from('cnt_book_sections')
            .select('*', { count: 'exact', head: true })
            .eq('book_id', book.id);

          linkedBooks.push({
            id: book.id,
            title: book.title,
            description: `${sectionCount || 0} Sections`,
          });
        }
      }
    }

    // 4. Check if world becomes empty after series deletion
    let emptyWorld: SeriesDeletePreview['canDelete']['emptyWorld'] | undefined;
    if (series.world_id) {
      const { count: worldSeriesCount } = await supabase
        .from('cnt_series')
        .select('*', { count: 'exact', head: true })
        .eq('world_id', series.world_id);

      if (worldSeriesCount === 1) {
        // This is the only series in the world
        const { data: world } = await supabase
          .from('cnt_worlds')
          .select('id, name')
          .eq('id', series.world_id)
          .single();

        if (world) {
          emptyWorld = {
            id: world.id,
            title: world.name,
            remainingSeriesCount: 0,
            description: 'Wird leer nach Löschung',
          };
        }
      }
    }

    const preview: SeriesDeletePreview = {
      series: {
        id: series.id,
        title: series.title,
        worldId: series.world_id,
      },
      willDelete: {
        episodes: episodeCount || 0,
      },
      linkedBooks,
      canDelete: {
        books: linkedBooks,
        emptyWorld,
      },
    };

    logger.info('Series delete preview generated', {
      context: 'GET /api/series/[seriesId]/delete-preview',
      metadata: {
        seriesId,
        episodeCount: episodeCount || 0,
        linkedBooksCount: linkedBooks.length,
        hasEmptyWorld: !!emptyWorld,
      },
    });

    return successResponse({ preview });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to generate series delete preview', {
      context: 'GET /api/series/[seriesId]/delete-preview',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
