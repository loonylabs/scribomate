/**
 * Book Delete Preview API
 *
 * GET /api/books/[bookId]/delete-preview
 *
 * Returns a preview of what will be affected when deleting this book,
 * allowing the user to make informed decisions about cascade deletion.
 *
 * @since Cascade Delete Strategy Implementation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
import type { BookDeletePreview } from '@/types/delete-preview.types';

type RouteContext = {
  params: Promise<{ bookId: string }>;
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

    const { bookId } = await context.params;

    // 1. Get the book with series and world info
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id, title, series_id, world_id')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (bookError || !book) {
      return errors.notFound('Book');
    }

    // 2. Count sections
    const { count: sectionCount } = await supabase
      .from('cnt_book_sections')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', bookId);

    // 3. Count book-entity links
    const { count: bookEntityCount } = await supabase
      .from('cnt_book_entities')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', bookId);

    // 4. Count whiteboard sessions
    const { count: whiteboardCount } = await supabase
      .from('sess_whiteboard')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', bookId);

    // 5. Count export jobs
    const { count: exportJobCount } = await supabase
      .from('sys_jobs_export')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', bookId);

    // 6. Check for linked episode
    let linkedEpisode: BookDeletePreview['canDelete']['episode'] | undefined;
    if (book.series_id) {
      const { data: episode } = await supabase
        .from('cnt_series_episodes')
        .select('id, title, series_id')
        .eq('book_id', bookId)
        .single();

      if (episode) {
        // Get series title
        const { data: series } = await supabase
          .from('cnt_series')
          .select('title')
          .eq('id', episode.series_id)
          .single();

        linkedEpisode = {
          id: episode.id,
          title: episode.title,
          seriesId: episode.series_id,
          seriesTitle: series?.title || 'Unknown Series',
          description: 'Wird zur "Idee" ohne Buch',
        };
      }
    }

    // 7. Check if series becomes empty after deletion
    let emptySeries: BookDeletePreview['canDelete']['emptySeries'] | undefined;
    if (book.series_id) {
      const { count: seriesBooksCount } = await supabase
        .from('cnt_books')
        .select('*', { count: 'exact', head: true })
        .eq('series_id', book.series_id);

      if (seriesBooksCount === 1) {
        // This is the only book in the series
        const { data: series } = await supabase
          .from('cnt_series')
          .select('id, title, world_id')
          .eq('id', book.series_id)
          .single();

        if (series) {
          emptySeries = {
            id: series.id,
            title: series.title,
            worldId: series.world_id,
            remainingBooks: 0,
            description: 'Wird leer nach Löschung',
          };
        }
      }
    }

    // 8. Check if world becomes empty after series deletion
    let emptyWorld: BookDeletePreview['canDelete']['emptyWorld'] | undefined;
    if (emptySeries && book.world_id) {
      // Count remaining series in world
      const { count: worldSeriesCount } = await supabase
        .from('cnt_series')
        .select('*', { count: 'exact', head: true })
        .eq('world_id', book.world_id);

      // Count remaining books directly linked to world (not via series)
      const { count: worldBooksCount } = await supabase
        .from('cnt_books')
        .select('*', { count: 'exact', head: true })
        .eq('world_id', book.world_id)
        .neq('id', bookId);

      if (worldSeriesCount === 1 && worldBooksCount === 0) {
        // This series is the only one in the world and no other books
        const { data: world } = await supabase
          .from('cnt_worlds')
          .select('id, name')
          .eq('id', book.world_id)
          .single();

        if (world) {
          emptyWorld = {
            id: world.id,
            title: world.name,
            remainingSeriesCount: 0,
            remainingBooksCount: 0,
            description: 'Wird leer nach Löschung',
          };
        }
      }
    }

    const preview: BookDeletePreview = {
      book: {
        id: book.id,
        title: book.title,
      },
      willDelete: {
        sections: sectionCount || 0,
        bookEntities: bookEntityCount || 0,
        whiteboardSessions: whiteboardCount || 0,
        exportJobs: exportJobCount || 0,
        ttiImages: 0, // We don't have an easy way to count these
      },
      canDelete: {
        episode: linkedEpisode,
        emptySeries,
        emptyWorld,
      },
    };

    logger.info('Book delete preview generated', {
      context: 'GET /api/books/[bookId]/delete-preview',
      metadata: {
        bookId,
        hasEpisode: !!linkedEpisode,
        hasEmptySeries: !!emptySeries,
        hasEmptyWorld: !!emptyWorld,
      },
    });

    return successResponse({ preview });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to generate book delete preview', {
      context: 'GET /api/books/[bookId]/delete-preview',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
