/**
 * EPUB Layout API Route Tests
 *
 * GET /api/books/:bookId/epub-layout
 * PUT /api/books/:bookId/epub-layout
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT } from '@/app/api/books/[bookId]/epub-layout/route';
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

const validEpubLayout = {
  pages: [
    {
      id: 's1-p0',
      pageNumber: 1,
      template: 'image-top' as const,
      text: 'Once upon a time...',
      title: 'Chapter 1',
      imageUrl: 'https://example.com/img1.jpg',
      imageStoragePath: 'images/img1.jpg',
      momentId: 'm1',
      sectionId: 's1',
      imageAspectRatio: '1:1' as const,
    },
    {
      id: 's1-p1',
      pageNumber: 2,
      template: 'text-only' as const,
      text: 'The end.',
      sectionId: 's1',
    },
  ],
  updatedAt: '2025-01-01T00:00:00.000Z',
  autoSplitVersion: 1,
};

describe('GET /api/books/:bookId/epub-layout', () => {
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`);
    const response = await GET(request, createContext(mockBookId));
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 404 when book not found', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'user-1' } });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } }),
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`);
    const response = await GET(request, createContext(mockBookId));
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
  });

  it('returns null when no epub layout exists', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'user-1' } });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: {
                id: mockBookId,
                book_data: { illustration: { styleTags: [], sections: {} } },
              },
              error: null,
            }),
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`);
    const response = await GET(request, createContext(mockBookId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.data.epubLayout).toBeNull();
  });

  it('returns saved epub layout', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: 'user-1' } });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: {
                id: mockBookId,
                book_data: {
                  illustration: {
                    styleTags: [],
                    sections: {},
                    momentLayout: {
                      selectedMoments: {},
                      epubLayout: validEpubLayout,
                    },
                  },
                },
              },
              error: null,
            }),
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`);
    const response = await GET(request, createContext(mockBookId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.data.epubLayout).toEqual(validEpubLayout);
    expect(data.data.epubLayout.pages).toHaveLength(2);
  });
});

describe('PUT /api/books/:bookId/epub-layout', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`, {
      method: 'PUT',
      body: JSON.stringify(validEpubLayout),
    });

    const response = await PUT(request, createContext(mockBookId));
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects invalid template value', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const invalidLayout = {
      ...validEpubLayout,
      pages: [{ ...validEpubLayout.pages[0], template: 'invalid-template' }],
    };

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`, {
      method: 'PUT',
      body: JSON.stringify(invalidLayout),
    });

    const response = await PUT(request, createContext(mockBookId));

    expect(response.status).toBe(400);
  });

  it('saves valid epub layout and preserves existing momentLayout', async () => {
    const existingBookData = {
      illustration: {
        styleTags: ['watercolor'],
        sections: {},
        momentLayout: {
          selectedMoments: { s1: ['m1', 'm2'] },
          momentPlacements: {},
          timeline: { clips: [], audioEdits: {}, transitions: [] },
          updatedAt: '2025-01-01T00:00:00Z',
        },
      },
    };

    let capturedUpdate: Record<string, unknown> | null = null;

    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    const selectChain = {
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              id: mockBookId,
              book_data: existingBookData,
              version: 1,
            },
            error: null,
          }),
        }),
      }),
    };

    const updateChain = {
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId },
              error: null,
            }),
          }),
        }),
      }),
    };

    mockClient.from = vi.fn().mockImplementation(() => ({
      select: vi.fn().mockReturnValue(selectChain),
      update: vi.fn().mockImplementation((data: Record<string, unknown>) => {
        capturedUpdate = data;
        return updateChain;
      }),
    }));

    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`, {
      method: 'PUT',
      body: JSON.stringify(validEpubLayout),
    });

    const response = await PUT(request, createContext(mockBookId));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.data.epubLayout).toEqual(validEpubLayout);

    // Verify existing momentLayout fields are preserved
    expect(capturedUpdate).not.toBeNull();
    const savedBookData = capturedUpdate!.book_data as Record<string, unknown>;
    const savedIllustration = savedBookData.illustration as Record<string, unknown>;
    const savedMomentLayout = savedIllustration.momentLayout as Record<string, unknown>;

    expect(savedMomentLayout.selectedMoments).toEqual({ s1: ['m1', 'm2'] });
    expect(savedMomentLayout.timeline).toEqual(existingBookData.illustration.momentLayout.timeline);
    expect(savedMomentLayout.epubLayout).toEqual(validEpubLayout);
  });

  it('rejects non-owner access (book not found)', async () => {
    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });

    // First from() call returns OK (validation), second returns null (not owner)
    const callCount = { n: 0 };
    mockClient.from = vi.fn().mockImplementation(() => {
      callCount.n++;
      return {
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
      };
    });

    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/epub-layout`, {
      method: 'PUT',
      body: JSON.stringify(validEpubLayout),
    });

    const response = await PUT(request, createContext(mockBookId));
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
  });
});
