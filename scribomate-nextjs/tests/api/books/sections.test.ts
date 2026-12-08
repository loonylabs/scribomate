/**
 * Book Sections API Route Tests
 * GET /api/books/[bookId]/sections - List sections
 * POST /api/books/[bookId]/sections - Create section
 *
 * @since Entity Schema Refactoring
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/books/[bookId]/sections/route';
import { createMockSupabaseClient, createMockQueryBuilder } from '../../mocks/supabase';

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

const createRouteParams = (bookId: string) => ({
  params: Promise.resolve({ bookId }),
});

describe('GET /api/books/[bookId]/sections', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`);

    // Act
    const response = await GET(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('returns 404 when book not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        books: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`);

    // Act
    const response = await GET(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Book not found');
  });

  it('returns list of sections', async () => {
    // Arrange
    const mockSections = [
      {
        id: 'section-1',
        book_id: mockBookId,
        name: 'Chapter 1',
        description: 'The beginning',
        section_order: 1,
        status: 'draft',
        current_step: 'beats',
        selected_beat: null,
        selected_draft: null,
        critique_categories: null,
        rewrite: null,
        summary: null,
        suggestions: { beats: [], drafts: [], critiqueCategories: [] },
        pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
        word_count: 0,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-02T00:00:00Z',
      },
      {
        id: 'section-2',
        book_id: mockBookId,
        name: 'Chapter 2',
        description: null,
        section_order: 2,
        status: 'draft',
        current_step: 'drafts',
        selected_beat: { content: 'Beat content' },
        selected_draft: null,
        critique_categories: null,
        rewrite: null,
        summary: null,
        suggestions: { beats: [], drafts: [], critiqueCategories: [] },
        pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
        word_count: 100,
        created_at: '2024-01-03T00:00:00Z',
        updated_at: '2024-01-04T00:00:00Z',
      },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    // Mock book ownership check + section loading
    mockClient.from = vi.fn((tableName: string) => {
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      if (tableName === 'cnt_book_sections') {
        return createMockQueryBuilder(mockSections, null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`);

    // Act
    const response = await GET(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.sections).toHaveLength(2);
    expect(data.sections[0].name).toBe('Chapter 1');
    expect(data.sections[1].currentStep).toBe('drafts');
  });

  it('returns empty array when no sections exist', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    mockClient.from = vi.fn((tableName: string) => {
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      if (tableName === 'cnt_book_sections') {
        return createMockQueryBuilder([], null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`);

    // Act
    const response = await GET(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.sections).toEqual([]);
  });
});

describe('POST /api/books/[bookId]/sections', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`, {
      method: 'POST',
      body: JSON.stringify({ name: 'New Chapter' }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('returns 404 when book not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        books: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`, {
      method: 'POST',
      body: JSON.stringify({ name: 'New Chapter' }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Book not found');
  });

  it('returns 400 when name is missing', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn(() => createMockQueryBuilder({ id: mockBookId }, null));
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`, {
      method: 'POST',
      body: JSON.stringify({}),
    });

    // Act
    const response = await POST(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('name is required');
  });

  it('creates section with valid input', async () => {
    // Arrange
    const mockSection = {
      id: 'new-section-id',
      book_id: mockBookId,
      name: 'New Chapter',
      description: 'A new chapter',
      section_order: 1,
      status: 'draft',
      current_step: 'beats',
      selected_beat: null,
      selected_draft: null,
      critique_categories: null,
      rewrite: null,
      summary: null,
      suggestions: { beats: [], drafts: [], critiqueCategories: [] },
      pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
      word_count: 0,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn((tableName: string) => {
      callCount++;
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      if (tableName === 'cnt_book_sections') {
        // First call: existing sections check, second call: insert
        if (callCount <= 2) {
          return createMockQueryBuilder([], null); // No existing sections
        }
        return createMockQueryBuilder(mockSection, null); // Create result
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'New Chapter',
        description: 'A new chapter',
      }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.section.name).toBe('New Chapter');
  });

  it('creates section with explicit sectionOrder', async () => {
    // Arrange
    const mockSection = {
      id: 'new-section-id',
      book_id: mockBookId,
      name: 'Chapter 5',
      description: null,
      section_order: 5,
      status: 'draft',
      current_step: 'beats',
      selected_beat: null,
      selected_draft: null,
      critique_categories: null,
      rewrite: null,
      summary: null,
      suggestions: { beats: [], drafts: [], critiqueCategories: [] },
      pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
      word_count: 0,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    mockClient.from = vi.fn((tableName: string) => {
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      if (tableName === 'cnt_book_sections') {
        return createMockQueryBuilder(mockSection, null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/sections`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Chapter 5',
        sectionOrder: 5,
      }),
    });

    // Act
    const response = await POST(request, createRouteParams(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.section.sectionOrder).toBe(5);
  });
});
