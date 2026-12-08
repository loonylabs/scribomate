/**
 * SeriesEpisodeRepository for Next.js
 *
 * Handles persistence of episodes in the cnt_series_episodes table.
 * Episodes are ideas or linked books within a series.
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type {
  SeriesEpisode,
  SeriesEpisodeRow,
  EpisodeStatus,
  EpisodeData,
} from '@/types/series.types';

/**
 * Maps database row to SeriesEpisode domain type
 */
function mapRowToEpisode(row: SeriesEpisodeRow): SeriesEpisode {
  return {
    id: row.id,
    seriesId: row.series_id,
    bookId: row.book_id,
    whiteboardSessionId: row.whiteboard_session_id,
    episodeNumber: row.episode_number,
    title: row.title,
    description: row.description ?? '',
    status: row.status as EpisodeStatus,
    episodeData: (row.episode_data || {}) as EpisodeData,
    displayOrder: row.display_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SeriesEpisodeRepository {
  constructor(private readonly client?: RepositoryClient) {}
  // EGRESS OPTIMIZATION: Explicit columns
  private static readonly EPISODE_COLUMNS = `
    id, series_id, book_id, whiteboard_session_id,
    episode_number, title, description, status,
    episode_data, display_order, created_at, updated_at
  `;

  /**
   * Create a new episode
   */
  async create(
    seriesId: string,
    title: string,
    options?: {
      description?: string;
      episodeNumber?: number;
      bookId?: string;
      whiteboardSessionId?: string;
      status?: string;
    }
  ): Promise<SeriesEpisode> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating episode', {
        context: 'SeriesEpisodeRepository.create',
        metadata: { seriesId, title },
      });

      const { data, error } = await supabase
        .from('cnt_series_episodes')
        .insert({
          series_id: seriesId,
          title,
          description: options?.description ?? '',
          ...(options?.episodeNumber !== undefined && { episode_number: options.episodeNumber }),
          ...(options?.bookId !== undefined && { book_id: options.bookId }),
          ...(options?.whiteboardSessionId !== undefined && { whiteboard_session_id: options.whiteboardSessionId }),
          ...(options?.status !== undefined && { status: options.status }),
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('Episode created', {
        context: 'SeriesEpisodeRepository.create',
        metadata: { episodeId: data.id, seriesId },
      });

      return mapRowToEpisode(data as SeriesEpisodeRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create episode', {
        context: 'SeriesEpisodeRepository.create',
        metadata: { seriesId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Load all episodes for a series
   */
  async loadBySeriesId(seriesId: string): Promise<SeriesEpisode[]> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('cnt_series_episodes')
        .select(SeriesEpisodeRepository.EPISODE_COLUMNS)
        .eq('series_id', seriesId)
        .order('display_order', { ascending: true })
        .order('episode_number', { ascending: true });

      if (error) throw error;

      return (data || []).map((row) => mapRowToEpisode(row as unknown as SeriesEpisodeRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load episodes by series ID', {
        context: 'SeriesEpisodeRepository.loadBySeriesId',
        metadata: { seriesId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Update an episode
   */
  async update(
    id: string,
    updates: {
      title?: string;
      description?: string;
      episodeNumber?: number;
      status?: string;
      bookId?: string | null;
      whiteboardSessionId?: string | null;
      displayOrder?: number;
      /** Episode-specific JSONB data (merged with existing) */
      episodeData?: Record<string, unknown>;
    }
  ): Promise<SeriesEpisode> {
    const supabase = await resolveClient(this.client);

    try {
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.title !== undefined) updateData.title = updates.title;
      if (updates.description !== undefined) updateData.description = updates.description;
      if (updates.episodeNumber !== undefined) updateData.episode_number = updates.episodeNumber;
      if (updates.status !== undefined) updateData.status = updates.status;
      if (updates.bookId !== undefined) updateData.book_id = updates.bookId;
      if (updates.whiteboardSessionId !== undefined) updateData.whiteboard_session_id = updates.whiteboardSessionId;
      if (updates.displayOrder !== undefined) updateData.display_order = updates.displayOrder;

      // Merge episodeData with existing data (shallow merge)
      if (updates.episodeData !== undefined) {
        // Note: episode_data column exists but may not be in auto-generated types
        const { data: existing, error: fetchError } = await supabase
          .from('cnt_series_episodes')
          .select('episode_data')
          .eq('id', id)
          .single();

        if (fetchError) throw fetchError;

        // Cast to access episode_data (column exists in DB, types may lag)
        const existingData = (existing as { episode_data?: Record<string, unknown> } | null)?.episode_data || {};
        updateData.episode_data = {
          ...existingData,
          ...updates.episodeData,
        };
      }

      const { data, error } = await supabase
        .from('cnt_series_episodes')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      logger.info('Episode updated', {
        context: 'SeriesEpisodeRepository.update',
        metadata: { episodeId: id },
      });

      return mapRowToEpisode(data as SeriesEpisodeRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update episode', {
        context: 'SeriesEpisodeRepository.update',
        metadata: { id, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Delete an episode
   */
  async delete(id: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting episode', {
        context: 'SeriesEpisodeRepository.delete',
        metadata: { id },
      });

      const { error } = await supabase
        .from('cnt_series_episodes')
        .delete()
        .eq('id', id);

      if (error) throw error;

      logger.info('Episode deleted', {
        context: 'SeriesEpisodeRepository.delete',
        metadata: { episodeId: id },
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete episode', {
        context: 'SeriesEpisodeRepository.delete',
        metadata: { id, error: errorMessage },
      });
      throw error;
    }
  }
}

// Factory function
export function createSeriesEpisodeRepository(client?: RepositoryClient): SeriesEpisodeRepository {
  return new SeriesEpisodeRepository(client);
}
