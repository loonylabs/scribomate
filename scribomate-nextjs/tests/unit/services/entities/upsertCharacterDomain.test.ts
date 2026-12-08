/**
 * Tests for upsertCharacterVisualData / upsertCharacterPersonaData —
 * the write-policy enforcement layer for the schema split.
 *
 * These tests DRILL DOWN: they reproduce the race-condition that motivated
 * the entire refactor (Visual-extract overwrites Persona-extract's data)
 * and assert the new helper does NOT do that.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const mockEntityCreate = vi.fn();
const mockEntityUpdate = vi.fn();
const mockEntityLoadByType = vi.fn();
const mockPivotCreate = vi.fn();
const mockPivotIsLinked = vi.fn();

vi.mock('@/repositories/entity.repository', () => ({
  EntityRepository: class MockEntityRepository {
    create = mockEntityCreate;
    update = mockEntityUpdate;
    loadByType = mockEntityLoadByType;
  },
}));

vi.mock('@/repositories/book-entity.repository', () => ({
  BookEntityRepository: class MockBookEntityRepository {
    create = mockPivotCreate;
    isLinked = mockPivotIsLinked;
  },
}));

import {
  upsertCharacterVisualData,
  upsertCharacterPersonaData,
} from '@/lib/services/entities/upsertCharacterDomain';
import type { Entity } from '@/types/ScribomateBookData';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

const FAKE_SUPABASE = {} as RepositoryClient;
const USER_ID = 'user-1';
const WORLD_ID = 'world-1';
const BOOK_ID = 'book-1';

function makeExisting(data: Record<string, unknown>): Entity {
  return {
    id: 'entity-1',
    worldId: WORLD_ID,
    entityType: 'character',
    name: 'Krümel',
    description: 'A cheeky mouse',
    data,
    tags: [],
    displayOrder: 0,
    isTemplate: false,
  };
}

beforeEach(() => {
  mockEntityCreate.mockReset();
  mockEntityUpdate.mockReset();
  mockEntityLoadByType.mockReset();
  mockPivotCreate.mockReset();
  mockPivotIsLinked.mockReset();
});

// =========================================================================
// upsertCharacterVisualData — VISUAL pipeline writes
// =========================================================================

describe('upsertCharacterVisualData', () => {
  it('REGRESSION GUARD: does NOT overwrite existing data.persona on update', async () => {
    // The original race-bug — Visual-extract destroyed persona.traits.
    // This test reproduces that exact scenario and asserts the persona
    // sub-object survives untouched.
    const existingPersona = {
      traits: ['gerissen', 'mutig', 'vorausschauend'],
      speakingStyle: 'lebhaft, spitzbübisch',
      sourceUseCase: 'extract-character-persona',
      updatedAt: '2026-04-19T10:00:00Z',
    };
    mockEntityLoadByType.mockResolvedValue([
      makeExisting({
        species: 'Maus',
        gender: 'female',
        persona: existingPersona,
      }),
    ]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: {
        appearance: 'small, light-footed mouse',
        bodyType: 'petite',
      },
    });

    expect(mockEntityUpdate).toHaveBeenCalledTimes(1);
    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    // Persona MUST be preserved byte-for-byte.
    expect(writtenData.persona).toEqual(existingPersona);
    // Visual gets the new fields.
    expect(writtenData.visual.appearance).toBe('small, light-footed mouse');
    expect(writtenData.visual.bodyType).toBe('petite');
    // Visual sourceUseCase is auto-set.
    expect(writtenData.visual.sourceUseCase).toBe('extract-character-visual');
    expect(writtenData.visual.updatedAt).toBeDefined();
  });

  it('REGRESSION GUARD: does NOT overwrite entity-root description', async () => {
    // Old code wrote `description: c.visualDescription` on entity-root,
    // wiping the rich Story-Domain prose written by Persona-extract.
    mockEntityLoadByType.mockResolvedValue([makeExisting({})]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: { appearance: 'tiny mouse' },
    });

    const updateCall = mockEntityUpdate.mock.calls[0][2];
    expect(updateCall.description).toBeUndefined();
  });

  it('Identity write-if-leer: existing gender wins over incoming', async () => {
    mockEntityLoadByType.mockResolvedValue([
      makeExisting({ gender: 'female', species: 'Maus' }),
    ]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: { appearance: 'tiny mouse' },
      identity: {
        gender: 'male',  // LLM hallucination — must NOT win
        species: 'rabbit',
        age: '3',
      },
    });

    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    expect(writtenData.gender).toBe('female');  // Existing wins
    expect(writtenData.species).toBe('Maus');   // Existing wins
    expect(writtenData.age).toBe('3');           // Was empty → gets filled
  });

  it('Identity write-if-leer: empty existing fields get filled', async () => {
    mockEntityLoadByType.mockResolvedValue([makeExisting({})]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: { appearance: 'tiny mouse' },
      identity: { gender: 'female', species: 'Maus' },
    });

    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    expect(writtenData.gender).toBe('female');
    expect(writtenData.species).toBe('Maus');
  });

  it('Visual deep-merge: existing visual keys preserved when not overridden', async () => {
    mockEntityLoadByType.mockResolvedValue([
      makeExisting({
        visual: {
          appearance: 'old appearance',
          clothing: 'a backpack',
          distinctiveFeatures: 'a silver spoon',
          sourceUseCase: 'extract-character-visual',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      }),
    ]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: { appearance: 'new appearance' },  // only this changed
    });

    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    expect(writtenData.visual.appearance).toBe('new appearance');  // overridden
    expect(writtenData.visual.clothing).toBe('a backpack');           // preserved
    expect(writtenData.visual.distinctiveFeatures).toBe('a silver spoon');  // preserved
  });

  it('Empty/null incoming visual values are dropped (no clobber)', async () => {
    mockEntityLoadByType.mockResolvedValue([
      makeExisting({
        visual: { appearance: 'old appearance', clothing: 'old clothing' },
      }),
    ]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: { appearance: '', clothing: undefined, bodyType: 'slim' },
    });

    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    expect(writtenData.visual.appearance).toBe('old appearance');  // empty string dropped
    expect(writtenData.visual.clothing).toBe('old clothing');       // undefined dropped
    expect(writtenData.visual.bodyType).toBe('slim');                // new value applied
  });

  it('Create path: persona sub-object is absent (not initialized empty)', async () => {
    mockEntityLoadByType.mockResolvedValue([]);
    mockEntityCreate.mockImplementation(async (input) => ({
      id: 'new-entity',
      data: input.data,
      name: input.name,
    }));
    mockPivotIsLinked.mockResolvedValue(false);
    mockPivotCreate.mockResolvedValue({});

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'NewCharacter',
      visual: { appearance: 'tall' },
    });

    const createCall = mockEntityCreate.mock.calls[0][0];
    expect(createCall.data.persona).toBeUndefined();
    expect(createCall.data.visual.appearance).toBe('tall');
    expect(createCall.description).toBeUndefined();
  });
});

// =========================================================================
// upsertCharacterPersonaData — PERSONA pipeline writes
// =========================================================================

describe('upsertCharacterPersonaData', () => {
  it('REGRESSION GUARD: does NOT overwrite existing data.visual on update', async () => {
    const existingVisual = {
      appearance: 'small mouse',
      clothing: 'a backpack',
      sourceUseCase: 'extract-character-visual',
      updatedAt: '2026-04-19T10:00:00Z',
    };
    mockEntityLoadByType.mockResolvedValue([
      makeExisting({
        species: 'Maus',
        gender: 'female',
        visual: existingVisual,
      }),
    ]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterPersonaData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      persona: { traits: ['gerissen', 'mutig'], speakingStyle: 'lebhaft' },
    });

    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    expect(writtenData.visual).toEqual(existingVisual);  // untouched
    expect(writtenData.persona.traits).toEqual(['gerissen', 'mutig']);
    expect(writtenData.persona.speakingStyle).toBe('lebhaft');
    expect(writtenData.persona.sourceUseCase).toBe('extract-character-persona');
  });

  it('Persona OWNS entity-root description: writes it on every call', async () => {
    mockEntityLoadByType.mockResolvedValue([
      makeExisting({ persona: { traits: ['old'] } }),
    ]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
      description: updates.description,
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterPersonaData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      description: 'Krümel ist eine kleine, gerissene Maus mit listigen Augen.',
      persona: { traits: ['gerissen'] },
    });

    const updateCall = mockEntityUpdate.mock.calls[0][2];
    expect(updateCall.description).toBe('Krümel ist eine kleine, gerissene Maus mit listigen Augen.');
  });

  it('Persona deep-merge: existing speakingStyle preserved if incoming has only traits', async () => {
    mockEntityLoadByType.mockResolvedValue([
      makeExisting({
        persona: {
          traits: ['old-trait'],
          speakingStyle: 'lebhaft, spitzbübisch',
          sourceUseCase: 'extract-character-persona',
        },
      }),
    ]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterPersonaData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      persona: { traits: ['new-trait'] },  // only traits in incoming
    });

    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    expect(writtenData.persona.traits).toEqual(['new-trait']);
    expect(writtenData.persona.speakingStyle).toBe('lebhaft, spitzbübisch');  // preserved
  });
});

// =========================================================================
// existingEntities cache parameter (perf optimisation)
//
// Both helpers accept an optional pre-loaded character list. In batch
// loops (route domainPersistence, pipeline phases) the caller loads
// once and passes it to every iteration to avoid N×loadByType. These
// tests verify the cache path actually skips the DB load AND still
// finds the match correctly.
// =========================================================================

describe('upsertCharacterVisualData — existingEntities cache', () => {
  it('SKIPS loadByType when existingEntities is supplied', async () => {
    const cached = [makeExisting({ visual: { appearance: 'old' } })];
    // Intentional: don't mock loadByType — if the helper calls it, it
    // returns undefined and the test would crash on .find. The test
    // passes only when loadByType is NOT called.
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: { appearance: 'new' },
      existingEntities: cached,
    });

    expect(mockEntityLoadByType).not.toHaveBeenCalled();
    expect(mockEntityUpdate).toHaveBeenCalledTimes(1);
  });

  it('CALLS loadByType when existingEntities is omitted (legacy path unchanged)', async () => {
    mockEntityLoadByType.mockResolvedValue([makeExisting({ visual: { appearance: 'old' } })]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      visual: { appearance: 'new' },
    });

    expect(mockEntityLoadByType).toHaveBeenCalledOnce();
    expect(mockEntityUpdate).toHaveBeenCalledTimes(1);
  });

  it('cache HIT: matches existing entity by normalized name → update path', async () => {
    const cached = [
      makeExisting({ visual: { appearance: 'old' } }),  // name=Krümel
    ];
    mockEntityUpdate.mockImplementation(async (id, _userId, updates) => ({
      id,
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'krümel',  // different casing — normalizeName handles it
      visual: { appearance: 'new' },
      existingEntities: cached,
    });

    expect(mockEntityUpdate).toHaveBeenCalledOnce();
    expect(mockEntityUpdate.mock.calls[0][0]).toBe('entity-1');
    expect(mockEntityCreate).not.toHaveBeenCalled();
  });

  it('cache MISS: no name match → create path', async () => {
    const cached = [makeExisting({ visual: { appearance: 'A' } })];  // name=Krümel
    mockEntityCreate.mockImplementation(async (input) => ({
      id: 'new-entity',
      data: input.data,
      name: input.name,
    }));
    mockPivotIsLinked.mockResolvedValue(false);
    mockPivotCreate.mockResolvedValue({});

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Mausi',  // not in cached list
      visual: { appearance: 'tiny mouse' },
      existingEntities: cached,
    });

    expect(mockEntityLoadByType).not.toHaveBeenCalled();
    expect(mockEntityUpdate).not.toHaveBeenCalled();
    expect(mockEntityCreate).toHaveBeenCalledOnce();
  });

  it('empty existingEntities array still skips loadByType (treats as authoritative cache)', async () => {
    mockEntityCreate.mockImplementation(async (input) => ({
      id: 'new-entity',
      data: input.data,
      name: input.name,
    }));
    mockPivotIsLinked.mockResolvedValue(false);
    mockPivotCreate.mockResolvedValue({});

    await upsertCharacterVisualData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'AnyName',
      visual: { appearance: 'X' },
      existingEntities: [],
    });

    expect(mockEntityLoadByType).not.toHaveBeenCalled();
    expect(mockEntityCreate).toHaveBeenCalledOnce();
  });
});

describe('upsertCharacterPersonaData — existingEntities cache', () => {
  it('SKIPS loadByType when existingEntities is supplied', async () => {
    const cached = [makeExisting({ persona: { traits: ['old'] } })];
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterPersonaData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      persona: { traits: ['new'] },
      existingEntities: cached,
    });

    expect(mockEntityLoadByType).not.toHaveBeenCalled();
    expect(mockEntityUpdate).toHaveBeenCalledTimes(1);
  });

  it('CALLS loadByType when existingEntities is omitted (legacy path unchanged)', async () => {
    mockEntityLoadByType.mockResolvedValue([makeExisting({ persona: { traits: ['old'] } })]);
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterPersonaData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      persona: { traits: ['new'] },
    });

    expect(mockEntityLoadByType).toHaveBeenCalledOnce();
    expect(mockEntityUpdate).toHaveBeenCalledTimes(1);
  });

  it('SCHREIB-POLITIK survives the cache path: pre-existing visual not touched', async () => {
    // Cross-cutting test: existingEntities + persona-write must still
    // honor domain-isolation. Identity flat fields and visual sub-object
    // must survive a persona update via the cached path.
    const sentinelVisual = {
      appearance: 'CACHE-PATH-SENTINEL',
      sourceUseCase: 'extract-character-visual',
    };
    const cached = [
      makeExisting({
        gender: 'female',
        species: 'Maus',
        visual: sentinelVisual,
      }),
    ];
    mockEntityUpdate.mockImplementation(async (_id, _userId, updates) => ({
      id: 'entity-1',
      data: updates.data,
      name: 'Krümel',
    }));
    mockPivotIsLinked.mockResolvedValue(true);

    await upsertCharacterPersonaData({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      worldId: WORLD_ID,
      bookId: BOOK_ID,
      name: 'Krümel',
      persona: { traits: ['neugierig'] },
      existingEntities: cached,
    });

    const writtenData = mockEntityUpdate.mock.calls[0][2].data;
    // Cache-path: visual sentinel survives byte-for-byte.
    expect(writtenData.visual).toEqual(sentinelVisual);
    // Identity flat fields preserved (write-if-empty).
    expect(writtenData.gender).toBe('female');
    expect(writtenData.species).toBe('Maus');
    // Persona was written.
    expect(writtenData.persona.traits).toEqual(['neugierig']);
  });
});
