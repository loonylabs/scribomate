/**
 * BookEntityRepository for Next.js
 *
 * Handles persistence of book-entity links in the cnt_book_entities table.
 * This is the join table between books and entities with role and overrides.
 *
 * @since Entity Schema Refactoring
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type { BookEntity, Entity, EntityType } from '@/types/ScribomateBookData';

/**
 * Database row type for cnt_book_entities table
 */
interface BookEntityRow {
  id: string;
  book_id: string;
  entity_id: string;
  role: string | null;
  overrides: Json;
  notes: string | null;
  display_order: number | null;
  created_at: string;
}

/**
 * Extended type with entity data joined
 */
interface BookEntityWithEntity extends BookEntity {
  entity?: Entity;
}

/**
 * Maps database row to BookEntity type
 */
function mapRowToBookEntity(row: BookEntityRow): BookEntity {
  return {
    id: row.id,
    bookId: row.book_id,
    entityId: row.entity_id,
    role: row.role ?? undefined,
    overrides: (row.overrides || {}) as Record<string, unknown>,
    notes: row.notes ?? undefined,
    displayOrder: row.display_order ?? 0,
  };
}

/**
 * Input for creating a book-entity link
 */
interface CreateBookEntityInput {
  bookId: string;
  entityId: string;
  role?: string;
  overrides?: Record<string, unknown>;
  notes?: string;
  displayOrder?: number;
}

