import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { BookSyncService } from '@/lib/services/bookSync.service';
import { apiEvents, type BookListChangedPayload } from '@/lib/services/api.events';
import { apiClient } from '@/lib/services/api.client';

// Mock apiClient
vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('BookSyncService', () => {
  let bookListChangedListener: (payload: BookListChangedPayload) => void;
  let unsubscribe: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    bookListChangedListener = vi.fn();
    unsubscribe = apiEvents.on('bookListChanged', bookListChangedListener);
  });

  afterEach(() => {
    unsubscribe();
  });

  describe('updateBook', () => {
    test('should emit bookListChanged event when title is updated', async () => {
      const mockBook = {
        id: 'book-123',
        title: 'New Title',
        user_id: 'user-1',
        book_data: {},
        ui_state: null,
        is_active: false,
        version: 1,
        created_at: '2024-01-01',
        last_modified_at: '2024-01-01',
        world_id: null,
      };

      vi.mocked(apiClient.put).mockResolvedValue({
        success: true,
        data: { book: mockBook },
      });

      await BookSyncService.updateBook('book-123', { title: 'New Title' });

      expect(bookListChangedListener).toHaveBeenCalledTimes(1);
      expect(bookListChangedListener).toHaveBeenCalledWith({
        action: 'updated',
        bookId: 'book-123',
      });
    });

    test('should NOT emit event when only bookData is updated (not title)', async () => {
      const mockBook = {
        id: 'book-123',
        title: 'Same Title',
        user_id: 'user-1',
        book_data: { some: 'data' },
        ui_state: null,
        is_active: false,
        version: 2,
        created_at: '2024-01-01',
        last_modified_at: '2024-01-01',
        world_id: null,
      };

      vi.mocked(apiClient.put).mockResolvedValue({
        success: true,
        data: { book: mockBook },
      });

      await BookSyncService.updateBook('book-123', { bookData: { some: 'data' } as any });

      expect(bookListChangedListener).not.toHaveBeenCalled();
    });

    test('should not emit event if update fails', async () => {
      vi.mocked(apiClient.put).mockRejectedValue(new Error('Update failed'));

      await expect(BookSyncService.updateBook('book-123', { title: 'New' })).rejects.toThrow('Update failed');

      expect(bookListChangedListener).not.toHaveBeenCalled();
    });
  });

  describe('deleteBook', () => {
    test('should emit bookListChanged event after successful deletion', async () => {
      vi.mocked(apiClient.delete).mockResolvedValue({ success: true });

      await BookSyncService.deleteBook('book-456');

      expect(bookListChangedListener).toHaveBeenCalledTimes(1);
      expect(bookListChangedListener).toHaveBeenCalledWith({
        action: 'deleted',
        bookId: 'book-456',
      });
    });

    test('should not emit event if deletion fails', async () => {
      vi.mocked(apiClient.delete).mockRejectedValue(new Error('Delete failed'));

      await expect(BookSyncService.deleteBook('book-456')).rejects.toThrow('Delete failed');

      expect(bookListChangedListener).not.toHaveBeenCalled();
    });
  });

  describe('fetchBooks', () => {
    test('should NOT emit events (read-only operation)', async () => {
      vi.mocked(apiClient.get).mockResolvedValue({
        success: true,
        data: [],
        meta: { pagination: { total: 0 } },
      });

      await BookSyncService.fetchBooks();

      expect(bookListChangedListener).not.toHaveBeenCalled();
    });
  });
});
