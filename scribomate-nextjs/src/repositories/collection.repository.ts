/**
 * CollectionRepository for Next.js
 *
 * Handles persistence of collections in the cnt_collections table.
 * Collections provide lightweight many-to-many book grouping.
 *
 * @since Plot Management - Collection System
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type {
  Collection,
  CollectionWithItemCount,
  CollectionRow,
  CollectionType,
} from '@/types/collection.types';

function mapRowToCollection(row: CollectionRow): Collection {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description ?? '',
    collectionType: row.collection_type as CollectionType,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class CollectionRepository {
  constructor(private readonly client?: RepositoryClient) {}

  private static readonly COLLECTION_COLUMNS = `
    id, user_id, title, description, collection_type, created_at, updated_at
  `;

  async create(
    userId: string,
    title: string,
    options?: { description?: string; collectionType?: CollectionType }
  ): Promise<Collection> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating collection', {
        context: 'CollectionRepository.create',
        metadata: { userId, title },
      });

      const { data, error } = await supabase
        .from('cnt_collections')
        .insert({
          user_id: userId,
          title,
          description: options?.description ?? '',
          collection_type: options?.collectionType ?? 'thematic',
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('Collection created', {
        context: 'CollectionRepository.create',
        metadata: { collectionId: data.id, userId },
      });

      return mapRowToCollection(data as CollectionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create collection', {
        context: 'CollectionRepository.create',
        metadata: { userId, error: errorMessage },
      });
      throw error;
    }
  }

  async loadById(id: string, userId: string): Promise<Collection | undefined> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('cnt_collections')
        .select(CollectionRepository.COLLECTION_COLUMNS)
        .eq('id', id)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') return undefined;
        throw error;
      }

      return mapRowToCollection(data as CollectionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load collection by ID', {
        context: 'CollectionRepository.loadById',
        metadata: { id, userId, error: errorMessage },
      });
      throw error;
    }
  }

  async loadByUserId(userId: string): Promise<CollectionWithItemCount[]> {
    const supabase = await resolveClient(this.client);

    try {
      // Fetch collections
      const { data: collections, error: collError } = await supabase
        .from('cnt_collections')
        .select(CollectionRepository.COLLECTION_COLUMNS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (collError) throw collError;
      if (!collections || collections.length === 0) return [];

      // Fetch item counts per collection
      const collectionIds = collections.map((c) => c.id);
      const { data: items, error: itemError } = await supabase
        .from('cnt_collection_items')
        .select('collection_id')
        .in('collection_id', collectionIds);

      if (itemError) throw itemError;

      // Count items per collection
      const countMap: Record<string, number> = {};
      for (const item of items || []) {
        const cid = (item as { collection_id: string }).collection_id;
        countMap[cid] = (countMap[cid] || 0) + 1;
      }

      return collections.map((row) => ({
        ...mapRowToCollection(row as CollectionRow),
        itemCount: countMap[row.id] || 0,
      }));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load collections by user ID', {
        context: 'CollectionRepository.loadByUserId',
        metadata: { userId, error: errorMessage },
      });
      throw error;
    }
  }

  async update(
    id: string,
    userId: string,
    updates: { title?: string; description?: string; collectionType?: CollectionType }
  ): Promise<Collection> {
    const supabase = await resolveClient(this.client);

    try {
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.title !== undefined) updateData.title = updates.title;
      if (updates.description !== undefined) updateData.description = updates.description;
      if (updates.collectionType !== undefined) updateData.collection_type = updates.collectionType;

      const { data, error } = await supabase
        .from('cnt_collections')
        .update(updateData)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) throw error;

      logger.info('Collection updated', {
        context: 'CollectionRepository.update',
        metadata: { collectionId: id, userId },
      });

      return mapRowToCollection(data as CollectionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update collection', {
        context: 'CollectionRepository.update',
        metadata: { id, userId, error: errorMessage },
      });
      throw error;
    }
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting collection', {
        context: 'CollectionRepository.delete',
        metadata: { id, userId },
      });

      const { error } = await supabase
        .from('cnt_collections')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('Collection deleted', {
        context: 'CollectionRepository.delete',
        metadata: { collectionId: id, userId },
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete collection', {
        context: 'CollectionRepository.delete',
        metadata: { id, userId, error: errorMessage },
      });
      throw error;
    }
  }
}

export function createCollectionRepository(client?: RepositoryClient): CollectionRepository {
  return new CollectionRepository(client);
}
