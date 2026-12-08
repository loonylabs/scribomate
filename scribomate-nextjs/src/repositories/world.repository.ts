/**
 * WorldRepository for Next.js
 *
 * Handles persistence of worlds in the cnt_worlds table.
 * Every book belongs to a world (auto-created on book creation).
 *
 * @since Entity Schema Refactoring
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type { World, Genre } from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';
import { isWorldLore } from '@/types/world-lore.types';

/**
 * World with aggregated counts for the management view
 */
export interface WorldWithCounts extends World {
  bookCount: number;
  entityCount: number;
}

/**
 * Database row type for cnt_worlds table
 */
interface WorldRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  default_genre: Json | null;
  default_tone: 'dark' | 'light' | 'humorous' | 'dramatic' | 'neutral' | null;
  cover_image_url: string | null;
  tags: string[] | null;
  embedding?: number[] | null;
  embedding_updated_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Maps database row to World type
 */
function mapRowToWorld(row: WorldRow): World {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    defaultGenre: (row.default_genre ?? undefined) as Genre | undefined,
    defaultTone: row.default_tone ?? undefined,
    coverImageUrl: row.cover_image_url ?? undefined,
    tags: row.tags ?? [],
  };
}

export class WorldRepository {
  constructor(private readonly client?: RepositoryClient) {}
  // EGRESS OPTIMIZATION: Define explicit columns excluding embedding fields
  private static readonly WORLD_COLUMNS = `
    id, user_id, name, description, default_genre, default_tone,
    cover_image_url, tags, created_at, updated_at
  `;

