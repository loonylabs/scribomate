/**
 * EntityRepository for Next.js
 *
 * Handles persistence of entities in the cnt_entities table.
 * Entities are reusable world elements (characters, locations, etc.).
 *
 * @since Entity Schema Refactoring
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type { Entity, EntityType } from '@/types/ScribomateBookData';
import type { EntityImageData } from '@/shared/types/tti.character.types';

/**
 * Database row type for cnt_entities table
 */
interface EntityRow {
  id: string;
  user_id: string;
  world_id: string;
  entity_type: string;
  name: string;
  description: string | null;
  data: Json;
  image_data: Json | null;
  embedding?: number[] | null;
  embedding_updated_at?: string | null;
  tags: string[] | null;
  display_order: number;
  is_template: boolean;
  template_source_id: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Maps database row to Entity type
 */
function mapRowToEntity(row: EntityRow): Entity {
  return {
    id: row.id,
    worldId: row.world_id,
    entityType: row.entity_type as EntityType,
    name: row.name,
    description: row.description ?? undefined,
    data: row.data as Record<string, unknown>,
    imageData: row.image_data as EntityImageData | null,
    tags: row.tags ?? [],
    displayOrder: row.display_order,
    isTemplate: row.is_template,
    templateSourceId: row.template_source_id ?? undefined,
  };
}

/**
 * Input for creating an entity
 */
interface CreateEntityInput {
  userId: string;
  worldId: string;
  entityType: EntityType;
  name: string;
  description?: string;
  data?: Record<string, unknown>;
  tags?: string[];
  displayOrder?: number;
  isTemplate?: boolean;
  templateSourceId?: string;
}

export class EntityRepository {
  constructor(private readonly client?: RepositoryClient) {}
  // EGRESS OPTIMIZATION: Define explicit columns excluding embedding fields
  private static readonly ENTITY_COLUMNS = `
    id, user_id, world_id, entity_type, name, description, data, image_data,
    tags, display_order, is_template, template_source_id, created_at, updated_at
  `;

  /**
   * Create a new entity
   */
  async create(input: CreateEntityInput): Promise<Entity> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating entity', {
        context: 'EntityRepository.create',
        metadata: { worldId: input.worldId, entityType: input.entityType, name: input.name }
      });

      const { data, error } = await supabase.from('cnt_entities')
        .insert({
          user_id: input.userId,
          world_id: input.worldId,
          entity_type: input.entityType,
          name: input.name,
          description: input.description ?? null,
          data: (input.data ?? {}) as Json,
          tags: input.tags ?? [],
          display_order: input.displayOrder ?? 0,
          is_template: input.isTemplate ?? false,
          template_source_id: input.templateSourceId ?? null,
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('Entity created', {
        context: 'EntityRepository.create',
        metadata: { entityId: data.id, worldId: input.worldId, entityType: input.entityType }
      });

      return mapRowToEntity(data as EntityRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create entity', {
        context: 'EntityRepository.create',
        metadata: { worldId: input.worldId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load entity by ID
   */
  async loadById(id: string, userId: string): Promise<Entity | undefined> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_entities')
        .select(EntityRepository.ENTITY_COLUMNS)
        .eq('id', id)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return undefined;
        }
        throw error;
      }

      return mapRowToEntity(data as EntityRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load entity by ID', {
        context: 'EntityRepository.loadById',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all entities for a world
   */
  async loadByWorldId(worldId: string, userId: string): Promise<Entity[]> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_entities')
        .select(EntityRepository.ENTITY_COLUMNS)
        .eq('world_id', worldId)
        .eq('user_id', userId)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) throw error;

      return (data || []).map((row) => mapRowToEntity(row as EntityRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load entities by world ID', {
        context: 'EntityRepository.loadByWorldId',
        metadata: { worldId, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load entities by type for a world
   */
  async loadByType(worldId: string, userId: string, entityType: EntityType): Promise<Entity[]> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_entities')
        .select(EntityRepository.ENTITY_COLUMNS)
        .eq('world_id', worldId)
        .eq('user_id', userId)
        .eq('entity_type', entityType)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) throw error;

      return (data || []).map((row) => mapRowToEntity(row as EntityRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load entities by type', {
        context: 'EntityRepository.loadByType',
        metadata: { worldId, userId, entityType, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Update an entity
   */
  async update(id: string, userId: string, updates: Partial<Entity>): Promise<Entity> {
    const supabase = await resolveClient(this.client);

    try {
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (updates.name !== undefined) updateData.name = updates.name;
      if (updates.description !== undefined) updateData.description = updates.description;
      if (updates.data !== undefined) updateData.data = updates.data;
      if (updates.imageData !== undefined) updateData.image_data = updates.imageData as Json;
      if (updates.tags !== undefined) updateData.tags = updates.tags;
      if (updates.displayOrder !== undefined) updateData.display_order = updates.displayOrder;
      if (updates.isTemplate !== undefined) updateData.is_template = updates.isTemplate;

      const { data, error } = await supabase.from('cnt_entities')
        .update(updateData)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) throw error;

      logger.info('Entity updated', {
        context: 'EntityRepository.update',
        metadata: { entityId: id, userId }
      });

      return mapRowToEntity(data as EntityRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update entity', {
        context: 'EntityRepository.update',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete an entity
   * Note: Will cascade delete from cnt_book_entities
   */
  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting entity', {
        context: 'EntityRepository.delete',
        metadata: { id, userId }
      });

      const { error } = await supabase.from('cnt_entities')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('Entity deleted', {
        context: 'EntityRepository.delete',
        metadata: { entityId: id, userId }
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete entity', {
        context: 'EntityRepository.delete',
        metadata: { id, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete all entities for a world
   */
  async deleteByWorldId(worldId: string, userId: string): Promise<{ success: boolean; count: number }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting all entities for world', {
        context: 'EntityRepository.deleteByWorldId',
        metadata: { worldId, userId }
      });

      const { error, count } = await supabase.from('cnt_entities')
        .delete()
        .eq('world_id', worldId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('All entities deleted for world', {
        context: 'EntityRepository.deleteByWorldId',
        metadata: { worldId, userId, count }
      });

      return { success: true, count: count || 0 };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete entities for world', {
        context: 'EntityRepository.deleteByWorldId',
        metadata: { worldId, userId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Bulk create entities
   */
  async createMany(entities: CreateEntityInput[]): Promise<Entity[]> {
    if (entities.length === 0) return [];

    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating multiple entities', {
        context: 'EntityRepository.createMany',
        metadata: { count: entities.length }
      });

      const rows = entities.map((e) => ({
        user_id: e.userId,
        world_id: e.worldId,
        entity_type: e.entityType,
        name: e.name,
        description: e.description ?? null,
        data: (e.data ?? {}) as Json,
        tags: e.tags ?? [],
        display_order: e.displayOrder ?? 0,
        is_template: e.isTemplate ?? false,
        template_source_id: e.templateSourceId ?? null,
      }));

      const { data, error } = await supabase.from('cnt_entities')
        .insert(rows)
        .select();

      if (error) throw error;

      logger.info('Multiple entities created', {
        context: 'EntityRepository.createMany',
        metadata: { count: data.length }
      });

      return (data || []).map((row) => mapRowToEntity(row as EntityRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create multiple entities', {
        context: 'EntityRepository.createMany',
        metadata: { count: entities.length, error: errorMessage }
      });
      throw error;
    }
  }
}

// Factory function
export function createEntityRepository(client?: RepositoryClient): EntityRepository {
  return new EntityRepository(client);
}