export class BookEntityRepository {
  constructor(private readonly client?: RepositoryClient) {}
  /**
   * Create a new book-entity link
   */
  async create(input: CreateBookEntityInput): Promise<BookEntity> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating book-entity link', {
        context: 'BookEntityRepository.create',
        metadata: { bookId: input.bookId, entityId: input.entityId, role: input.role }
      });

      const { data, error } = await supabase.from('cnt_book_entities')
        .insert({
          book_id: input.bookId,
          entity_id: input.entityId,
          role: input.role ?? null,
          overrides: (input.overrides ?? {}) as Json,
          notes: input.notes ?? null,
          display_order: input.displayOrder ?? 0,
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('Book-entity link created', {
        context: 'BookEntityRepository.create',
        metadata: { linkId: data.id, bookId: input.bookId, entityId: input.entityId }
      });

      return mapRowToBookEntity(data as unknown as BookEntityRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create book-entity link', {
        context: 'BookEntityRepository.create',
        metadata: { bookId: input.bookId, entityId: input.entityId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all entity links for a book
   */
  // EGRESS OPTIMIZATION: Define explicit columns
  private static readonly BOOK_ENTITY_COLUMNS = 'id, book_id, entity_id, role, overrides, notes, display_order, created_at';

  /**
   * Load all entity links for a book
   */
  async loadByBookId(bookId: string): Promise<BookEntity[]> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns
      const { data, error } = await supabase.from('cnt_book_entities')
        .select(BookEntityRepository.BOOK_ENTITY_COLUMNS)
        .eq('book_id', bookId)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) throw error;

      return (data || []).map((row) => mapRowToBookEntity(row as BookEntityRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load book-entity links by book ID', {
        context: 'BookEntityRepository.loadByBookId',
        metadata: { bookId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all entity links for a book with full entity data
   */
  // EGRESS OPTIMIZATION: Define explicit columns for entity join
  private static readonly ENTITY_COLUMNS = 'id, world_id, entity_type, name, description, data, tags, display_order, is_template, template_source_id';

  /**
   * Load all entity links for a book with full entity data
   */
  async loadByBookIdWithEntities(bookId: string): Promise<BookEntityWithEntity[]> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_book_entities')
        .select(`
          ${BookEntityRepository.BOOK_ENTITY_COLUMNS},
          entity:cnt_entities(${BookEntityRepository.ENTITY_COLUMNS})
        `)
        .eq('book_id', bookId)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) throw error;

      type JoinedRow = BookEntityRow & {
        entity: { id: string; world_id: string; entity_type: string; name: string; description: string | null; data: Json; tags: string[] | null; display_order: number | null; is_template: boolean; template_source_id: string | null } | null;
      };
      return ((data || []) as JoinedRow[]).map((row) => ({
        ...mapRowToBookEntity(row),
        entity: row.entity ? {
          id: row.entity.id,
          worldId: row.entity.world_id,
          entityType: row.entity.entity_type as EntityType,
          name: row.entity.name,
          description: row.entity.description ?? undefined,
          data: (row.entity.data || {}) as Record<string, unknown>,
          tags: row.entity.tags ?? [],
          displayOrder: row.entity.display_order ?? undefined,
          isTemplate: row.entity.is_template,
          templateSourceId: row.entity.template_source_id ?? undefined,
        } : undefined,
      }));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load book-entity links with entities', {
        context: 'BookEntityRepository.loadByBookIdWithEntities',
        metadata: { bookId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all books that use an entity
   */
  async loadByEntityId(entityId: string): Promise<BookEntity[]> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns
      const { data, error } = await supabase.from('cnt_book_entities')
        .select(BookEntityRepository.BOOK_ENTITY_COLUMNS)
        .eq('entity_id', entityId);

      if (error) throw error;

      return (data || []).map((row) => mapRowToBookEntity(row as BookEntityRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load book-entity links by entity ID', {
        context: 'BookEntityRepository.loadByEntityId',
        metadata: { entityId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Update a book-entity link
   */
  async update(id: string, updates: Partial<BookEntity>): Promise<BookEntity> {
    const supabase = await resolveClient(this.client);

    try {
      const updateData: Record<string, unknown> = {};

      if (updates.role !== undefined) updateData.role = updates.role;
      if (updates.overrides !== undefined) updateData.overrides = updates.overrides;
      if (updates.notes !== undefined) updateData.notes = updates.notes;
      if (updates.displayOrder !== undefined) updateData.display_order = updates.displayOrder;

      const { data, error } = await supabase.from('cnt_book_entities')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      logger.debug('Book-entity link updated', {
        context: 'BookEntityRepository.update',
        metadata: { linkId: id }
      });

      return mapRowToBookEntity(data as unknown as BookEntityRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update book-entity link', {
        context: 'BookEntityRepository.update',
        metadata: { id, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete a book-entity link
   */
  async delete(id: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting book-entity link', {
        context: 'BookEntityRepository.delete',
        metadata: { id }
      });

      const { error } = await supabase.from('cnt_book_entities')
        .delete()
        .eq('id', id);

      if (error) throw error;

      logger.info('Book-entity link deleted', {
        context: 'BookEntityRepository.delete',
        metadata: { linkId: id }
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete book-entity link', {
        context: 'BookEntityRepository.delete',
        metadata: { id, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete link by book and entity IDs
   */
  async deleteByBookAndEntity(bookId: string, entityId: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting book-entity link by IDs', {
        context: 'BookEntityRepository.deleteByBookAndEntity',
        metadata: { bookId, entityId }
      });

      const { error } = await supabase.from('cnt_book_entities')
        .delete()
        .eq('book_id', bookId)
        .eq('entity_id', entityId);

      if (error) throw error;

      logger.info('Book-entity link deleted by IDs', {
        context: 'BookEntityRepository.deleteByBookAndEntity',
        metadata: { bookId, entityId }
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete book-entity link by IDs', {
        context: 'BookEntityRepository.deleteByBookAndEntity',
        metadata: { bookId, entityId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete all links for a book
   */
  async deleteByBookId(bookId: string): Promise<{ success: boolean; count: number }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting all book-entity links for book', {
        context: 'BookEntityRepository.deleteByBookId',
        metadata: { bookId }
      });

      const { error, count } = await supabase.from('cnt_book_entities')
        .delete()
        .eq('book_id', bookId);

      if (error) throw error;

      logger.info('All book-entity links deleted for book', {
        context: 'BookEntityRepository.deleteByBookId',
        metadata: { bookId, count }
      });

      return { success: true, count: count || 0 };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete book-entity links for book', {
        context: 'BookEntityRepository.deleteByBookId',
        metadata: { bookId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Bulk create book-entity links
   */
  async createMany(links: CreateBookEntityInput[]): Promise<BookEntity[]> {
    if (links.length === 0) return [];

    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating multiple book-entity links', {
        context: 'BookEntityRepository.createMany',
        metadata: { count: links.length }
      });

      const rows = links.map((l) => ({
        book_id: l.bookId,
        entity_id: l.entityId,
        role: l.role ?? null,
        overrides: (l.overrides ?? {}) as Json,
        notes: l.notes ?? null,
        display_order: l.displayOrder ?? 0,
      }));

      const { data, error } = await supabase.from('cnt_book_entities')
        .insert(rows)
        .select();

      if (error) throw error;

      logger.info('Multiple book-entity links created', {
        context: 'BookEntityRepository.createMany',
        metadata: { count: data.length }
      });

      return (data || []).map((row) => mapRowToBookEntity(row as BookEntityRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create multiple book-entity links', {
        context: 'BookEntityRepository.createMany',
        metadata: { count: links.length, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Check if an entity is linked to a book
   */
  async isLinked(bookId: string, entityId: string): Promise<boolean> {
    const supabase = await resolveClient(this.client);

    try {
      const { count, error } = await supabase.from('cnt_book_entities')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', bookId)
        .eq('entity_id', entityId);

      if (error) throw error;

      return (count || 0) > 0;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to check if entity is linked', {
        context: 'BookEntityRepository.isLinked',
        metadata: { bookId, entityId, error: errorMessage }
      });
      throw error;
    }
  }
}

// Factory function
export function createBookEntityRepository(client?: RepositoryClient): BookEntityRepository {
  return new BookEntityRepository(client);
}
