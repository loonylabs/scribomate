/**
 * Illustration API Route Tests
 * PATCH /api/books/:bookId/illustration - Atomic merge of partial IllustrationData
 *
 * Tests the race condition fix for parallel operations (character image generation + moment extraction).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/books/[bookId]/illustration/route';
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

describe('PATCH /api/books/:bookId/illustration', () => {
  const mockUserId = 'user-123';
  const mockBookId = 'book-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ characters: [] }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Authentication required',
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

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ characters: [] }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toBe('Book not found');
  });

  it('merges styleReferenceIds into existing illustration data', async () => {
    // Arrange
    const existingBookData = {
      illustration: {
        characters: [{ id: 'char-1', entityId: 'ent-1', source: 'whiteboard' }],
        sections: { 'section-1': { moments: [], extractedAt: '2024-01-01' } },
      },
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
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
                data: { id: mockBookId },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ styleReferenceIds: ['ref-1'] }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    // styleReferenceIds should be set
    expect(data.data.illustration.styleReferenceIds).toEqual(['ref-1']);
    // characters should be preserved (not overwritten)
    expect(data.data.illustration.characters).toEqual([{ id: 'char-1', entityId: 'ent-1', source: 'whiteboard' }]);
    // sections should be preserved
    expect(data.data.illustration.sections).toHaveProperty('section-1');
  });

  it('merges characters without affecting sections (race condition fix)', async () => {
    // Arrange - simulates character image completion while moments exist
    const existingBookData = {
      illustration: {

        characters: [{ id: 'char-1', entityId: 'ent-1', source: 'whiteboard' }],
        sections: {
          'section-1': {
            moments: [{ id: 'moment-1', title: 'Battle Scene' }],
            extractedAt: '2024-01-01',
          },
        },
      },
    };

    // R40: the sanitizer keeps only the slim overlay shape on PATCH.
    // defaultRender.image is the canonical place for the generated portrait.
    const updatedCharacters = [
      {
        id: 'char-1',
        entityId: 'ent-1',
        source: 'whiteboard',
        defaultRender: {
          image: { storagePath: '/path/to/image.png', imageUrl: 'https://...' },
        },
      },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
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
                data: { id: mockBookId },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ characters: updatedCharacters }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    // Characters should be updated — image now lives under defaultRender (R40)
    expect(data.data.illustration.characters[0].defaultRender?.image).toBeDefined();
    // CRITICAL: Sections/moments should NOT be lost (this was the race condition bug)
    expect(data.data.illustration.sections['section-1'].moments).toHaveLength(1);
    expect(data.data.illustration.sections['section-1'].moments[0].title).toBe('Battle Scene');
  });

  it('merges sections without affecting characters (race condition fix)', async () => {
    // Arrange - simulates moment extraction while character has image
    const existingBookData = {
      illustration: {

        characters: [
          {
            id: 'char-1',
            entityId: 'ent-1',
            source: 'whiteboard',
            defaultRender: {
              image: { storagePath: '/path/to/image.png', imageUrl: 'https://...' },
            },
          },
        ],
        sections: {},
      },
    };

    const newSections = {
      'section-1': {
        moments: [{ id: 'moment-1', title: 'Opening Scene' }],
        extractedAt: '2024-01-02',
      },
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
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
                data: { id: mockBookId },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ sections: newSections }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    // Sections should be added
    expect(data.data.illustration.sections['section-1']).toBeDefined();
    // CRITICAL: Characters should NOT be lost (this was the race condition bug)
    // R40: image now lives under defaultRender
    expect(data.data.illustration.characters[0].defaultRender?.image).toBeDefined();
    expect(data.data.illustration.characters[0].defaultRender.image.storagePath).toBe('/path/to/image.png');
  });

  it('merges sections by key (preserves existing, adds new)', async () => {
    // Arrange - multiple sections, only one being updated
    const existingBookData = {
      illustration: {

        sections: {
          'section-1': {
            moments: [{ id: 'moment-1', title: 'Scene 1' }],
            extractedAt: '2024-01-01',
          },
          'section-2': {
            moments: [{ id: 'moment-2', title: 'Scene 2' }],
            extractedAt: '2024-01-01',
          },
        },
      },
    };

    // Only updating section-3
    const updateSections = {
      'section-3': {
        moments: [{ id: 'moment-3', title: 'New Scene' }],
        extractedAt: '2024-01-02',
      },
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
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
                data: { id: mockBookId },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ sections: updateSections }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    // All sections should be present
    expect(Object.keys(data.data.illustration.sections)).toHaveLength(3);
    expect(data.data.illustration.sections['section-1'].moments[0].title).toBe('Scene 1');
    expect(data.data.illustration.sections['section-2'].moments[0].title).toBe('Scene 2');
    expect(data.data.illustration.sections['section-3'].moments[0].title).toBe('New Scene');
  });

  it('initializes illustration data when none exists', async () => {
    // Arrange - book has no illustration data yet
    const existingBookData = {
      book: { title: 'My Book' },
      // No illustration field
    };

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });

    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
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
                data: { id: mockBookId },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ characters: [{ id: 'char-1', entityId: 'ent-1', source: 'whiteboard' }] }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    // R40: sanitizer keeps only the slim allow-list of keys (id / entityId / source /
    // defaultRender / activeVariantId / variantRenders).
    expect(data.data.illustration.characters).toEqual([
      { id: 'char-1', entityId: 'ent-1', source: 'whiteboard' },
    ]);
    expect(data.data.illustration.sections).toEqual({});
  });

  it('applies momentUpdate to a specific moment without affecting others (race condition fix)', async () => {
    // Arrange - two moments in the same section, update only one via momentUpdate
    const existingBookData = {
      illustration: {

        sections: {
          'section-1': {
            moments: [
              { id: 'moment-1', title: 'Scene 1', image: { storagePath: '/img1.png', imageUrl: 'https://img1', prompt: 'prompt1', generatedAt: '2024-01-01' } },
              { id: 'moment-2', title: 'Scene 2' },
            ],
            extractedAt: '2024-01-01',
          },
        },
      },
    };

    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: { id: mockBookId }, error: null }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({
        momentUpdate: {
          sectionId: 'section-1',
          momentId: 'moment-2',
          image: { storagePath: '/img2.png', imageUrl: 'https://img2', prompt: 'prompt2', generatedAt: '2024-01-02' },
        },
      }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    const moments = data.data.illustration.sections['section-1'].moments;
    expect(moments).toHaveLength(2);
    // CRITICAL: moment-1 image must be preserved (not overwritten!)
    expect(moments[0].id).toBe('moment-1');
    expect(moments[0].image.storagePath).toBe('/img1.png');
    // moment-2 should have the new image
    expect(moments[1].id).toBe('moment-2');
    expect(moments[1].image.storagePath).toBe('/img2.png');
    expect(moments[1].image.imageUrl).toBe('https://img2');
  });

  it('applies momentUpdate optimizedPrompt without affecting image', async () => {
    // Arrange - moment has image, update only the prompt
    const existingBookData = {
      illustration: {

        sections: {
          'section-1': {
            moments: [
              { id: 'moment-1', title: 'Scene 1', image: { storagePath: '/img1.png', imageUrl: 'https://img1', prompt: 'old', generatedAt: '2024-01-01' } },
            ],
            extractedAt: '2024-01-01',
          },
        },
      },
    };

    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: { id: mockBookId }, error: null }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({
        momentUpdate: {
          sectionId: 'section-1',
          momentId: 'moment-1',
          optimizedPrompt: 'a beautiful landscape, 4k, cinematic',
        },
      }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    const moment = data.data.illustration.sections['section-1'].moments[0];
    // Image must be preserved
    expect(moment.image.storagePath).toBe('/img1.png');
    // Prompt should be updated
    expect(moment.optimizedPrompt).toBe('a beautiful landscape, 4k, cinematic');
  });

  it('momentUpdate ignores non-existent section gracefully', async () => {
    const existingBookData = {
      illustration: {

        sections: {},
      },
    };

    const mockClient = createMockSupabaseClient({ user: { id: mockUserId } });
    const chain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: mockBookId, book_data: existingBookData, version: 1 },
              error: null,
            }),
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: { id: mockBookId }, error: null }),
            }),
          }),
        }),
      }),
    };
    mockClient.from = vi.fn().mockReturnValue(chain);
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({
        momentUpdate: {
          sectionId: 'non-existent',
          momentId: 'moment-1',
          image: { storagePath: '/img.png', imageUrl: 'https://img', prompt: 'test', generatedAt: '2024-01-01' },
        },
      }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert - should succeed without error, just no changes
    expect(response.status).toBe(200);
    expect(data.data.illustration.sections).toEqual({});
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
              data: { id: mockBookId, book_data: {}, version: 1 },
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

    const request = new NextRequest(`http://localhost/api/books/${mockBookId}/illustration`, {
      method: 'PATCH',
      body: JSON.stringify({ characters: [] }),
    });

    // Act
    const response = await PATCH(request, createContext(mockBookId));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to save illustration data');
  });
});
