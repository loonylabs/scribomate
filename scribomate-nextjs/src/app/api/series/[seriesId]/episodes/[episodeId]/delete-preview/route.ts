/**
 * Episode Delete Preview API
 *
 * GET /api/series/[seriesId]/episodes/[episodeId]/delete-preview
 *
 * Returns a preview of what will be affected when deleting this episode,
 * allowing the user to make informed decisions about cascade deletion.
 *
 * @since Cascade Delete Strategy Implementation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
import type { EpisodeDeletePreview } from '@/types/delete-preview.types';

type RouteContext = {
  params: Promise<{ seriesId: string; episodeId: string }>;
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

    const { seriesId, episodeId } = await context.params;

    // 1. Verify series ownership
    const { data: series, error: seriesError } = await supabase
      .from('cnt_series')
      .select('id, title')
      .eq('id', seriesId)
      .eq('user_id', user.id)
      .single();

    if (seriesError || !series) {
      return errors.notFound('Series');
    }

    // 2. Get the episode
    const { data: episode, error: episodeError } = await supabase
      .from('cnt_series_episodes')
      .select('id, title, book_id')
      .eq('id', episodeId)
      .eq('series_id', seriesId)
      .single();

    if (episodeError || !episode) {
      return errors.notFound('Episode');
    }

    // 3. Get linked book info if exists
    let linkedBook: EpisodeDeletePreview['canDelete']['book'] | undefined;
    if (episode.book_id) {
      const { data: book } = await supabase
        .from('cnt_books')
        .select('id, title')
        .eq('id', episode.book_id)
        .single();

      if (book) {
        // Get section count and word count
        const { data: sections } = await supabase
          .from('cnt_book_sections')
          .select('word_count')
          .eq('book_id', book.id);

        const sectionCount = sections?.length || 0;
        const wordCount = sections?.reduce((sum, s) => sum + (s.word_count || 0), 0) || 0;

        linkedBook = {
          id: book.id,
          title: book.title,
          sectionCount,
          wordCount,
          description: `${sectionCount} Sections, ${wordCount} Wörter`,
        };
      }
    }

    // 4. Check if series becomes empty after episode deletion
    let emptySeries: EpisodeDeletePreview['canDelete']['emptySeries'] | undefined;
    const { count: episodeCount } = await supabase
      .from('cnt_series_episodes')
      .select('*', { count: 'exact', head: true })
      .eq('series_id', seriesId);

    if (episodeCount === 1) {
      emptySeries = {
        id: series.id,
        title: series.title,
        description: 'Wird leer nach Löschung',
      };
    }

    const preview: EpisodeDeletePreview = {
      episode: {
        id: episode.id,
        title: episode.title,
        seriesId: series.id,
        seriesTitle: series.title,
      },
      willDelete: {},
      canDelete: {
        book: linkedBook,
        emptySeries,
      },
    };

    logger.info('Episode delete preview generated', {
      context: 'GET /api/series/[seriesId]/episodes/[episodeId]/delete-preview',
      metadata: {
        seriesId,
        episodeId,
        hasLinkedBook: !!linkedBook,
        hasEmptySeries: !!emptySeries,
      },
    });

    return successResponse({ preview });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to generate episode delete preview', {
      context: 'GET /api/series/[seriesId]/episodes/[episodeId]/delete-preview',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
