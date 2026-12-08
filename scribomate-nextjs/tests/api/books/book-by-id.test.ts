/**
 * Single Book API Route Tests
 * GET /api/books/:bookId - Get book
 * PUT /api/books/:bookId - Update book
 * DELETE /api/books/:bookId - Delete book
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT, DELETE } from '@/app/api/books/[bookId]/route';
import { createMockSupabaseClient } from '../../mocks/supabase';

// Mock dependencies
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/services/entityCascade.service', () => ({
  EntityCascadeService: {
    deleteBook: vi.fn(),
    deleteBookWithOptions: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';

const createContext = (bookId: string) => ({
  params: Promise.resolve({ bookId }),
});

describe('GET /api/books/:bookId', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`);

    // Act
    const response = await GET(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('returns book when found', async () => {
    // Arrange
    const mockBook = {
      id: mockBookId,
      user_id: mockUserId,
      title: 'Test Book',
      book_data: { test: true },
      version: 1,
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    // Mock both cnt_books and sess_whiteboard queries
    mockClient.from = vi.fn().mockImplementation((table: string) => {
      if (table === 'cnt_books') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: mockBook,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'sess_whiteboard') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: null,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`);

    // Act
    const response = await GET(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    // Route enhances book with entry_strategy and creation_mode
    expect(data.data.book).toEqual({
      ...mockBook,
      entry_strategy: null,
      creation_mode: null,
    });
  });

  it('returns 404 when book not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { code: 'PGRST116' },
            }),
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`);

    // Act
    const response = await GET(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Book not found');
  });
});

describe('PUT /api/books/:bookId', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Updated' }),
    });

    // Act
    const response = await PUT(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('updates book with valid input', async () => {
    // Arrange
    const updatedBook = {
      id: mockBookId,
      user_id: mockUserId,
      title: 'Updated Title',
      version: 2,
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    // Mock for version fetch
    const versionChain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { version: 1 },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: updatedBook,
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(versionChain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Updated Title' }),
    });

    // Act
    const response = await PUT(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.book).toEqual(updatedBook);
  });

  it('returns 500 when update fails', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { version: 1 },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: null,
                error: { message: 'Update failed' },
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Updated' }),
    });

    // Act
    const response = await PUT(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to update book');
  });

  it('preserves DB illustration when bookData payload contains a stale illustration snapshot', async () => {
    // Regression: PUT used to write the entire bookData verbatim, allowing
    // ScribomateBookStorageContext (which holds an in-memory snapshot) to
    // silently revert atomic illustration updates such as moment image
    // variant selections. The PUT handler must always preserve the fresh DB
    // illustration subtree.
    const dbIllustration = {
      sections: { 's1': { moments: { 'm1': { image: { storagePath: 'fresh/path.png' } } } } },
    };
    const staleIllustration = {
      sections: { 's1': { moments: { 'm1': { image: { storagePath: 'STALE/path.png' } } } } },
    };

    let capturedUpdate: Record<string, unknown> | null = null;
    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { version: 1, book_data: { illustration: dbIllustration, book: { title: 'Old' } } },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
        capturedUpdate = payload;
        return {
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: mockBookId, user_id: mockUserId, version: 2 },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'PUT',
      body: JSON.stringify({
        bookData: {
          book: { title: 'New' },
          illustration: staleIllustration,
        },
      }),
    });

    const response = await PUT(request, createContext(mockBookId));

    expect(response.status).toBe(200);
    expect(capturedUpdate).not.toBeNull();
    const writtenBookData = (capturedUpdate as unknown as Record<string, unknown>).book_data as Record<string, unknown>;
    // Illustration must be the fresh DB version, NOT the stale incoming one
    expect(writtenBookData.illustration).toEqual(dbIllustration);
    // Other top-level keys must still be applied from the payload
    expect(writtenBookData.book).toEqual({ title: 'New' });
  });

  it('omits illustration entirely when DB has no illustration and payload tries to set one', async () => {
    let capturedUpdate: Record<string, unknown> | null = null;
    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { version: 1, book_data: { book: { title: 'Old' } } },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
        capturedUpdate = payload;
        return {
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: mockBookId, user_id: mockUserId, version: 2 },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'PUT',
      body: JSON.stringify({
        bookData: {
          book: { title: 'New' },
          illustration: { sections: { 's1': {} } },
        },
      }),
    });

    const response = await PUT(request, createContext(mockBookId));
    expect(response.status).toBe(200);
    const writtenBookData = (capturedUpdate as unknown as Record<string, unknown>).book_data as Record<string, unknown>;
    expect('illustration' in writtenBookData).toBe(false);
    expect(writtenBookData.book).toEqual({ title: 'New' });
  });

  it('writes bookData unchanged (apart from illustration) when payload has no illustration field', async () => {
    const dbIllustration = { sections: { 's1': {} } };
    let capturedUpdate: Record<string, unknown> | null = null;
    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { version: 1, book_data: { illustration: dbIllustration } },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
        capturedUpdate = payload;
        return {
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { id: mockBookId, user_id: mockUserId, version: 2 },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'PUT',
      body: JSON.stringify({ bookData: { book: { title: 'New' } } }),
    });

    const response = await PUT(request, createContext(mockBookId));
    expect(response.status).toBe(200);
    const writtenBookData = (capturedUpdate as unknown as Record<string, unknown>).book_data as Record<string, unknown>;
    // DB illustration is still injected (defensive merge), even if payload had none
    expect(writtenBookData.illustration).toEqual(dbIllustration);
    expect(writtenBookData.book).toEqual({ title: 'New' });
  });

  it('updates book with worldId for on-demand world creation', async () => {
    // Arrange - this tests the on-demand world creation pattern
    // Books from Story Spark/Whiteboard have no world; world is assigned later
    const worldId = '550e8400-e29b-41d4-a716-446655440000';
    const updatedBook = {
      id: mockBookId,
      user_id: mockUserId,
      world_id: worldId,
      title: 'Test Book',
      version: 2,
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { version: 1 },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: updatedBook,
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'PUT',
      body: JSON.stringify({ worldId }),
    });

    // Act
    const response = await PUT(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.book.world_id).toBe(worldId);
  });
});

describe('DELETE /api/books/:bookId', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('deletes book successfully', async () => {
    // Arrange — pre-check SELECT returns existing book
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: { books: { data: { id: mockBookId }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    vi.mocked(EntityCascadeService.deleteBook).mockResolvedValue({
      success: true,
      deleted: { whiteboardSessions: 0, bookSections: 0, bookEntities: 0, worlds: 0, entities: 0, exportJobs: 0, exportStorageFiles: 0, ttiImages: 0 },
      errors: [],
    });

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(EntityCascadeService.deleteBook).toHaveBeenCalledWith(mockBookId, mockUserId);
  });

  it('returns 404 when book not found', async () => {
    // Arrange — pre-check SELECT returns no book
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: { books: { data: null, error: { code: 'PGRST116' } } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
  });

  it('returns 500 when delete fails', async () => {
    // Arrange — pre-check succeeds but cascade service fails
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: { books: { data: { id: mockBookId }, error: null } },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    vi.mocked(EntityCascadeService.deleteBook).mockResolvedValue({
      success: false,
      deleted: { whiteboardSessions: 0, bookSections: 0, bookEntities: 0, worlds: 0, entities: 0, exportJobs: 0, exportStorageFiles: 0, ttiImages: 0 },
      errors: ['Delete failed'],
    });

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to delete book');
  });
});
