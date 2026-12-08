/**
 * SeriesRepository for Next.js
 *
 * Handles persistence of series in the cnt_series table.
 * A series groups books within a world and stores shared entity data.
 *
 * @since BS01 - Series Schema & CRUD Foundation
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type {
  Series,
  SeriesData,
  SeriesRow,
  SeriesStatus,
} from '@/types/series.types';

/**
 * Maps database row to Series domain type
 */
function mapRowToSeries(row: SeriesRow): Series {
  return {
    id: row.id,
    userId: row.user_id,
    worldId: row.world_id,
    title: row.title,
    description: row.description ?? '',
    status: row.status as SeriesStatus,
    seriesData: (row.series_data ?? {}) as SeriesData,
    displayOrder: row.display_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SeriesRepository {
  constructor(private readonly client?: RepositoryClient) {}
  // EGRESS OPTIMIZATION: Explicit columns
  private static readonly SERIES_COLUMNS = `
    id, user_id, world_id, title, description, status,
    series_data, display_order, created_at, updated_at
  `;

  /**
   * Create a new series
   */
  async create(
    userId: string,
    worldId: string,
    title: string,
    options?: { description?: string; seriesData?: Record<string, unknown> }
  ): Promise<Series> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating series', {
        context: 'SeriesRepository.create',
        metadata: { userId, worldId, title },
      });

      const { data, error } = await supabase
        .from('cnt_series')
        .insert({
          user_id: userId,
          world_id: worldId,
          title,
          description: options?.description ?? '',
          series_data: (options?.seriesData ?? {}) as unknown as Json,
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('Series created', {
        context: 'SeriesRepository.create',
        metadata: { seriesId: data.id, userId },
      });

      return mapRowToSeries(data as SeriesRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create series', {
        context: 'SeriesRepository.create',
        metadata: { userId, worldId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Load series by ID
   */
  async loadById(id: string, userId: string): Promise<Series | undefined> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('cnt_series')
        .select(SeriesRepository.SERIES_COLUMNS)
        .eq('id', id)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return undefined;
        }
        throw error;
      }

      return mapRowToSeries(data as SeriesRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load series by ID', {
        context: 'SeriesRepository.loadById',
        metadata: { id, userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Load all series for a user
   */
  async loadByUserId(userId: string): Promise<Series[]> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('cnt_series')
        .select(SeriesRepository.SERIES_COLUMNS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((row) => mapRowToSeries(row as SeriesRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load series by user ID', {
        context: 'SeriesRepository.loadByUserId',
        metadata: { userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Load all series for a specific world
   */
  async loadByWorldId(worldId: string, userId: string): Promise<Series[]> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('cnt_series')
        .select(SeriesRepository.SERIES_COLUMNS)
        .eq('world_id', worldId)
        .eq('user_id', userId)
        .order('display_order', { ascending: true });

      if (error) throw error;

      return (data || []).map((row) => mapRowToSeries(row as SeriesRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load series by world ID', {
        context: 'SeriesRepository.loadByWorldId',
        metadata: { worldId, userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Update a series
   */
  async update(
    id: string,
    userId: string,
    updates: {
      title?: string;
      description?: string;
      status?: string;
      seriesData?: Record<string, unknown>;
      displayOrder?: number;
    }
  ): Promise<Series> {
    const supabase = await resolveClient(this.client);

    try {
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.title !== undefined) updateData.title = updates.title;
      if (updates.description !== undefined) updateData.description = updates.description;
      if (updates.status !== undefined) updateData.status = updates.status;
      if (updates.seriesData !== undefined) updateData.series_data = updates.seriesData as unknown as Json;
      if (updates.displayOrder !== undefined) updateData.display_order = updates.displayOrder;

      const { data, error } = await supabase
        .from('cnt_series')
        .update(updateData)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) throw error;

      logger.info('Series updated', {
        context: 'SeriesRepository.update',
        metadata: { seriesId: id, userId },
      });

      return mapRowToSeries(data as SeriesRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update series', {
        context: 'SeriesRepository.update',
        metadata: { id, userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Delete a series (episodes cascade via DB)
   */
  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting series', {
        context: 'SeriesRepository.delete',
        metadata: { id, userId },
      });

      const { error } = await supabase
        .from('cnt_series')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('Series deleted', {
        context: 'SeriesRepository.delete',
        metadata: { seriesId: id, userId },
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete series', {
        context: 'SeriesRepository.delete',
        metadata: { id, userId, error: errorMessage },
      });
      throw error;
    }
  }
}

// Factory function
export function createSeriesRepository(client?: RepositoryClient): SeriesRepository {
  return new SeriesRepository(client);
}
