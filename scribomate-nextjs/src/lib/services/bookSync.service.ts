// src/lib/services/bookSync.service.ts
/**
 * BookSyncService - Server communication for books
 *
 * REFACTORED: No localStorage usage
 * All data is fetched from/pushed to server
 * Active book ID is managed by ScribomateBookStorageContext (in-memory)
 *
 * @since Entity Schema Refactoring:
 * - Added world_id support to Book and BookSummary
 * - Books now auto-create worlds via POST /api/books
 * - Sections are managed separately via cnt_book_sections
 */

import { apiClient } from './api.client';
import { apiEvents } from './api.events';
import { ScribomateBookData, getEmptyScribomateBookData, World, SeoKeywordSelection } from '@/types/ScribomateBookData';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { logger } from '@/lib/logging';
import type { CascadeDeleteOptions } from '@/types/delete-preview.types';
import type { BookStatus } from '@/lib/api/schemas/books.schema';
import type { StoryIntelligenceData } from '@/shared/types/whiteboard.types';
import type { TargetAgeGroup } from '@/shared/config/target-age-group.config';

/**
 * Book summary from API (list endpoint)
 * Includes extracted metadata for display without full book_data
 */
export interface BookSummary {
  id: string;
  title: string;
  is_active: boolean;
  status: BookStatus;
  sort_order: number;
  created_at: string;
  last_modified_at: string;
  version: number;
  // World reference (Entity Schema Refactoring)
  world_id: string | null;
  // Extracted metadata from book_data
  book_language: 'de' | 'en' | null;
  book_type: 'childrens_book' | 'young_adult' | 'novel' | null;
  // Target age group (children's books only)
  target_age_group: TargetAgeGroup | null;
  // Creation mode (which feature created this book). Migration 20260526210000
  // normalised legacy 'spark' / 'story-spark' / 'mira-cards' values to 'mira'.
  creation_mode: 'mira' | 'whiteboard' | 'whiteboard-story' | 'book-creator' | null;
  entry_strategy: 'dialog' | 'decomposition' | 'wild_ideas' | null;
  whiteboard_complete: boolean;
  // Book Creator progress
  book_creator_step: 'bookType' | 'genre' | 'setting' | 'audience' | 'plot' | 'narrative' | 'character' | 'section' | 'review' | null;
  // Sections completion status: none (no sections), in_progress (some not finalized), complete (all finalized)
  sections_status: 'none' | 'in_progress' | 'complete';
  // Section and word count KPIs
  section_count: number;
  total_word_count: number;
  // User-defined tags for categorization
  tags: string[];
  // Plot details (extracted from book_data.book for display)
  genre_name: string | null;
  audience_description: string | null;
  description: string | null;
  notes: string | null;
  story_intelligence: StoryIntelligenceData | null;
  // Child's first name for Mira-created books (book_data.book.miraSeed.childName).
  // Drives the dashboard hero's "generating" state copy. Null for non-Mira books.
  kid_name: string | null;
}

/**
 * Full book from API (single book endpoint)
 */
export interface Book {
  id: string;
  user_id: string;
  title: string;
  book_data: ScribomateBookData;
  ui_state: unknown;
  is_active: boolean;
  version: number;
  device_id?: string;
  created_at: string;
  last_modified_at: string;
  // World reference (Entity Schema Refactoring)
  world_id: string | null;
  // Series reference (Book Series feature)
  series_id: string | null;
}

/**
 * Response from createBook when a world is also created
 */
export interface BookWithWorldResponse {
  book: Book;
  world: World;
}

/**
 * BookSyncService
 * Handles all communication with backend books API
 */
