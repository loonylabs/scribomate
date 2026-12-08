/**
 * Tests for ensureCharactersFromConcept — schema-split refactor.
 *
 * Schema-Split: writes ONLY into Persona-Domain + Identity-flat fields via
 * upsertCharacterPersonaData. Concept's `appearance` is folded into
 * `description` (Story-Domain prose). NEVER writes into data.visual.* —
 * that's the Visual-extract pipeline's exclusive domain.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const mockUpsert = vi.fn();
vi.mock('@/lib/services/entities/upsertCharacterDomain', () => ({
  upsertCharacterPersonaData: (...args: unknown[]) => mockUpsert(...args),
}));

import { ensureCharactersFromConcept } from '@/lib/services/entities/ensureCharactersFromConcept';
import type { WhiteboardStoryConcept } from '@/shared/types/whiteboard-story.types';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

const FAKE_SUPABASE = {} as RepositoryClient;
const USER_ID = 'user-1';
const BOOK_ID = 'book-1';
const WORLD_ID = 'world-1';

function buildConcept(overrides: Partial<WhiteboardStoryConcept> = {}): WhiteboardStoryConcept {
  return {
    title: 'T',
    genre: { name: 'Test', description: 'Test description' },
    plot: { premise: 'P', keyMoments: ['m1'] },
    sections: [],
    mainCharacter: {
      name: 'Turbosahne',
      description: 'A cheeky frog',
      traits: ['cheeky', 'loud'],
      species: 'frog',
      gender: 'male',
      appearance: 'green, tall',
      speakingStyle: 'loud and cheeky',
    },
    supportingCharacters: [
      {
        name: 'Mira',
        role: 'sidekick',
        description: 'Loyal sidekick',
        traits: ['loyal'],
        gender: 'female',
        species: 'human',
        appearance: 'red hair',
        speakingStyle: 'energetic',
      },
      {
        name: 'Alex',
        role: 'mentor',
        description: 'Wise mentor',
        traits: ['wise'],
        speakingStyle: 'calm',
      }, // no gender → defaults to 'unknown'
    ],
    setting: { name: 'S', description: 'D', atmosphere: 'A' },
    narrativeStyle: {
      tone: 'playful',
      perspective: 'third-person',
      narrativeTechnique: 'linear',
      temporalStructure: 'chronological',
      tense: 'past',
      linguisticStyle: 'simple',
      sentenceComplexity: 'short',
    },
    writingGuidance: { descriptionDensity: 'balanced', avoidances: 'none' },
    ...overrides,
  };
}

describe('ensureCharactersFromConcept', () => {
  beforeEach(() => {
    mockUpsert.mockReset();
    mockUpsert.mockResolvedValue({
      entity: { id: 'e-new', name: 'X' },
      created: true,
      pivotCreated: true,
    });
  });

  it('upserts main character + all supporting characters', async () => {
    const concept = buildConcept();
    const result = await ensureCharactersFromConcept({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      bookId: BOOK_ID,
      worldId: WORLD_ID,
      concept,
    });

    expect(mockUpsert).toHaveBeenCalledTimes(3);
    expect(result.entitiesUpserted).toBe(3);
    expect(result.entitiesCreated).toBe(3);
    expect(result.pivotsCreated).toBe(3);
  });

  it('passes main character with protagonist role and persona+identity (schema-split)', async () => {
    const concept = buildConcept();
    await ensureCharactersFromConcept({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      bookId: BOOK_ID,
      worldId: WORLD_ID,
      concept,
    });

    expect(mockUpsert).toHaveBeenNthCalledWith(1, expect.objectContaining({
      name: 'Turbosahne',
      role: 'protagonist',
      displayOrder: 0,
      // persona-domain only
      persona: expect.objectContaining({
        traits: ['cheeky', 'loud'],
        sourceUseCase: 'manual',
      }),
      // identity-flat
      identity: expect.objectContaining({
        gender: 'male',
        species: 'frog',
        isProtagonist: true,
      }),
    }));
    // appearance is folded into description (Story-Domain prose).
    const firstCall = mockUpsert.mock.calls[0][0];
    expect(firstCall.description).toContain('A cheeky frog');
    expect(firstCall.description).toContain('green, tall');
    // BOHREN: visual-domain MUST NOT be in the upsert input.
    expect(firstCall).not.toHaveProperty('visual');
    expect(firstCall.persona).not.toHaveProperty('appearance');
  });

  it('passes supporting characters as persona+identity, role+appearance into description', async () => {
    const concept = buildConcept();
    await ensureCharactersFromConcept({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      bookId: BOOK_ID,
      worldId: WORLD_ID,
      concept,
    });

    const miraCall = mockUpsert.mock.calls[1][0];
    expect(miraCall.name).toBe('Mira');
    expect(miraCall.displayOrder).toBe(1);
    expect(miraCall.identity).toMatchObject({ gender: 'female', species: 'human', role: 'sidekick' });
    // appearance + role folded into description
    expect(miraCall.description).toContain('red hair');
    expect(miraCall.description).toContain('sidekick');
    // BOHREN: persona has empty traits[] for supporting (no concept-traits)
    expect(miraCall.persona.traits).toEqual([]);

    const alexCall = mockUpsert.mock.calls[2][0];
    expect(alexCall.name).toBe('Alex');
    expect(alexCall.identity).toMatchObject({ gender: 'unknown', role: 'mentor' });
    expect(alexCall.description).toBe('mentor');  // only role, no appearance
  });

  it('coerces gender aliases (non-binary → nonbinary)', async () => {
    const concept = buildConcept({
      mainCharacter: {
        name: 'Sigi',
        description: 'Mysterious figure',
        traits: [],
        gender: 'non-binary',
        speakingStyle: 'cryptic',
      },
      supportingCharacters: [],
    });
    await ensureCharactersFromConcept({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      bookId: BOOK_ID,
      worldId: WORLD_ID,
      concept,
    });

    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(mockUpsert.mock.calls[0][0].identity.gender).toBe('nonbinary');
  });

  it('skips main character without a name', async () => {
    const concept = buildConcept({
      mainCharacter: { name: '', description: 'x', traits: [], speakingStyle: '' },
      supportingCharacters: [],
    });
    const result = await ensureCharactersFromConcept({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      bookId: BOOK_ID,
      worldId: WORLD_ID,
      concept,
    });
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(result.entitiesUpserted).toBe(0);
  });

  it('counts updates vs creates via upsert result flags', async () => {
    mockUpsert
      .mockResolvedValueOnce({ entity: { id: '1', name: 'a' }, created: true, pivotCreated: true })
      .mockResolvedValueOnce({ entity: { id: '2', name: 'b' }, created: false, pivotCreated: false })
      .mockResolvedValueOnce({ entity: { id: '3', name: 'c' }, created: true, pivotCreated: false });

    const result = await ensureCharactersFromConcept({
      supabase: FAKE_SUPABASE,
      userId: USER_ID,
      bookId: BOOK_ID,
      worldId: WORLD_ID,
      concept: buildConcept(),
    });

    expect(result.entitiesUpserted).toBe(3);
    expect(result.entitiesCreated).toBe(2);
    expect(result.pivotsCreated).toBe(1);
  });
});
