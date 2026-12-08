/**
 * Tests for BookDataRepository — updateMomentImage() and updateCharacterImage()
 *
 * Verifies the backend-authoritative book_data writes for image export completion.
 * Uses a mocked Supabase client to test the updater logic without DB calls.
 *
 * @since Backend Image Persistence v1.0
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

// Mock logger to suppress output
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { BookDataRepository } from '@/repositories/book-data.repository';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

// --- Test helpers ---

function createMockSupabase(bookData: Record<string, unknown>) {
  let capturedUpdate: unknown = null;

  const mockClient = {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { book_data: bookData, world_id: null },
            error: null,
          }),
        }),
      }),
      update: vi.fn().mockImplementation((data: unknown) => {
        capturedUpdate = data;
        return {
          eq: vi.fn().mockResolvedValue({ error: null }),
        };
      }),
    }),
    getCapturedUpdate: () => capturedUpdate,
  };

  return mockClient;
}

const IMAGE_DATA = {
  storagePath: 'user1/book1/moments/m1/img.png',
  imageUrl: '/api/storage/proxy?id=abc',
  prompt: 'A dragon flying over a castle',
  generatedAt: '2026-02-17T12:00:00.000Z',
};

const CHARACTER_IMAGE_DATA = {
  storagePath: 'user1/book1/characters/c1/img.png',
  imageUrl: '/api/storage/proxy?id=xyz',
  prompt: 'Full-body portrait of a young wizard',
  generatedAt: '2026-02-17T12:00:00.000Z',
};

// --- updateMomentImage ---

describe('BookDataRepository.updateMomentImage', () => {
  const SECTION_ID = 'section-1';
  const MOMENT_ID = 'moment-1';
  const BOOK_ID = 'book-1';

  test('sets image data on the correct moment', async () => {
    const bookData = {
      illustration: {
        styleTags: ['fantasy'],
        sections: {
          [SECTION_ID]: {
            moments: [
              { id: MOMENT_ID, title: 'Dragon scene', description: 'A dragon' },
              { id: 'moment-2', title: 'Castle scene', description: 'A castle' },
            ],
          },
        },
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateMomentImage(BOOK_ID, SECTION_ID, MOMENT_ID, IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    expect(captured).toBeTruthy();

    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedSections = updatedIllustration.sections as Record<string, unknown>;
    const updatedSection = updatedSections[SECTION_ID] as { moments: Array<Record<string, unknown>> };

    // Target moment has image set
    expect(updatedSection.moments[0].image).toEqual(IMAGE_DATA);

    // Other moment is untouched
    expect(updatedSection.moments[1].image).toBeUndefined();
  });

  test('preserves existing moment fields when setting image', async () => {
    const bookData = {
      illustration: {
        sections: {
          [SECTION_ID]: {
            moments: [
              {
                id: MOMENT_ID,
                title: 'Dragon scene',
                description: 'A dragon flies',
                optimizedPrompt: 'existing prompt',
                characterIds: ['char-1'],
              },
            ],
          },
        },
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateMomentImage(BOOK_ID, SECTION_ID, MOMENT_ID, IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedSections = updatedIllustration.sections as Record<string, unknown>;
    const updatedSection = updatedSections[SECTION_ID] as { moments: Array<Record<string, unknown>> };

    expect(updatedSection.moments[0].title).toBe('Dragon scene');
    expect(updatedSection.moments[0].optimizedPrompt).toBe('existing prompt');
    expect(updatedSection.moments[0].characterIds).toEqual(['char-1']);
    expect(updatedSection.moments[0].image).toEqual(IMAGE_DATA);
  });

  test('no-op when section not found', async () => {
    const bookData = {
      illustration: {
        sections: {
          'other-section': { moments: [{ id: MOMENT_ID }] },
        },
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateMomentImage(BOOK_ID, SECTION_ID, MOMENT_ID, IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedSections = updatedIllustration.sections as Record<string, unknown>;

    // Original section untouched, no new section created
    expect(updatedSections[SECTION_ID]).toBeUndefined();
    expect(updatedSections['other-section']).toBeDefined();
  });

  test('no-op when moment not found in section', async () => {
    const bookData = {
      illustration: {
        sections: {
          [SECTION_ID]: {
            moments: [{ id: 'different-moment', title: 'Other' }],
          },
        },
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateMomentImage(BOOK_ID, SECTION_ID, MOMENT_ID, IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedSections = updatedIllustration.sections as Record<string, unknown>;
    const updatedSection = updatedSections[SECTION_ID] as { moments: Array<Record<string, unknown>> };

    // Existing moment untouched
    expect(updatedSection.moments[0].image).toBeUndefined();
  });

  test('no-op when illustration has no sections', async () => {
    const bookData = { illustration: { styleTags: ['fantasy'] } };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateMomentImage(BOOK_ID, SECTION_ID, MOMENT_ID, IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;

    // styleTags preserved, no sections added
    expect(updatedIllustration.styleTags).toEqual(['fantasy']);
  });

  test('preserves other sections when updating one', async () => {
    const bookData = {
      illustration: {
        sections: {
          [SECTION_ID]: {
            moments: [{ id: MOMENT_ID, title: 'Target' }],
          },
          'section-2': {
            moments: [{ id: 'moment-x', title: 'Other section' }],
          },
        },
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateMomentImage(BOOK_ID, SECTION_ID, MOMENT_ID, IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedSections = updatedIllustration.sections as Record<string, unknown>;

    // Other section untouched
    const otherSection = updatedSections['section-2'] as { moments: Array<Record<string, unknown>> };
    expect(otherSection.moments[0].title).toBe('Other section');
    expect(otherSection.moments[0].image).toBeUndefined();
  });

  test('includes aspectRatio when provided', async () => {
    const bookData = {
      illustration: {
        sections: {
          [SECTION_ID]: {
            moments: [{ id: MOMENT_ID }],
          },
        },
      },
    };

    const imageDataWithAspect = { ...IMAGE_DATA, aspectRatio: '16:9' };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateMomentImage(BOOK_ID, SECTION_ID, MOMENT_ID, imageDataWithAspect);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedSections = updatedIllustration.sections as Record<string, unknown>;
    const updatedSection = updatedSections[SECTION_ID] as { moments: Array<Record<string, unknown>> };
    const image = updatedSection.moments[0].image as Record<string, unknown>;

    expect(image.aspectRatio).toBe('16:9');
  });
});

// --- updateCharacterImage ---

describe('BookDataRepository.updateCharacterImage', () => {
  const CHAR_ID = 'char-1';
  const BOOK_ID = 'book-1';

  test('sets image data on the correct character', async () => {
    const bookData = {
      illustration: {
        characters: [
          { id: CHAR_ID, entityId: 'ent-1', source: 'whiteboard' },
          { id: 'char-2', entityId: 'ent-2', source: 'whiteboard' },
        ],
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateCharacterImage(BOOK_ID, CHAR_ID, CHARACTER_IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedChars = updatedIllustration.characters as Array<Record<string, unknown>>;

    // R40: image lives under defaultRender for no-variant writes
    expect((updatedChars[0].defaultRender as { image?: unknown }).image).toEqual(CHARACTER_IMAGE_DATA);
    expect(updatedChars[1].defaultRender).toBeUndefined();
  });

  test('sets optimizedPrompt via additionalFields', async () => {
    const bookData = {
      illustration: {
        characters: [
          { id: CHAR_ID, entityId: 'ent-1', source: 'whiteboard' },
        ],
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateCharacterImage(BOOK_ID, CHAR_ID, CHARACTER_IMAGE_DATA, {
      optimizedPrompt: 'Full-body portrait optimized',
    });

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedChars = updatedIllustration.characters as Array<Record<string, unknown>>;

    // R40: both image and optimizedPrompt live under defaultRender
    const render = updatedChars[0].defaultRender as { image?: unknown; optimizedPrompt?: unknown };
    expect(render.image).toEqual(CHARACTER_IMAGE_DATA);
    expect(render.optimizedPrompt).toBe('Full-body portrait optimized');
  });

  test('preserves existing character fields', async () => {
    const bookData = {
      illustration: {
        characters: [
          {
            id: CHAR_ID,
            entityId: 'ent-1',
            source: 'book-creator',
            // Pre-existing render artefact that must NOT be wiped by the update
            defaultRender: { referenceImagePath: 'refs/ident-1.png' },
          },
        ],
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateCharacterImage(BOOK_ID, CHAR_ID, CHARACTER_IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedChars = updatedIllustration.characters as Array<Record<string, unknown>>;

    // R40: canonical identity (name/details) lives on cnt_entities now.
    // The overlay only preserves slim fields + merged defaultRender.
    expect(updatedChars[0].entityId).toBe('ent-1');
    expect(updatedChars[0].source).toBe('book-creator');
    const render = updatedChars[0].defaultRender as { image?: unknown; referenceImagePath?: unknown };
    expect(render.image).toEqual(CHARACTER_IMAGE_DATA);
    expect(render.referenceImagePath).toBe('refs/ident-1.png');
  });

  test('no-op when character not found', async () => {
    const bookData = {
      illustration: {
        characters: [
          { id: 'other-char', name: 'Bodo' },
        ],
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateCharacterImage(BOOK_ID, CHAR_ID, CHARACTER_IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;
    const updatedChars = updatedIllustration.characters as Array<Record<string, unknown>>;

    // Other character untouched
    expect(updatedChars[0].image).toBeUndefined();
  });

  test('no-op when characters array missing', async () => {
    const bookData = { illustration: { styleTags: ['fantasy'] } };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateCharacterImage(BOOK_ID, CHAR_ID, CHARACTER_IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const updatedIllustration = captured.book_data.illustration as Record<string, unknown>;

    // styleTags preserved, no characters added
    expect(updatedIllustration.styleTags).toEqual(['fantasy']);
    expect(updatedIllustration.characters).toBeUndefined();
  });

  test('bumps _meta.saveCount', async () => {
    const bookData = {
      _meta: { version: '3.0', saveCount: 5 },
      illustration: {
        characters: [{ id: CHAR_ID, name: 'Romy' }],
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateCharacterImage(BOOK_ID, CHAR_ID, CHARACTER_IMAGE_DATA);

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const meta = captured.book_data._meta as Record<string, unknown>;

    expect(meta.saveCount).toBe(6);
    expect(meta.version).toBe('3.0');
  });
});

// --- updateIllustrationFields ---

describe('BookDataRepository.updateIllustrationFields', () => {
  const BOOK_ID = 'book-1';

  test('merges new fields into existing illustration without wiping siblings', async () => {
    const bookData = {
      illustration: {
        styleTags: ['fantasy'],
        characters: [{ id: 'c1', name: 'Romy' }],
        sections: { 's1': { moments: [] } },
        audio: { 's1': { url: 'audio.mp3' } },
        videoDirector: { scenes: [] },
        sttTimestamps: { 's1': { words: [] } },
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateIllustrationFields(BOOK_ID, {
      styleTags: ['watercolor', 'pastel'],
      characters: [{ id: 'c1', name: 'Romy', image: { url: 'img.png' } }],
    });

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const ill = captured.book_data.illustration as Record<string, unknown>;

    // Updated fields
    expect(ill.styleTags).toEqual(['watercolor', 'pastel']);
    expect((ill.characters as any[])[0].image).toEqual({ url: 'img.png' });

    // Preserved sibling fields
    expect(ill.sections).toEqual({ 's1': { moments: [] } });
    expect(ill.audio).toEqual({ 's1': { url: 'audio.mp3' } });
    expect(ill.videoDirector).toEqual({ scenes: [] });
    expect(ill.sttTimestamps).toEqual({ 's1': { words: [] } });
  });

  test('creates illustration object when none exists', async () => {
    const bookData = { book: { language: 'de' } };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateIllustrationFields(BOOK_ID, {
      styleTags: ['comic'],
    });

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const ill = captured.book_data.illustration as Record<string, unknown>;

    expect(ill.styleTags).toEqual(['comic']);
    // book data preserved
    expect((captured.book_data.book as any).language).toBe('de');
  });

  test('overwrites only the specified key, not the whole illustration', async () => {
    const bookData = {
      illustration: {
        styleTags: ['old-tag'],
        characters: [{ id: 'c1' }],
        momentLayout: { timeline: { scenes: [1, 2, 3] } },
      },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    // Only update sections — styleTags, characters, momentLayout must survive
    await repo.updateIllustrationFields(BOOK_ID, {
      sections: { 's1': { moments: [{ id: 'm1' }] } },
    });

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const ill = captured.book_data.illustration as Record<string, unknown>;

    expect(ill.styleTags).toEqual(['old-tag']);
    expect(ill.characters).toEqual([{ id: 'c1' }]);
    expect(ill.momentLayout).toEqual({ timeline: { scenes: [1, 2, 3] } });
    expect(ill.sections).toEqual({ 's1': { moments: [{ id: 'm1' }] } });
  });

  test('bumps _meta.saveCount', async () => {
    const bookData = {
      _meta: { version: '3.0', saveCount: 10 },
      illustration: { styleTags: ['fantasy'] },
    };

    const mock = createMockSupabase(bookData);
    const repo = new BookDataRepository(mock as unknown as RepositoryClient);

    await repo.updateIllustrationFields(BOOK_ID, { styleTags: ['watercolor'] });

    const captured = mock.getCapturedUpdate() as { book_data: Record<string, unknown> };
    const meta = captured.book_data._meta as Record<string, unknown>;

    expect(meta.saveCount).toBe(11);
  });
});