export class BookSyncService {
  /**
   * Fetch all books for current user (summary only)
   *
   * @note API returns paginated response since Part 3 refactoring.
   * This method fetches ALL books by requesting a high limit.
   * For paginated access, use usePaginatedQuery hook directly.
   */
  static async fetchBooks(statusFilter?: BookStatus): Promise<BookSummary[]> {
    try {
      // Request high limit to get all books (API defaults to limit=20)
      // For truly large book collections, consider using usePaginatedQuery
      const params = new URLSearchParams({ limit: '1000' });
      if (statusFilter) {
        params.set('status', statusFilter);
      }
      const response = await apiClient.get<{
        success: boolean;
        data: BookSummary[];
        meta: { pagination: { total: number } };
      }>(`${API_ENDPOINTS.BOOKS}?${params.toString()}`);
      logger.info('Fetched books', { context: 'BookSync', metadata: { count: response.data.length, statusFilter } });
      return response.data;
    } catch (error) {
      logger.error('Failed to fetch books', { context: 'BookSync', error: String(error) });
      throw error;
    }
  }

  /**
   * Fetch recent books (sorted by last_modified_at)
   * Uses the main /api/books endpoint with limit parameter
   */
  static async fetchRecentBooks(limit: number = 3): Promise<BookSummary[]> {
    try {
      const response = await apiClient.get<{
        success: boolean;
        data: BookSummary[];
        meta: { pagination: { total: number } };
      }>(`${API_ENDPOINTS.BOOKS}?limit=${limit}&sort=recent`);
      logger.info('Fetched recent books', { context: 'BookSync', metadata: { count: response.data.length } });
      return response.data;
    } catch (error) {
      logger.error('Failed to fetch recent books', { context: 'BookSync', error: String(error) });
      throw error;
    }
  }

