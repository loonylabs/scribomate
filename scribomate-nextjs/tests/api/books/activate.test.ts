/**
 * Activate Book API Route Tests
 * POST /api/books/:bookId/activate
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/books/[bookId]/activate/route';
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

import { createClient } from '@/lib/supabase/server';

const createContext = (bookId: string) => ({
  params: Promise.resolve({ bookId }),
});

describe('POST /api/books/:bookId/activate', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/activate`, {
      method: 'POST',
    });

    // Act
    const response = await POST(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('activates book successfully (only deactivates currently active books, not target)', async () => {
    // Arrange
    const activatedBook = {
      id: mockBookId,
      user_id: mockUserId,
      title: 'Test Book',
      is_active: true,
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn().mockReturnValue({
      update: vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          // First call: deactivate only books that are currently active AND not the target
          // This is an optimization to avoid triggering last_modified_at updates
          // on all books when switching (see migration 008_fix_book_timestamp_trigger.sql)
          return {
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                neq: vi.fn().mockResolvedValue({
                  error: null,
                }),
              }),
            }),
          };
        } else {
          // Second call: activate specific book
          return {
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({
                    data: activatedBook,
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/activate`, {
      method: 'POST',
    });

    // Act
    const response = await POST(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.book).toEqual(activatedBook);
    expect(data.data.book.is_active).toBe(true);
  });

  it('returns 500 when deactivation fails', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    mockClient.from = vi.fn().mockReturnValue({
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            neq: vi.fn().mockResolvedValue({
              error: { message: 'Deactivation failed' },
            }),
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/activate`, {
      method: 'POST',
    });

    // Act
    const response = await POST(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to activate book');
  });

  it('returns 500 when activation fails', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn().mockReturnValue({
      update: vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          // First call: deactivate succeeds (with optimized query)
          return {
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                neq: vi.fn().mockResolvedValue({
                  error: null,
                }),
              }),
            }),
          };
        } else {
          // Second call: activate fails
          return {
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({
                    data: null,
                    error: { message: 'Activation failed' },
                  }),
                }),
              }),
            }),
          };
        }
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/activate`, {
      method: 'POST',
    });

    // Act
    const response = await POST(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to activate book');
  });

  it('returns 500 when book not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn().mockReturnValue({
      update: vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          // First call: deactivate succeeds (with optimized query)
          return {
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                neq: vi.fn().mockResolvedValue({
                  error: null,
                }),
              }),
            }),
          };
        } else {
          return {
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({
                    data: null,
                    error: null, // No error but also no data
                  }),
                }),
              }),
            }),
          };
        }
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/activate`, {
      method: 'POST',
    });

    // Act
    const response = await POST(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to activate book');
  });
});
