// @ts-nocheck
/**
 * GET /api/exports/generation-preview — Minimal API Tests
 * Covers all 4 use cases + error paths + RLS data-leak prevention.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── User / DB mocks ─────────────────────────────────────────────────────

const USER_ID = 'user-123';
const BOOK_ID = '11111111-1111-4111-8111-111111111111';

let bookDataResult: { data: any; error: any } = { data: null, error: null };
let adminJobsResult: { data: any[]; error: any } = { data: [], error: null };
// R40: loadCharacterContext queries cnt_book_entities.single() via the admin
// client. We route admin queries differently based on the target table.
let characterContextResult: { data: any; error: any } = { data: null, error: null };

const mockSupabaseQuery = {
  select: vi.fn(() => mockSupabaseQuery),
  eq: vi.fn(() => mockSupabaseQuery),
  single: vi.fn(() => Promise.resolve(bookDataResult)),
};

const mockSupabaseClient = { from: vi.fn(() => mockSupabaseQuery) };

// Thenable mock — any await on the chain resolves to the configured result.
// Allows the route to terminate on .eq()/.in() instead of forcing a .not() call.
const mockAdminQuery: any = {
  select: vi.fn(() => mockAdminQuery),
  eq: vi.fn(() => mockAdminQuery),
  in: vi.fn(() => mockAdminQuery),
  not: vi.fn(() => mockAdminQuery),
  single: vi.fn(() => Promise.resolve(characterContextResult)),
  then: (resolve: (value: any) => any) => Promise.resolve(adminJobsResult).then(resolve),
};

const mockAdminClient = { from: vi.fn(() => mockAdminQuery) };

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<any>('@/lib/api');
  return {
    ...actual,
    requireAuthWithClient: vi.fn(() =>
      Promise.resolve({ user: { id: USER_ID }, supabase: mockSupabaseClient })
    ),
  };
});

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => mockAdminClient),
}));

vi.mock('@/lib/services/exports/signedUrlHelper', () => ({
  buildSignedImageUrl: vi.fn(async () => 'https://example.com/signed'),
  resolveImageFromMetadata: vi.fn(async () => ({
    url: 'https://example.com/signed',
    storagePath: 'mock/path.png',
  })),
}));

vi.mock('@/lib/config/illustration', () => ({
  getStyleReferenceById: vi.fn((id: string) => ({
    id,
    nameKey: 'x',
    description: 'Test style',
    filename: `${id}.png`,
  })),
  getStyleReferencePublicUrl: vi.fn((filename: string) => `https://example.com/${filename}`),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// ── Imports (AFTER mocks) ───────────────────────────────────────────────
import { GET } from '@/app/api/exports/generation-preview/route';

function makeRequest(query: Record<string, string>): NextRequest {
  const qs = new URLSearchParams(query).toString();
  return new NextRequest(`http://localhost/api/exports/generation-preview?${qs}`);
}

describe('GET /api/exports/generation-preview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bookDataResult = { data: null, error: null };
    adminJobsResult = { data: [], error: null };
    characterContextResult = { data: null, error: null };
  });

  // ── character-generate ────────────────────────────────────────────────

  describe('character-generate', () => {
    it('returns cached prompt when defaultRender.optimizedPrompt exists (R40)', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              styleReferenceIds: ['watercolor-nature'],
              characters: [
                {
                  id: 'char-1',
                  entityId: 'ent-1',
                  source: 'mira-cards',
                  defaultRender: {
                    optimizedPrompt: 'CACHED_PROMPT_VALUE',
                  },
                },
              ],
            },
          },
        },
        error: null,
      };
      characterContextResult = {
        data: {
          overrides: {},
          variants: [],
          cnt_entities: { name: 'Alice', data: {} },
        },
        error: null,
      };

      const res = await GET(
        makeRequest({ useCase: 'character-generate', bookId: BOOK_ID, characterId: 'char-1' })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.useCase).toBe('character-generate');
      expect(body.prompt.status).toBe('cached');
      expect(body.prompt.value).toBe('CACHED_PROMPT_VALUE');
      expect(body.inputs.variantName).toBe('Default');
      expect(body.inputs.detailsReviewed).toBe(true);
      expect(body.inputs.characterName).toBe('Alice');
      expect(body.styleRefs).toHaveLength(1);
      expect(body.styleRefs[0].imageUrl).toContain('example.com');
    });

    it('returns pending inputs when no cached prompt (R40)', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              characters: [
                {
                  id: 'char-1',
                  entityId: 'ent-1',
                  source: 'mira-cards',
                  // No defaultRender → no cached optimizedPrompt → pending
                },
              ],
            },
          },
        },
        error: null,
      };
      characterContextResult = {
        data: {
          overrides: {},
          variants: [],
          cnt_entities: {
            name: 'Alice',
            data: {
              visualDescriptionPrompt: 'A tall red-haired girl',
              age: '10',
              clothing: 'red dress',
            },
          },
        },
        error: null,
      };

      const res = await GET(
        makeRequest({ useCase: 'character-generate', bookId: BOOK_ID, characterId: 'char-1' })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.prompt.status).toBe('pending');
      expect(body.inputs.visualDescription).toBe('A tall red-haired girl');
      expect(body.inputs.details.age).toBe('10');
      expect(body.inputs.characterName).toBe('Alice');
      expect(body.inputs.variantName).toBe('Default');
    });

    it('404 when character not found', async () => {
      bookDataResult = {
        data: { book_data: { illustration: { characters: [] } } },
        error: null,
      };
      const res = await GET(
        makeRequest({ useCase: 'character-generate', bookId: BOOK_ID, characterId: 'missing' })
      );
      expect(res.status).toBe(404);
    });
  });

  // ── character-variant ─────────────────────────────────────────────────

  describe('character-variant', () => {
    it('wraps variationPrompt via buildCharacterVariationPrompt (R40)', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              characters: [
                { id: 'char-1', entityId: 'ent-1', source: 'mira-cards' },
              ],
            },
          },
        },
        error: null,
      };
      characterContextResult = {
        data: {
          overrides: {},
          variants: [],
          cnt_entities: { name: 'Alice', data: {} },
        },
        error: null,
      };
      adminJobsResult = {
        data: [
          {
            id: 'job-1',
            metadata: { image: { storage_path: 'p/q/source.png' } },
          },
        ],
        error: null,
      };

      const res = await GET(
        makeRequest({
          useCase: 'character-variant',
          bookId: BOOK_ID,
          characterId: 'char-1',
          sourceImageStoragePath: 'p/q/source.png',
          variationPrompt: 'make her smile',
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.useCase).toBe('character-variant');
      expect(body.variationPrompt).toBe('make her smile');
      expect(body.finalPrompt).toContain('SOURCE IMAGE');
      expect(body.finalPrompt).toContain('make her smile');
      expect(body.sourceImage.imageUrl).toBe('https://example.com/signed');
      expect(body.context.characterName).toBe('Alice');
    });

    it('404 when source image job missing', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              characters: [
                { id: 'char-1', name: 'Alice', visualDescription: 'girl', source: 'mira-cards' },
              ],
            },
          },
        },
        error: null,
      };
      adminJobsResult = { data: [], error: null };

      const res = await GET(
        makeRequest({
          useCase: 'character-variant',
          bookId: BOOK_ID,
          characterId: 'char-1',
          sourceImageStoragePath: 'missing.png',
          variationPrompt: 'x',
        })
      );
      expect(res.status).toBe(404);
    });

    it('404 when source image is soft-deleted', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              characters: [
                { id: 'char-1', name: 'Alice', visualDescription: 'girl', source: 'mira-cards' },
              ],
            },
          },
        },
        error: null,
      };
      adminJobsResult = {
        data: [
          {
            id: 'job-1',
            metadata: { image: { storage_path: 'p/q/source.png' }, deleted: true },
          },
        ],
        error: null,
      };

      const res = await GET(
        makeRequest({
          useCase: 'character-variant',
          bookId: BOOK_ID,
          characterId: 'char-1',
          sourceImageStoragePath: 'p/q/source.png',
          variationPrompt: 'x',
        })
      );
      expect(res.status).toBe(404);
    });
  });

  // ── moment-generate ───────────────────────────────────────────────────

  describe('moment-generate', () => {
    it('returns cached prompt from moment.optimizedPrompt', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              sections: {
                'sec-1': {
                  moments: [
                    {
                      id: 'mom-1',
                      title: 'Scene',
                      description: 'A scene',
                      optimizedPrompt: 'CACHED_MOMENT_PROMPT',
                      characterIds: [],
                    },
                  ],
                },
              },
            },
          },
        },
        error: null,
      };

      const res = await GET(
        makeRequest({
          useCase: 'moment-generate',
          bookId: BOOK_ID,
          sectionId: 'sec-1',
          momentId: 'mom-1',
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.useCase).toBe('moment-generate');
      expect(body.prompt.status).toBe('cached');
      expect(body.prompt.value).toBe('CACHED_MOMENT_PROMPT');
      expect(body.characterRefs).toEqual([]);
    });
  });

  // ── moment-variant ────────────────────────────────────────────────────

  describe('moment-variant', () => {
    it('uses contextRef wrapper when contextImageStoragePath provided', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              sections: {
                'sec-1': {
                  moments: [{ id: 'mom-1', title: 'x', description: 'y' }],
                },
              },
            },
          },
        },
        error: null,
      };
      adminJobsResult = {
        data: [
          { id: 'job-src', metadata: { image: { storage_path: 'src.png' } } },
          { id: 'job-ctx', metadata: { image: { storage_path: 'ctx.png' } } },
        ],
        error: null,
      };

      const res = await GET(
        makeRequest({
          useCase: 'moment-variant',
          bookId: BOOK_ID,
          sectionId: 'sec-1',
          momentId: 'mom-1',
          sourceImageStoragePath: 'src.png',
          variationPrompt: 'change mood',
          contextImageStoragePath: 'ctx.png',
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.contextRef).not.toBeNull();
      expect(body.finalPrompt).toContain('SECOND reference image');
    });

    it('simple wrapper when no contextRef', async () => {
      bookDataResult = {
        data: {
          book_data: {
            illustration: {
              sections: {
                'sec-1': { moments: [{ id: 'mom-1', title: 'x', description: 'y' }] },
              },
            },
          },
        },
        error: null,
      };
      adminJobsResult = {
        data: [{ id: 'job-src', metadata: { image: { storage_path: 'src.png' } } }],
        error: null,
      };

      const res = await GET(
        makeRequest({
          useCase: 'moment-variant',
          bookId: BOOK_ID,
          sectionId: 'sec-1',
          momentId: 'mom-1',
          sourceImageStoragePath: 'src.png',
          variationPrompt: 'change mood',
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.contextRef).toBeNull();
      expect(body.finalPrompt).toContain('SOURCE IMAGE');
      expect(body.finalPrompt).not.toContain('SECOND reference');
    });
  });

  // ── Error cases ───────────────────────────────────────────────────────

  describe('errors', () => {
    it('400 for invalid useCase', async () => {
      const res = await GET(
        makeRequest({ useCase: 'invalid-thing', bookId: BOOK_ID } as any)
      );
      expect(res.status).toBe(400);
    });

    it('400 for missing required query param', async () => {
      const res = await GET(
        makeRequest({ useCase: 'character-generate', bookId: BOOK_ID } as any)
      );
      expect(res.status).toBe(400);
    });
  });

  // ── RLS security ──────────────────────────────────────────────────────

  describe('RLS security', () => {
    it('returns 404 when book does not belong to user (no data leak)', async () => {
      // Simulate: supabase client returns no row (RLS blocks it)
      bookDataResult = { data: null, error: { message: 'No rows' } };
      adminJobsResult = { data: [], error: null };

      const res = await GET(
        makeRequest({ useCase: 'character-generate', bookId: BOOK_ID, characterId: 'char-1' })
      );

      expect(res.status).toBe(404);
      const body = await res.json();
      // Must not leak data
      expect(body).not.toHaveProperty('prompt');
    });
  });
});
