/**
 * CollectionService - Frontend service for collection CRUD operations.
 *
 * @since Plot Management - Collection System
 */

import { apiClient } from './api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { logger } from '@/lib/logging';
import type {
  Collection,
  CollectionWithItemCount,
  CollectionItem,
  CollectionItemWithBook,
  CollectionType,
} from '@/types/collection.types';

export class CollectionService {
  static async fetchCollections(): Promise<CollectionWithItemCount[]> {
    try {
      const response = await apiClient.get<{
        success: boolean;
        collections: CollectionWithItemCount[];
      }>(API_ENDPOINTS.COLLECTIONS);
      return response.collections;
    } catch (error) {
      logger.error('Failed to fetch collections', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }

  static async fetchCollection(collectionId: string): Promise<{
    collection: Collection;
    items: CollectionItemWithBook[];
  }> {
    try {
      const response = await apiClient.get<{
        success: boolean;
        collection: Collection;
        items: CollectionItemWithBook[];
      }>(API_ENDPOINTS.COLLECTION_BY_ID(collectionId));
      return { collection: response.collection, items: response.items };
    } catch (error) {
      logger.error('Failed to fetch collection', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }

  static async createCollection(
    title: string,
    options?: { description?: string; collectionType?: CollectionType }
  ): Promise<Collection> {
    try {
      const response = await apiClient.post<{
        success: boolean;
        collection: Collection;
      }>(API_ENDPOINTS.COLLECTIONS, {
        title,
        description: options?.description,
        collectionType: options?.collectionType,
      });
      logger.info('Collection created', { context: 'CollectionService', metadata: { id: response.collection.id } });
      return response.collection;
    } catch (error) {
      logger.error('Failed to create collection', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }

  static async updateCollection(
    collectionId: string,
    updates: { title?: string; description?: string; collectionType?: CollectionType }
  ): Promise<Collection> {
    try {
      const response = await apiClient.put<{
        success: boolean;
        collection: Collection;
      }>(API_ENDPOINTS.COLLECTION_BY_ID(collectionId), updates);
      return response.collection;
    } catch (error) {
      logger.error('Failed to update collection', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }

  static async deleteCollection(collectionId: string): Promise<void> {
    try {
      await apiClient.delete(API_ENDPOINTS.COLLECTION_BY_ID(collectionId));
      logger.info('Collection deleted', { context: 'CollectionService', metadata: { collectionId } });
    } catch (error) {
      logger.error('Failed to delete collection', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }

  static async addBooksToCollection(collectionId: string, bookIds: string[]): Promise<CollectionItem[]> {
    try {
      const response = await apiClient.post<{
        success: boolean;
        items: CollectionItem[];
      }>(API_ENDPOINTS.COLLECTION_ITEMS(collectionId), { bookIds });
      return response.items;
    } catch (error) {
      logger.error('Failed to add books to collection', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }

  static async removeBookFromCollection(collectionId: string, bookId: string): Promise<void> {
    try {
      await apiClient.delete(API_ENDPOINTS.COLLECTION_ITEM(collectionId, bookId));
    } catch (error) {
      logger.error('Failed to remove book from collection', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }

  static async fetchMemberships(): Promise<{ bookId: string; collectionId: string }[]> {
    try {
      const response = await apiClient.get<{
        success: boolean;
        memberships: { bookId: string; collectionId: string }[];
      }>(API_ENDPOINTS.COLLECTION_MEMBERSHIPS);
      return response.memberships;
    } catch (error) {
      logger.error('Failed to fetch memberships', { context: 'CollectionService', error: String(error) });
      throw error;
    }
  }
}
