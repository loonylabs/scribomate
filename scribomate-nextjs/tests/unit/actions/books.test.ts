/**
 * Books Server Actions Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  listBooks,
  getBook,
  createBook,
  updateBook,
  deleteBook,
  activateBook,
} from '@/app/actions/books';
import { createMockSupabaseClient, createMockQueryBuilder } from '../../mocks/supabase';

// Mock the server Supabase client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Mock next/cache
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

describe('Books Server Actions', () => {
  const mockUserId = 'test-user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('listBooks', () => {
    it('returns list of books for authenticated user', async () => {
      // Arrange
      const mockBooks = [
        {
          id: 'book-1',
          title: 'Test Book 1',
          is_active: true,
          created_at: '2024-01-01T00:00:00Z',
          last_modified_at: '2024-01-02T00:00:00Z',
          version: 1,
          book_data: { book: { bookType: 'fiction' }, whiteboard: { isComplete: true } },
        },
        {
          id: 'book-2',
          title: 'Test Book 2',
          is_active: false,
          created_at: '2024-01-03T00:00:00Z',
          last_modified_at: '2024-01-04T00:00:00Z',
          version: 2,
          book_data: {},
        },
      ];

      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          books: { data: mockBooks, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await listBooks();

      // Assert
      expect(result.books).toHaveLength(2);
      expect(result.books[0].id).toBe('book-1');
      expect(result.books[0].book_type).toBe('fiction');
      expect(result.books[0].whiteboard_complete).toBe(true);
      expect(result.books[1].book_type).toBeNull();
    });

    it('throws error when not authenticated', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: null,
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act & Assert
      await expect(listBooks()).rejects.toThrow('Unauthorized');
    });
  });

  describe('getBook', () => {
    it('returns single book by id', async () => {
      // Arrange
      const mockBook = {
        id: 'book-1',
        user_id: mockUserId,
        title: 'Test Book',
        book_data: { content: 'test' },
        ui_state: {},
        is_active: true,
        version: 1,
        created_at: '2024-01-01T00:00:00Z',
        last_modified_at: '2024-01-02T00:00:00Z',
      };

      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          books: { data: mockBook, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await getBook('book-1');

      // Assert
      expect(result.book.id).toBe('book-1');
      expect(result.book.title).toBe('Test Book');
    });

    it('throws error when book not found', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          books: { data: null, error: { code: 'PGRST116', message: 'Not found' } },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act & Assert
      await expect(getBook('nonexistent')).rejects.toThrow('Book not found');
    });
  });

  describe('createBook', () => {
    it('creates new book and revalidates path', async () => {
      // Arrange
      const newBook = {
        id: 'new-book-id',
        user_id: mockUserId,
        title: 'New Book',
        book_data: {},
        ui_state: {},
        is_active: false,
        version: 1,
        created_at: '2024-01-01T00:00:00Z',
        last_modified_at: '2024-01-01T00:00:00Z',
      };

      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          books: { data: newBook, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await createBook({ title: 'New Book' });

      // Assert
      expect(result.book.id).toBe('new-book-id');
      expect(result.book.title).toBe('New Book');
      expect(revalidatePath).toHaveBeenCalledWith('/books');
    });

    it('throws error when title is missing', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act & Assert
      await expect(createBook({ title: '' })).rejects.toThrow('Title is required');
    });
  });

  describe('updateBook', () => {
    it('updates book and revalidates paths', async () => {
      // Arrange - simplified test: just verify the function calls DB and revalidates
      const updatedBook = {
        id: 'book-1',
        user_id: mockUserId,
        title: 'Updated Title',
        book_data: { updated: true },
        ui_state: {},
        is_active: true,
        version: 2,
        created_at: '2024-01-01T00:00:00Z',
        last_modified_at: '2024-01-02T00:00:00Z',
      };

      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          books: { data: updatedBook, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await updateBook('book-1', { title: 'Updated Title' });

      // Assert
      expect(result.book).toBeDefined();
      expect(revalidatePath).toHaveBeenCalledWith('/books');
      expect(revalidatePath).toHaveBeenCalledWith('/books/book-1');
    });

    it('throws error when not authenticated', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: null,
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act & Assert
      await expect(updateBook('book-1', { title: 'Test' })).rejects.toThrow('Unauthorized');
    });
  });

  describe('deleteBook', () => {
    it('deletes book and revalidates path', async () => {
      // Arrange
      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          books: { data: null, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await deleteBook('book-1');

      // Assert
      expect(result.success).toBe(true);
      expect(revalidatePath).toHaveBeenCalledWith('/books');
    });
  });

  describe('activateBook', () => {
    it('deactivates all books then activates specified book', async () => {
      // Arrange
      const activatedBook = {
        id: 'book-1',
        user_id: mockUserId,
        title: 'Active Book',
        book_data: {},
        ui_state: {},
        is_active: true,
        version: 1,
        created_at: '2024-01-01T00:00:00Z',
        last_modified_at: '2024-01-02T00:00:00Z',
      };

      const mockClient = createMockSupabaseClient({
        user: { id: mockUserId },
        tables: {
          books: { data: activatedBook, error: null },
        },
      });
      vi.mocked(createClient).mockResolvedValue(mockClient as never);

      // Act
      const result = await activateBook('book-1');

      // Assert
      expect(result.book.is_active).toBe(true);
      expect(revalidatePath).toHaveBeenCalledWith('/books');
    });
  });
});
