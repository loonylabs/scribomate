/**
 * Section by ID API Route Tests
 * GET /api/books/sections/[sectionId] - Get section
 * PATCH /api/books/sections/[sectionId] - Update section
 * DELETE /api/books/sections/[sectionId] - Delete section
 *
 * @since Entity Schema Refactoring
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PATCH, DELETE } from '@/app/api/books/sections/[sectionId]/route';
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

vi.mock('@/lib/services/entityCascade.service', () => ({
  EntityCascadeService: {
    deleteSection: vi.fn().mockResolvedValue({
      success: true,
      deleted: { section: true, exportStorageFiles: 0 },
      errors: [],
    }),
  },
}));

import { createClient } from '@/lib/supabase/server';

const createRouteParams = (sectionId: string) => ({
  params: Promise.resolve({ sectionId }),
});

describe('GET /api/books/sections/[sectionId]', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';
  const mockSectionId = 'section-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`);

    // Act
    const response = await GET(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('returns section when found', async () => {
    // Arrange
    const mockSection = {
      id: mockSectionId,
      book_id: mockBookId,
      name: 'Chapter 1',
      description: 'The beginning',
      section_order: 1,
      status: 'in_progress',
      current_step: 'drafts',
      selected_beat: { content: 'Beat content' },
      selected_draft: null,
      critique_categories: null,
      rewrite: null,
      summary: null,
      suggestions: { beats: [{ content: 'Suggestion' }], drafts: [], critiqueCategories: [] },
      pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
      word_count: 500,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    // Mock section load + book ownership check
    let callCount = 0;
    mockClient.from = vi.fn((tableName: string) => {
      callCount++;
      if (tableName === 'cnt_book_sections' && callCount === 1) {
        return createMockQueryBuilder(mockSection, null);
      }
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`);

    // Act
    const response = await GET(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.section.id).toBe(mockSectionId);
    expect(data.section.name).toBe('Chapter 1');
    expect(data.section.currentStep).toBe('drafts');
  });

  it('returns 404 when section not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        book_sections: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`);

    // Act
    const response = await GET(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Section not found');
  });

  it('returns 404 when user does not own the book', async () => {
    // Arrange
    const mockSection = {
      id: mockSectionId,
      book_id: mockBookId,
      name: 'Chapter 1',
      description: null,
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
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    // Section found but book ownership fails
    let callCount = 0;
    mockClient.from = vi.fn((tableName: string) => {
      callCount++;
      if (tableName === 'cnt_book_sections' && callCount === 1) {
        return createMockQueryBuilder(mockSection, null);
      }
      if (tableName === 'cnt_books') {
        // User doesn't own this book
        return createMockQueryBuilder(null, { code: 'PGRST116', message: 'No rows' });
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`);

    // Act
    const response = await GET(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Section not found');
  });
});

describe('PATCH /api/books/sections/[sectionId]', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';
  const mockSectionId = 'section-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Updated Name' }),
    });

    // Act
    const response = await PATCH(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('updates section successfully', async () => {
    // Arrange
    const existingSection = {
      id: mockSectionId,
      book_id: mockBookId,
      name: 'Chapter 1',
      description: null,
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
    };

    const updatedSection = {
      ...existingSection,
      name: 'Updated Chapter',
      status: 'in_progress',
      current_step: 'drafts',
      selected_beat: { content: 'Selected beat' },
      updated_at: '2024-01-03T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn((tableName: string) => {
      callCount++;
      if (tableName === 'cnt_book_sections') {
        if (callCount === 1) {
          // loadById
          return createMockQueryBuilder(existingSection, null);
        } else {
          // update
          return createMockQueryBuilder(updatedSection, null);
        }
      }
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Updated Chapter',
        status: 'in_progress',
        currentStep: 'drafts',
        selectedBeat: { content: 'Selected beat' },
      }),
    });

    // Act
    const response = await PATCH(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.section.name).toBe('Updated Chapter');
  });

  it('updates section with suggestions and pinned items', async () => {
    // Arrange
    const existingSection = {
      id: mockSectionId,
      book_id: mockBookId,
      name: 'Chapter 1',
      description: null,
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
    };

    const updatedSection = {
      ...existingSection,
      suggestions: { beats: [{ content: 'Beat 1' }], drafts: [], critiqueCategories: [] },
      pinned_items: { beats: [0], drafts: [], critiqueCategories: [] },
      updated_at: '2024-01-03T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn((tableName: string) => {
      callCount++;
      if (tableName === 'cnt_book_sections') {
        if (callCount === 1) {
          return createMockQueryBuilder(existingSection, null);
        } else {
          return createMockQueryBuilder(updatedSection, null);
        }
      }
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        suggestions: { beats: [{ content: 'Beat 1' }], drafts: [], critiqueCategories: [] },
        pinnedItems: { beats: [0], drafts: [], critiqueCategories: [] },
      }),
    });

    // Act
    const response = await PATCH(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
  });

  it('removes selectedBeat and selectedDraft by setting to null (cascade delete)', async () => {
    // Arrange - Section with existing beat and draft
    const existingSection = {
      id: mockSectionId,
      book_id: mockBookId,
      name: 'Chapter 1',
      description: null,
      section_order: 1,
      status: 'in_progress',
      current_step: 'drafts',
      selected_beat: { id: 'beat-1', content: 'Existing beat' },
      selected_draft: { id: 'draft-1', content: 'Existing draft' },
      critique_categories: [{ id: 'cat-1', category: 'pacing' }],
      rewrite: { id: 'rewrite-1', content: 'Existing rewrite' },
      summary: { id: 'summary-1', content: 'Existing summary' },
      suggestions: { beats: [], drafts: [], critiqueCategories: [] },
      pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
      word_count: 100,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };

    // After cascade delete - all pipeline data cleared
    const clearedSection = {
      ...existingSection,
      selected_beat: null,
      selected_draft: null,
      critique_categories: null,
      rewrite: null,
      summary: null,
      current_step: 'beats',
      updated_at: '2024-01-03T00:00:00Z',
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn((tableName: string) => {
      callCount++;
      if (tableName === 'cnt_book_sections') {
        if (callCount === 1) {
          return createMockQueryBuilder(existingSection, null);
        } else {
          return createMockQueryBuilder(clearedSection, null);
        }
      }
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Note: null values are preserved in JSON.stringify, unlike undefined
    // This is critical for cascade delete to work
    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        selectedBeat: null,
        selectedDraft: null,
        critiqueCategories: null,
        rewrite: null,
        summary: null,
        currentStep: 'beats',
      }),
    });

    // Act
    const response = await PATCH(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    // Note: Repository maps null → undefined for TypeScript compatibility
    // The important part is that the PATCH request with null values was accepted
    // and processed (unlike undefined which is stripped by JSON.stringify)
    expect(data.section.selectedBeat).toBeUndefined();
    expect(data.section.selectedDraft).toBeUndefined();
    // critiqueCategories maps null → [] in repository
    expect(data.section.critiqueCategories).toEqual([]);
    expect(data.section.rewrite).toBeUndefined();
    expect(data.section.summary).toBeUndefined();
    expect(data.section.currentStep).toBe('beats');
  });

  it('returns 404 when section not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        book_sections: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Updated Name' }),
    });

    // Act
    const response = await PATCH(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Section not found');
  });
});

describe('DELETE /api/books/sections/[sectionId]', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';
  const mockSectionId = 'section-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required'
    });
  });

  it('deletes section successfully', async () => {
    // Arrange
    const existingSection = {
      id: mockSectionId,
      book_id: mockBookId,
      name: 'Chapter 1',
      description: null,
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
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    let callCount = 0;
    mockClient.from = vi.fn((tableName: string) => {
      callCount++;
      if (tableName === 'cnt_book_sections') {
        if (callCount === 1) {
          // loadById
          return createMockQueryBuilder(existingSection, null);
        } else {
          // delete
          return {
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
      }
      if (tableName === 'cnt_books') {
        return createMockQueryBuilder({ id: mockBookId }, null);
      }
      return createMockQueryBuilder();
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
  });

  it('returns 404 when section not found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
      tables: {
        book_sections: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/sections/${mockSectionId}`, {
      method: 'DELETE',
    });

    // Act
    const response = await DELETE(request, createRouteParams(mockSectionId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Section not found');
  });
});
