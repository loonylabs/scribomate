/**
 * World Delete Preview API
 *
 * GET /api/worlds/[worldId]/delete-preview
 *
 * Returns a preview of what will be affected when deleting this world,
 * allowing the user to make informed decisions about cascade deletion.
 *
 * @since Cascade Delete Strategy Implementation
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
import type { WorldDeletePreview, RelatedEntity } from '@/types/delete-preview.types';

type RouteContext = {
  params: Promise<{ worldId: string }>;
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

    const { worldId } = await context.params;

    // 1. Get the world
    const { data: world, error: worldError } = await supabase
      .from('cnt_worlds')
      .select('id, name')
      .eq('id', worldId)
      .eq('user_id', user.id)
      .single();

    if (worldError || !world) {
      return errors.notFound('World');
    }

    // 2. Count series
    const { count: seriesCount } = await supabase
      .from('cnt_series')
      .select('*', { count: 'exact', head: true })
      .eq('world_id', worldId);

    // 3. Count episodes (via series)
    const { data: seriesIds } = await supabase
      .from('cnt_series')
      .select('id')
      .eq('world_id', worldId);

    let episodeCount = 0;
    if (seriesIds && seriesIds.length > 0) {
      const { count } = await supabase
        .from('cnt_series_episodes')
        .select('*', { count: 'exact', head: true })
        .in('series_id', seriesIds.map((s) => s.id));
      episodeCount = count || 0;
    }

    // 4. Count entities
    const { count: entityCount } = await supabase
      .from('cnt_entities')
      .select('*', { count: 'exact', head: true })
      .eq('world_id', worldId);

    // 5. Get books with this world_id
    const { data: worldBooks } = await supabase
      .from('cnt_books')
      .select('id, title')
      .eq('world_id', worldId);

    const linkedBooks: RelatedEntity[] = [];
    if (worldBooks) {
      for (const book of worldBooks) {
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

    const preview: WorldDeletePreview = {
      world: {
        id: world.id,
        name: world.name,
      },
      willDelete: {
        series: seriesCount || 0,
        episodes: episodeCount,
        entities: entityCount || 0,
      },
      linkedBooks,
      canDelete: {
        books: linkedBooks,
      },
    };

    logger.info('World delete preview generated', {
      context: 'GET /api/worlds/[worldId]/delete-preview',
      metadata: {
        worldId,
        seriesCount: seriesCount || 0,
        episodeCount,
        entityCount: entityCount || 0,
        linkedBooksCount: linkedBooks.length,
      },
    });

    return successResponse({ preview });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to generate world delete preview', {
      context: 'GET /api/worlds/[worldId]/delete-preview',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