  /**
   * Fetch single book with full data
   */
  static async fetchBook(bookId: string): Promise<Book> {
    try {
      const response = await apiClient.get<{
        success: boolean;
        data: { book: Book };
      }>(API_ENDPOINTS.BOOK_BY_ID(bookId));
      logger.info('Fetched book', { context: 'BookSync', metadata: { bookId } });
      return response.data.book;
    } catch (error) {
      logger.error('Failed to fetch book', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Create new book
   * bookData is optional - will use empty v3.0 structure if not provided
   *
   * @since Entity Schema Refactoring:
   * - A world is automatically created for each new book
   * - The world_id is set on the book and included in the response
   * - Pass worldId to use an existing world instead of creating a new one
   */
  static async createBook(
    title: string,
    bookData?: Partial<ScribomateBookData> | Record<string, unknown>,
    uiState?: unknown,
    worldId?: string,
    status?: BookStatus,
    tags?: string[]
  ): Promise<Book> {
    try {
      // Merge with empty data to ensure v3.0 structure
      const fullBookData =
        bookData && Object.keys(bookData).length > 0
          ? bookData
          : getEmptyScribomateBookData();

      const response = await apiClient.post<{
        success: boolean;
        data: { book: Book; world?: World };
      }>(API_ENDPOINTS.BOOKS, {
        title,
        bookData: fullBookData,
        uiState,
        worldId, // Optional: Use existing world instead of auto-creating
        ...(status ? { status } : {}),
        ...(tags?.length ? { tags } : {}),
      });
      logger.info('Created book', { context: 'BookSync', metadata: { bookId: response.data.book.id, worldId: response.data.book.world_id } });
      return response.data.book;
    } catch (error) {
      logger.error('Failed to create book', { context: 'BookSync', error: String(error) });
      throw error;
    }
  }

  /**
   * Create a world and a book in one operation
   * This is a convenience method that explicitly returns both world and book
   *
   * @since Entity Schema Refactoring
   */
  static async createWorldAndBook(
    title: string,
    bookData?: Partial<ScribomateBookData> | Record<string, unknown>,
    uiState?: unknown
  ): Promise<BookWithWorldResponse> {
    try {
      const fullBookData =
        bookData && Object.keys(bookData).length > 0
          ? bookData
          : getEmptyScribomateBookData();

      // POST /api/books auto-creates world if worldId not provided
      const response = await apiClient.post<{
        success: boolean;
        data: { book: Book; world?: World };
      }>(API_ENDPOINTS.BOOKS, {
        title,
        bookData: fullBookData,
        uiState,
      });

      logger.info('Created world+book', { context: 'BookSync', metadata: { worldId: response.data.book.world_id, bookId: response.data.book.id } });

      // If API returns world in response, use it; otherwise construct from book data
      const world: World = response.data.world || {
        id: response.data.book.world_id!,
        name: `${title}'s World`,
      };

      return {
        book: response.data.book,
        world,
      };
    } catch (error) {
      logger.error('Failed to create world and book', { context: 'BookSync', error: String(error) });
      throw error;
    }
  }

  /**
   * Update existing book (partial updates)
   */
  static async updateBook(
    bookId: string,
    updates: {
      title?: string;
      bookData?: ScribomateBookData;
      uiState?: unknown;
    }
  ): Promise<Book> {
    try {
      const response = await apiClient.put<{
        success: boolean;
        data: { book: Book };
      }>(API_ENDPOINTS.BOOK_BY_ID(bookId), updates);
      logger.info('Updated book', { context: 'BookSync', metadata: { bookId } });
      // Emit event for title changes (book list relevant updates)
      if (updates.title !== undefined) {
        apiEvents.emit('bookListChanged', { action: 'updated', bookId });
      }
      return response.data.book;
    } catch (error) {
      logger.error('Failed to update book', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Delete book with optional cascade options
   * @param bookId - The book ID to delete
   * @param cascadeOptions - Optional cascade options for deleting related entities
   */
  static async deleteBook(bookId: string, cascadeOptions?: CascadeDeleteOptions): Promise<void> {
    try {
      const body = cascadeOptions ? { cascadeOptions } : undefined;
      await apiClient.delete(API_ENDPOINTS.BOOK_BY_ID(bookId), body);
      logger.info('Deleted book', { context: 'BookSync', metadata: { bookId, cascadeOptions } });
      apiEvents.emit('bookListChanged', { action: 'deleted', bookId });
    } catch (error) {
      logger.error('Failed to delete book', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Set book as active (deactivates all other books)
   * Note: Active book ID is now tracked in-memory by ScribomateBookStorageContext
   */
  static async activateBook(bookId: string): Promise<Book> {
    try {
      const response = await apiClient.post<{
        success: boolean;
        data: { book: Book };
      }>(API_ENDPOINTS.BOOK_ACTIVATE(bookId), {});
      logger.info('Activated book', { context: 'BookSync', metadata: { bookId } });
      return response.data.book;
    } catch (error) {
      logger.error('Failed to activate book', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Find active book from server
   * Returns the first book with is_active=true, or null
   */
  static async findActiveBook(): Promise<BookSummary | null> {
    try {
      const books = await this.fetchBooks();
      return books.find((b) => b.is_active) || null;
    } catch (error) {
      logger.error('Failed to find active book', { context: 'BookSync', error: String(error) });
      return null;
    }
  }

  /**
   * Sync local book data to server
   * This is the main sync method for pushing changes
   */
  static async syncToServer(
    bookId: string,
    localData: ScribomateBookData,
    uiState?: unknown
  ): Promise<Book> {
    try {
      logger.debug('Syncing to server', { context: 'BookSync', metadata: { bookId } });

      const book = await this.updateBook(bookId, {
        bookData: localData,
        uiState,
      });

      logger.info('Synced to server', { context: 'BookSync', metadata: { bookId } });
      return book;
    } catch (error) {
      logger.error('Sync to server failed', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Pull book data from server
   */
  static async syncFromServer(bookId: string): Promise<ScribomateBookData> {
    try {
      logger.debug('Pulling from server', { context: 'BookSync', metadata: { bookId } });

      const book = await this.fetchBook(bookId);

      logger.info('Pulled from server', { context: 'BookSync', metadata: { bookId } });
      return book.book_data;
    } catch (error) {
      logger.error('Pull from server failed', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Update plot details (genre, audience, description, notes) safely
   * Fetches full book_data first to avoid overwriting other fields
   */
  static async updatePlotDetails(
    bookId: string,
    details: {
      title?: string;
      genre?: string;
      audience?: string;
      description?: string;
      notes?: string;
      bookType?: string;
      seoKeywords?: SeoKeywordSelection | null;
    }
  ): Promise<Book> {
    try {
      // Fetch current book to get full book_data (safe merge)
      const current = await this.fetchBook(bookId);
      const currentBookData = current.book_data || {};
      const currentPlotMgmt = (currentBookData as any).plotManagement || {};
      const currentBook = (currentBookData as any).book || {};

      // Build the book-level patch: bookType + seoKeywords are both
      // persisted under `book_data.book.*`. Merge carefully so existing
      // fields aren't clobbered.
      const bookPatch: Record<string, unknown> = { ...currentBook };
      if (details.bookType !== undefined) {
        bookPatch.bookType = details.bookType;
      }
      if (details.seoKeywords !== undefined) {
        if (details.seoKeywords === null) {
          delete bookPatch.seoKeywords;
        } else {
          bookPatch.seoKeywords = details.seoKeywords;
        }
      }

      const shouldWriteBook =
        details.bookType !== undefined || details.seoKeywords !== undefined;

      const updatedBookData = {
        ...currentBookData,
        ...(shouldWriteBook ? { book: bookPatch } : {}),
        plotManagement: {
          ...currentPlotMgmt,
          ...(details.genre !== undefined ? { genre: details.genre.trim() || undefined } : {}),
          ...(details.audience !== undefined ? { audience: details.audience.trim() || undefined } : {}),
          ...(details.description !== undefined ? { description: details.description.trim() || undefined } : {}),
          ...(details.notes !== undefined ? { notes: details.notes.trim() || undefined } : {}),
        },
      };

      const updates: { title?: string; bookData?: ScribomateBookData } = {
        bookData: updatedBookData as ScribomateBookData,
      };
      if (details.title !== undefined) {
        updates.title = details.title;
      }

      const book = await this.updateBook(bookId, updates);
      apiEvents.emit('bookListChanged', { action: 'updated', bookId });
      logger.info('Updated plot details', { context: 'BookSync', metadata: { bookId } });
      return book;
    } catch (error) {
      logger.error('Failed to update plot details', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Update a book's lifecycle status
   */
  static async updateBookStatus(bookId: string, status: BookStatus): Promise<Book> {
    try {
      const response = await apiClient.put<{
        success: boolean;
        data: { book: Book };
      }>(API_ENDPOINTS.BOOK_BY_ID(bookId), { status });
      logger.info('Updated book status', { context: 'BookSync', metadata: { bookId, status } });
      apiEvents.emit('bookListChanged', { action: 'updated', bookId });
      return response.data.book;
    } catch (error) {
      logger.error('Failed to update book status', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Update a book's tags
   */
  static async updateBookTags(bookId: string, tags: string[]): Promise<Book> {
    try {
      const response = await apiClient.put<{
        success: boolean;
        data: { book: Book };
      }>(API_ENDPOINTS.BOOK_BY_ID(bookId), { tags });
      logger.info('Updated book tags', { context: 'BookSync', metadata: { bookId, tagCount: tags.length } });
      apiEvents.emit('bookListChanged', { action: 'updated', bookId });
      return response.data.book;
    } catch (error) {
      logger.error('Failed to update book tags', { context: 'BookSync', error: String(error), metadata: { bookId } });
      throw error;
    }
  }

  /**
   * Batch reorder books (after drag-and-drop)
   */
  static async reorderBooks(items: { id: string; sort_order: number }[]): Promise<void> {
    try {
      await apiClient.put(`${API_ENDPOINTS.BOOKS}/reorder`, { items });
      logger.info('Reordered books', { context: 'BookSync', metadata: { count: items.length } });
    } catch (error) {
      logger.error('Failed to reorder books', { context: 'BookSync', error: String(error) });
      throw error;
    }
  }

  /**
   * Check if local book data has changed compared to server
   */
  static hasLocalChanges(
    localData: ScribomateBookData,
    serverData: ScribomateBookData
  ): boolean {
    return JSON.stringify(localData) !== JSON.stringify(serverData);
  }
}