  /**
   * Create a new world
   */
  async create(userId: string, name?: string, options?: {
    description?: string;
    defaultGenre?: Genre;
  }): Promise<World> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating world', {
        context: 'WorldRepository.create',
        metadata: { userId, name }
      });

      const { data, error } = await supabase.from('cnt_worlds')
        .insert({
          user_id: userId,
          name: name ?? 'Untitled World',
          ...(options?.description ? { description: options.description } : {}),
          ...(options?.defaultGenre ? { default_genre: options.defaultGenre as unknown as Json } : {}),
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('World created', {
        context: 'WorldRepository.create',
        metadata: { worldId: data.id, userId }
      });

      return mapRowToWorld(data as WorldRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create world', {
        context: 'WorldRepository.create',
        metadata: { userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load world by ID
   */
  async loadById(id: string, userId: string): Promise<World | undefined> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_worlds')
        .select(WorldRepository.WORLD_COLUMNS)
        .eq('id', id)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return undefined;
        }
        throw error;
      }

      return mapRowToWorld(data as WorldRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load world by ID', {
        context: 'WorldRepository.loadById',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all worlds for a user
   */
  async loadByUserId(userId: string): Promise<World[]> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_worlds')
        .select(WorldRepository.WORLD_COLUMNS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((row) => mapRowToWorld(row as WorldRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load worlds by user ID', {
        context: 'WorldRepository.loadByUserId',
        metadata: { userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all worlds for a user with book and entity counts
   */
  async loadByUserIdWithCounts(userId: string): Promise<WorldWithCounts[]> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase.from('cnt_worlds')
        .select(`
          ${WorldRepository.WORLD_COLUMNS},
          cnt_books(count),
          cnt_entities(count)
        `)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((row) => {
        const r = row as unknown as WorldRow & { cnt_books: { count: number }[]; cnt_entities: { count: number }[] };
        return {
          ...mapRowToWorld(r),
          bookCount: r.cnt_books?.[0]?.count ?? 0,
          entityCount: r.cnt_entities?.[0]?.count ?? 0,
        };
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load worlds with counts', {
        context: 'WorldRepository.loadByUserIdWithCounts',
        metadata: { userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete a world and all associated books (cascade).
   * Books are deleted first (which cascades to their sections, etc.), then the world itself.
   */
  async deleteWithCascade(id: string, userId: string): Promise<{ success: boolean; deletedBookCount: number }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Cascade deleting world', {
        context: 'WorldRepository.deleteWithCascade',
        metadata: { id, userId }
      });

      // 1. Delete all books belonging to this world (DB cascades handle sections, etc.)
      const { data: deletedBooks, error: booksError } = await supabase.from('cnt_books')
        .delete()
        .eq('world_id', id)
        .eq('user_id', userId)
        .select('id');

      if (booksError) throw booksError;

      const deletedBookCount = deletedBooks?.length ?? 0;

      // 2. Delete the world itself (DB cascades handle cnt_entities)
      const { error: worldError } = await supabase.from('cnt_worlds')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      if (worldError) throw worldError;

      logger.info('World cascade deleted', {
        context: 'WorldRepository.deleteWithCascade',
        metadata: { worldId: id, userId, deletedBookCount }
      });

      return { success: true, deletedBookCount };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to cascade delete world', {
        context: 'WorldRepository.deleteWithCascade',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Update a world
   */
  async update(id: string, userId: string, updates: Partial<World>): Promise<World> {
    const supabase = await resolveClient(this.client);

    try {
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.name !== undefined) updateData.name = updates.name;
      if (updates.description !== undefined) updateData.description = updates.description;
      if (updates.defaultGenre !== undefined) updateData.default_genre = updates.defaultGenre;
      if (updates.defaultTone !== undefined) updateData.default_tone = updates.defaultTone;
      if (updates.coverImageUrl !== undefined) updateData.cover_image_url = updates.coverImageUrl;
      if (updates.tags !== undefined) updateData.tags = updates.tags;

      const { data, error } = await supabase.from('cnt_worlds')
        .update(updateData)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) throw error;

      logger.info('World updated', {
        context: 'WorldRepository.update',
        metadata: { worldId: id, userId }
      });

      return mapRowToWorld(data as WorldRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update world', {
        context: 'WorldRepository.update',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete a world
   * Note: Will fail if books still reference this world
   */
  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting world', {
        context: 'WorldRepository.delete',
        metadata: { id, userId }
      });

      const { error } = await supabase.from('cnt_worlds')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('World deleted', {
        context: 'WorldRepository.delete',
        metadata: { worldId: id, userId }
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete world', {
        context: 'WorldRepository.delete',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Check if a world has any books
   */
  async hasBooks(id: string, userId: string): Promise<boolean> {
    const supabase = await resolveClient(this.client);

    try {
      const { count, error } = await supabase.from('cnt_books')
        .select('id', { count: 'exact', head: true })
        .eq('world_id', id)
        .eq('user_id', userId);

      if (error) throw error;

      return (count || 0) > 0;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to check if world has books', {
        context: 'WorldRepository.hasBooks',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load WorldLore for a world
   * WorldLore is stored in cnt_worlds.world_data JSONB column
   */
  async loadWorldLore(id: string, userId: string): Promise<WorldLore | null> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase.from('cnt_worlds')
        .select('world_data')
        .eq('id', id)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null;
        }
        throw error;
      }

      // Validate that world_data is a valid WorldLore object
      const worldData = data?.world_data;
      if (!worldData || !isWorldLore(worldData)) {
        return null;
      }

      return worldData as WorldLore;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load WorldLore', {
        context: 'WorldRepository.loadWorldLore',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Save WorldLore for a world
   * Updates the cnt_worlds.world_data JSONB column
   */
  async saveWorldLore(id: string, userId: string, worldLore: WorldLore): Promise<WorldLore> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase.from('cnt_worlds')
        .update({
          world_data: worldLore as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('world_data')
        .single();

      if (error) throw error;

      logger.info('WorldLore saved', {
        context: 'WorldRepository.saveWorldLore',
        metadata: { worldId: id, userId }
      });

      return data.world_data as unknown as WorldLore;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to save WorldLore', {
        context: 'WorldRepository.saveWorldLore',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }
}

// Factory function
export function createWorldRepository(client?: RepositoryClient): WorldRepository {
  return new WorldRepository(client);
}
