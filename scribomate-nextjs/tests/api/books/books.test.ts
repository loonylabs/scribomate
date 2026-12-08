/**
 * Books API Route Tests
 * GET /api/books - List books (paginated)
 * POST /api/books - Create book
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/books/route';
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

/**
 * Helper to create a mock GET request with optional query params
 */
function createGetRequest(queryString = ''): NextRequest {
  return new NextRequest(`http://localhost/api/books${queryString ? `?${queryString}` : ''}`);
}

describe('GET /api/books', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET(createGetRequest());
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('returns paginated list of books with metadata', async () => {
    // Arrange: Books from cnt_books table
    // Mock data simulates Supabase JSON path extraction results
    // The query uses book_data->book->>bookType etc., returning extracted fields as top-level columns
    const mockBooks = [
      {
        id: 'book-1',
        title: 'Test Book 1',
        is_active: true,
        status: 'in_progress',
        sort_order: 0,
        created_at: '2024-01-01T00:00:00Z',
        last_modified_at: '2024-01-02T00:00:00Z',
        version: 1,
        language: null,
        bookLanguage: 'de',
        bookType: 'childrens_book',
        creationMode: null,
        currentStep: null,
      },
      {
        id: 'book-2',
        title: 'Test Book 2',
        is_active: false,
        status: 'in_progress',
        sort_order: 1,
        created_at: '2024-01-03T00:00:00Z',
        last_modified_at: '2024-01-04T00:00:00Z',
        version: 2,
        language: null,
        bookLanguage: null,
        bookType: null,
        creationMode: null,
        currentStep: null,
      },
    ];

    // Whiteboard sessions from sess_whiteboard table (consolidated schema)
    const mockSessions = [
      {
        book_id: 'book-1',
        is_complete: true,
        current_phase: 'complete',
        session_data: {
          entryStrategy: 'guided',
          lastNavigatedTo: 'book-creator',
        },
      },
    ];

    // Section stats from RPC get_book_section_stats
    const mockSectionStats = [
      { book_id: 'book-1', section_count: 2, finalized_count: 2, total_word_count: 1250, sections_status: 'complete' },
      { book_id: 'book-2', section_count: 1, finalized_count: 0, total_word_count: 200, sections_status: 'in_progress' },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    // Multi-table mock: Route queries cnt_books (count + data), sess_whiteboard, and RPC for section stats
    mockClient.from = vi.fn((tableName: string) => {
      if (tableName === 'cnt_books') {
        return {
          select: vi.fn().mockImplementation((selectStr: string, opts?: { count?: string; head?: boolean }) => {
            // Count query (head: true)
            if (opts?.head) {
              return {
                eq: vi.fn().mockResolvedValue({
                  count: 2,
                  error: null,
                }),
              };
            }
            // Data query (eq → order(sort_order) → order(last_modified_at) → range)
            return {
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    range: vi.fn().mockResolvedValue({
                      data: mockBooks,
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }),
        };
      }
      if (tableName === 'sess_whiteboard') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              in: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: mockSessions,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      // Default fallback
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              range: vi.fn().mockResolvedValue({ data: null, error: null }),
            }),
            in: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      };
    });
    // Mock RPC for section stats
    mockClient.rpc = vi.fn().mockResolvedValue({
      data: mockSectionStats,
      error: null,
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET(createGetRequest());
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toHaveLength(2);

    // Check pagination metadata
    expect(data.meta.pagination).toMatchObject({
      page: 1,
      limit: 20,
      offset: 0,
      total: 2,
      totalPages: 1,
      hasMore: false,
    });

    // Book 1: Has 2 finalized sections with 500 + 750 = 1250 words
    expect(data.data[0]).toMatchObject({
      id: 'book-1',
      title: 'Test Book 1',
      is_active: true,
      status: 'in_progress',
      sort_order: 0,
      created_at: '2024-01-01T00:00:00Z',
      last_modified_at: '2024-01-02T00:00:00Z',
      version: 1,
      book_type: 'childrens_book',
      entry_strategy: 'guided',
      whiteboard_complete: true,
      section_count: 2,
      total_word_count: 1250,
      sections_status: 'complete',
    });

    // Book 2: Has 1 draft section with 200 words
    expect(data.data[1].book_type).toBeNull();
    expect(data.data[1].whiteboard_complete).toBe(false);
    expect(data.data[1].section_count).toBe(1);
    expect(data.data[1].total_word_count).toBe(200);
    expect(data.data[1].sections_status).toBe('in_progress');
  });

  it('supports pagination parameters', async () => {
    // Arrange
    const mockBooks = [
      {
        id: 'book-3',
        title: 'Test Book 3',
        is_active: true,
        created_at: '2024-01-05T00:00:00Z',
        last_modified_at: '2024-01-06T00:00:00Z',
        version: 1,
        language: null,
        bookLanguage: null,
        bookType: null,
        creationMode: null,
        currentStep: null,
      },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let capturedRange: { from: number; to: number } | null = null;

    mockClient.from = vi.fn((tableName: string) => {
      if (tableName === 'cnt_books') {
        return {
          select: vi.fn().mockImplementation((selectStr: string, opts?: { count?: string; head?: boolean }) => {
            if (opts?.head) {
              return {
                eq: vi.fn().mockResolvedValue({ count: 25, error: null }),
              };
            }
            return {
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    range: vi.fn().mockImplementation((from: number, to: number) => {
                      capturedRange = { from, to };
                      return Promise.resolve({ data: mockBooks, error: null });
                    }),
                  }),
                }),
              }),
            };
          }),
        };
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            in: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
          in: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      };
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act - request page 2 with limit 10
    const response = await GET(createGetRequest('page=2&limit=10'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(capturedRange).toEqual({ from: 10, to: 19 }); // Page 2 offset
    expect(data.meta.pagination).toMatchObject({
      page: 2,
      limit: 10,
      offset: 10,
      total: 25,
      totalPages: 3,
      hasMore: true,
    });
  });

  it('returns empty array with pagination when no books exist', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockImplementation((selectStr: string, opts?: { count?: string; head?: boolean }) => {
        if (opts?.head) {
          return {
            eq: vi.fn().mockResolvedValue({ count: 0, error: null }),
          };
        }
        return {
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                range: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        };
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET(createGetRequest());
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toEqual([]);
    expect(data.meta.pagination).toMatchObject({
      page: 1,
      total: 0,
      totalPages: 1,
      hasMore: false,
    });
  });

  it('returns 500 when database error occurs', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockImplementation((selectStr: string, opts?: { count?: string; head?: boolean }) => {
        if (opts?.head) {
          return {
            eq: vi.fn().mockResolvedValue({ count: null, error: { message: 'Database error' } }),
          };
        }
        return {
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              range: vi.fn().mockResolvedValue({ data: null, error: { message: 'Database error' } }),
            }),
          }),
        };
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET(createGetRequest());
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to fetch books');
  });
});

describe('POST /api/books', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/books', {
      method: 'POST',
      body: JSON.stringify({ title: 'New Book' }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('returns 400 when title is missing', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/books', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('Invalid request data');
    expect(data.error.details.issues).toContainEqual(
      expect.objectContaining({ field: 'title' })
    );
  });

  it('creates book with valid input', async () => {
    // Arrange
    const mockBook = {
      id: 'new-book-id',
      user_id: mockUserId,
      title: 'New Book',
      book_data: { test: true },
      ui_state: { collapsed: false },
      is_active: false,
      version: 1,
      world_id: 'new-book-id',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: mockBook,
            error: null,
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/books', {
      method: 'POST',
      body: JSON.stringify({
        title: 'New Book',
        bookData: { test: true },
        uiState: { collapsed: false },
      }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.data.book).toEqual(mockBook);
  });

  it('returns 500 when database error occurs', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: null,
            error: { message: 'Insert failed' },
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/books', {
      method: 'POST',
      body: JSON.stringify({ title: 'New Book' }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to create book');
  });
});
