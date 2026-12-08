/**
 * CollectionItemRepository for Next.js
 *
 * Handles persistence of collection items in the cnt_collection_items table.
 * Items are the junction between collections and books (many-to-many).
 *
 * @since Plot Management - Collection System
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type {
  CollectionItem,
  CollectionItemRow,
  CollectionItemWithBook,
} from '@/types/collection.types';

function mapRowToItem(row: CollectionItemRow): CollectionItem {
  return {
    id: row.id,
    collectionId: row.collection_id,
    bookId: row.book_id,
    position: row.position,
    addedAt: row.added_at,
  };
}

export class CollectionItemRepository {
  constructor(private readonly client?: RepositoryClient) {}

  private static readonly ITEM_COLUMNS = `
    id, collection_id, book_id, position, added_at
  `;

  async addItems(collectionId: string, bookIds: string[]): Promise<CollectionItem[]> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Adding items to collection', {
        context: 'CollectionItemRepository.addItems',
        metadata: { collectionId, bookCount: bookIds.length },
      });

      // Get current max position
      const { data: existing } = await supabase
        .from('cnt_collection_items')
        .select('position')
        .eq('collection_id', collectionId)
        .order('position', { ascending: false })
        .limit(1);

      const startPosition = existing && existing.length > 0
        ? (existing[0] as { position: number }).position + 1
        : 0;

      const rows = bookIds.map((bookId, i) => ({
        collection_id: collectionId,
        book_id: bookId,
        position: startPosition + i,
      }));

      const { data, error } = await supabase
        .from('cnt_collection_items')
        .insert(rows)
        .select();

      if (error) throw error;

      logger.info('Items added to collection', {
        context: 'CollectionItemRepository.addItems',
        metadata: { collectionId, addedCount: data.length },
      });

      return (data || []).map((row) => mapRowToItem(row as CollectionItemRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to add items to collection', {
        context: 'CollectionItemRepository.addItems',
        metadata: { collectionId, error: errorMessage },
      });
      throw error;
    }
  }

  async removeItem(collectionId: string, bookId: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Removing item from collection', {
        context: 'CollectionItemRepository.removeItem',
        metadata: { collectionId, bookId },
      });

      const { error } = await supabase
        .from('cnt_collection_items')
        .delete()
        .eq('collection_id', collectionId)
        .eq('book_id', bookId);

      if (error) throw error;

      logger.info('Item removed from collection', {
        context: 'CollectionItemRepository.removeItem',
        metadata: { collectionId, bookId },
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to remove item from collection', {
        context: 'CollectionItemRepository.removeItem',
        metadata: { collectionId, bookId, error: errorMessage },
      });
      throw error;
    }
  }

  async loadByCollectionId(collectionId: string): Promise<CollectionItem[]> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('cnt_collection_items')
        .select(CollectionItemRepository.ITEM_COLUMNS)
        .eq('collection_id', collectionId)
        .order('position', { ascending: true });

      if (error) throw error;

      return (data || []).map((row) => mapRowToItem(row as CollectionItemRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load collection items', {
        context: 'CollectionItemRepository.loadByCollectionId',
        metadata: { collectionId, error: errorMessage },
      });
      throw error;
    }
  }

  async loadByCollectionIdWithBooks(collectionId: string): Promise<CollectionItemWithBook[]> {
    const supabase = await resolveClient(this.client);

    try {
      // Fetch items
      const { data: items, error: itemError } = await supabase
        .from('cnt_collection_items')
        .select(CollectionItemRepository.ITEM_COLUMNS)
        .eq('collection_id', collectionId)
        .order('position', { ascending: true });

      if (itemError) throw itemError;
      if (!items || items.length === 0) return [];

      // Fetch book data for all items
      const bookIds = items.map((item) => (item as CollectionItemRow).book_id);
      const { data: books, error: bookError } = await supabase
        .from('cnt_books')
        .select('id, title, status')
        .in('id', bookIds);

      if (bookError) throw bookError;

      const bookMap: Record<string, { title: string; status: string }> = {};
      for (const book of books || []) {
        const b = book as { id: string; title: string; status: string };
        bookMap[b.id] = { title: b.title, status: b.status };
      }

      return items.map((row) => {
        const item = mapRowToItem(row as CollectionItemRow);
        const bookData = bookMap[item.bookId];
        return {
          ...item,
          bookTitle: bookData?.title ?? 'Untitled',
          bookStatus: bookData?.status ?? 'idea',
        };
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load collection items with books', {
        context: 'CollectionItemRepository.loadByCollectionIdWithBooks',
        metadata: { collectionId, error: errorMessage },
      });
      throw error;
    }
  }

  async loadMembershipsByUserId(userId: string): Promise<{ bookId: string; collectionId: string }[]> {
    const supabase = await resolveClient(this.client);

    try {
      // Get all collection IDs for this user
      const { data: collections, error: collError } = await supabase
        .from('cnt_collections')
        .select('id')
        .eq('user_id', userId);

      if (collError) throw collError;
      if (!collections || collections.length === 0) return [];

      const collectionIds = collections.map((c) => (c as { id: string }).id);

      // Get all items in those collections
      const { data: items, error: itemError } = await supabase
        .from('cnt_collection_items')
        .select('book_id, collection_id')
        .in('collection_id', collectionIds);

      if (itemError) throw itemError;

      return (items || []).map((item) => {
        const i = item as { book_id: string; collection_id: string };
        return { bookId: i.book_id, collectionId: i.collection_id };
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load memberships by user ID', {
        context: 'CollectionItemRepository.loadMembershipsByUserId',
        metadata: { userId, error: errorMessage },
      });
      throw error;
    }
  }
}

export function createCollectionItemRepository(client?: RepositoryClient): CollectionItemRepository {
  return new CollectionItemRepository(client);
}
