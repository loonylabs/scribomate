import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

// Silence logger
vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// Mock the lazy-migration helpers — lazy-migrate is tested separately.
const mockEnsureBookHasWorld = vi.fn();
const mockEnsureCharactersFromConcept = vi.fn();
vi.mock('@/lib/services/entities/ensureBookHasWorld', () => ({
  ensureBookHasWorld: (args: unknown) => mockEnsureBookHasWorld(args),
}));
vi.mock('@/lib/services/entities/ensureCharactersFromConcept', () => ({
  ensureCharactersFromConcept: (args: unknown) => mockEnsureCharactersFromConcept(args),
}));

import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';

type EntityJoinRow = {
  role: string | null;
  overrides: unknown;
  cnt_entities: {
    id: string;
    name: string;
    entity_type: string;
    description: string | null;
    data: unknown;
    tags: string[] | null;
  };
};

/**
 * Minimal Supabase mock:
 * - `.from('cnt_book_entities')` resolves entityRowsSequence[callIdx] (thenable)
 * - `.from('cnt_books').select(...).eq(...).single()` resolves bookRow
 */
function makeSupabase(opts: {
  book?: { user_id?: string; title?: string; book_data?: unknown } | null;
  entityRowsSequence?: EntityJoinRow[][];
}): SupabaseClient {
  const entitySequence = opts.entityRowsSequence ?? [[]];
  let entityCallIdx = 0;
  return {
    from: (table: string) => {
      if (table === 'cnt_book_entities') {
        const rows = entitySequence[entityCallIdx] ?? [];
        entityCallIdx += 1;
        const builder: Record<string, unknown> = {
          select: () => builder,
          eq: () => builder,
          then: (resolve: (v: { data: EntityJoinRow[]; error: null }) => void) =>
            resolve({ data: rows, error: null }),
        };
        return builder;
      }
      if (table === 'cnt_books') {
        const builder: Record<string, unknown> = {
          select: () => builder,
          eq: () => builder,
          single: async () => ({ data: opts.book ?? null, error: null }),
        };
        return builder;
      }
      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;
}

function makeEntityRow(
  name: string,
  data: Record<string, unknown> = {},
  role: string | null = null,
  overrides: Record<string, unknown> | null = null,
): EntityJoinRow {
  return {
    role,
    overrides,
    cnt_entities: {
      id: `id-${name}`,
      name,
      entity_type: 'character',
      description: null,
      data,
      tags: null,
    },
  };
}

describe('loadBookCharacterDetails (schema-split: persona/visual sub-objects)', () => {
  beforeEach(() => {
    mockEnsureBookHasWorld.mockReset();
    mockEnsureCharactersFromConcept.mockReset();
  });

  it('maps cnt_entities rows onto CharacterDetail with split persona/visual sub-objects', async () => {
    const supabase = makeSupabase({
      entityRowsSequence: [[
        makeEntityRow('Turbosahne', {
          gender: 'male',
          species: 'frog',
          isProtagonist: true,
          persona: {
            traits: ['cheeky', 'loud'],
            speakingStyle: 'frech, laut',
          },
          visual: {
            appearance: 'green, tall',
            bodyType: 'slim',
          },
        }),
      ]],
    });
    const chars = await loadBookCharacterDetails('book-1', supabase);
    expect(chars).toHaveLength(1);
    expect(chars[0].name).toBe('Turbosahne');
    expect(chars[0].gender).toBe('male');
    expect(chars[0].species).toBe('frog');
    expect(chars[0].isProtagonist).toBe(true);
    expect(chars[0].traits).toEqual(['cheeky', 'loud']);
    expect(chars[0].speakingStyle).toBe('frech, laut');
    expect(chars[0].appearance).toBe('green, tall');
    expect(chars[0].bodyType).toBe('slim');
  });

  // BOHREN: Critical regression-guard. Legacy data still in passthrough
  // must NOT leak through — only the sub-objects are read.
  it('IGNORES legacy flat traits/appearance when sub-objects are absent', async () => {
    const supabase = makeSupabase({
      entityRowsSequence: [[
        makeEntityRow('Legacy', {
          gender: 'female',
          // ↓ legacy top-level fields (passthrough leftovers, post-Migration these are gone)
          traits: ['DO-NOT-LEAK'],
          appearance: 'DO-NOT-LEAK',
        }),
      ]],
    });
    const chars = await loadBookCharacterDetails('book-1', supabase);
    expect(chars).toHaveLength(1);
    // Identity (flat) IS read
    expect(chars[0].gender).toBe('female');
    // Persona/Visual sub-objects missing → fields stay undefined.
    // The migration MUST be applied before the loader returns valid persona/visual.
    expect(chars[0].traits).toBeUndefined();
    expect(chars[0].appearance).toBeUndefined();
  });

  // BOHREN: Sub-object wins. If both legacy flat AND sub-object are present
  // (pathological mixed state), the sub-object value wins — no silent fallback.
  it('prefers persona.traits over legacy data.traits when both present', async () => {
    const supabase = makeSupabase({
      entityRowsSequence: [[
        makeEntityRow('Mixed', {
          gender: 'male',
          traits: ['legacy-flat'],
          persona: { traits: ['from-sub-object'] },
        }),
      ]],
    });
    const chars = await loadBookCharacterDetails('b', supabase);
    expect(chars[0].traits).toEqual(['from-sub-object']);
  });

  it('coerces loose gender strings onto the enum', async () => {
    const supabase = makeSupabase({
      entityRowsSequence: [[
        makeEntityRow('Alex', { gender: 'non-binary' }),
        makeEntityRow('Sam', { gender: 'weiblich' }),
      ]],
    });
    const chars = await loadBookCharacterDetails('book-1', supabase);
    expect(chars.find((c) => c.name === 'Alex')?.gender).toBe('nonbinary');
    expect(chars.find((c) => c.name === 'Sam')?.gender).toBe('female');
  });

  it('ignores non-character entity rows', async () => {
    const row = makeEntityRow('Londinium');
    row.cnt_entities.entity_type = 'location';
    const supabase = makeSupabase({
      entityRowsSequence: [[row, makeEntityRow('Mira', { gender: 'female' })]],
    });
    const chars = await loadBookCharacterDetails('book-1', supabase);
    expect(chars).toHaveLength(1);
    expect(chars[0].name).toBe('Mira');
  });

  it('returns empty list for Story-Spark-without-init (no entities, no concept)', async () => {
    const supabase = makeSupabase({
      entityRowsSequence: [[]],
      book: { user_id: 'user-1', book_data: { /* no whiteboardStoryConfig */ } },
    });
    const chars = await loadBookCharacterDetails('book-1', supabase);
    expect(chars).toEqual([]);
    expect(mockEnsureCharactersFromConcept).not.toHaveBeenCalled();
  });

  it('returns empty list for a book without entities (no lazy-migrate after R39 phase E)', async () => {
    const supabase = makeSupabase({ entityRowsSequence: [[]] });
    const chars = await loadBookCharacterDetails('book-1', supabase);
    expect(chars).toEqual([]);
  });

  // =========================================================================
  // Override-Merge (cnt_book_entities.overrides) with split sub-objects
  // =========================================================================

  describe('book-override merge (sub-object aware)', () => {
    it('overrides identity flat + visual sub-object fields', async () => {
      const supabase = makeSupabase({
        entityRowsSequence: [[
          makeEntityRow(
            'Max',
            {
              gender: 'male',
              species: 'human',
              age: '30',
              visual: { appearance: 'tall, brown hair' },
            },
            'protagonist',
            {
              age: '20',
              visual: { appearance: 'younger, short hair' },
            },
          ),
        ]],
      });
      const chars = await loadBookCharacterDetails('b1', supabase);
      expect(chars).toHaveLength(1);
      const max = chars[0];
      // Identity-overridden field wins (age flat in overrides)
      expect(max.age).toBe('20');
      // Visual-overridden field wins (appearance under overrides.visual)
      expect(max.appearance).toBe('younger, short hair');
      // Non-overridden flat fields still come from entity base
      expect(max.gender).toBe('male');
      expect(max.species).toBe('human');
    });

    // BOHREN: Persona-override on the sub-object level
    it('overrides persona.traits via overrides.persona.traits', async () => {
      const supabase = makeSupabase({
        entityRowsSequence: [[
          makeEntityRow(
            'Krümel',
            { gender: 'female', persona: { traits: ['base-A', 'base-B'] } },
            null,
            { persona: { traits: ['override-C'] } },
          ),
        ]],
      });
      const chars = await loadBookCharacterDetails('b1', supabase);
      expect(chars[0].traits).toEqual(['override-C']);
    });

    // REGRESSION GUARD (2026-05-05 user-found bug): partial persona override
    // must NOT wipe sibling keys when read back. Editing only `traits` in
    // the modal sends `overrides.persona = { traits: [...] }` — without
    // sub-object deep-merge in the loader, speakingStyle from entity.data
    // would disappear from the read-back result.
    it('REGRESSION GUARD: partial persona override preserves sibling speakingStyle', async () => {
      const supabase = makeSupabase({
        entityRowsSequence: [[
          makeEntityRow(
            'Krümel',
            {
              gender: 'female',
              persona: {
                traits: ['base-A'],
                speakingStyle: 'lebhaft, spitzbübisch',  // only on entity.data
              },
            },
            null,
            { persona: { traits: ['override-C'] } },     // override touches only traits
          ),
        ]],
      });
      const chars = await loadBookCharacterDetails('b1', supabase);
      // traits comes from override (higher layer wins).
      expect(chars[0].traits).toEqual(['override-C']);
      // speakingStyle survives byte-for-byte from entity.data (deep-merge).
      expect(chars[0].speakingStyle).toBe('lebhaft, spitzbübisch');
    });

    // Mirror test for the visual sub-object — same principle.
    it('REGRESSION GUARD: partial visual override preserves sibling clothing', async () => {
      const supabase = makeSupabase({
        entityRowsSequence: [[
          makeEntityRow(
            'Krümel',
            {
              gender: 'female',
              visual: {
                appearance: 'small mouse',
                clothing: 'tiny backpack',
                bodyType: 'petite',
              },
            },
            null,
            { visual: { appearance: 'overridden mouse description' } },
          ),
        ]],
      });
      const chars = await loadBookCharacterDetails('b1', supabase);
      expect(chars[0].appearance).toBe('overridden mouse description');
      expect(chars[0].clothing).toBe('tiny backpack');  // preserved
      expect(chars[0].bodyType).toBe('petite');           // preserved
    });

    it('leaves entity.data intact when overrides is null or empty', async () => {
      const supabase = makeSupabase({
        entityRowsSequence: [[
          makeEntityRow('Alice', { gender: 'female', age: '25' }, null, null),
          makeEntityRow('Bob', { gender: 'male', age: '40' }, null, {}),
        ]],
      });
      const chars = await loadBookCharacterDetails('b1', supabase);
      expect(chars.find((c) => c.name === 'Alice')?.age).toBe('25');
      expect(chars.find((c) => c.name === 'Bob')?.age).toBe('40');
    });

    it('coerces an overridden gender via coerceGender', async () => {
      const supabase = makeSupabase({
        entityRowsSequence: [[
          makeEntityRow('Chris', { gender: 'male' }, null, { gender: 'non-binary' }),
        ]],
      });
      const chars = await loadBookCharacterDetails('b1', supabase);
      expect(chars[0].gender).toBe('nonbinary');
    });
  });

  it('does not run lazy-migrate when entities already exist', async () => {
    const supabase = makeSupabase({
      entityRowsSequence: [[makeEntityRow('Existing', { gender: 'male' })]],
    });
    const chars = await loadBookCharacterDetails('book-1', supabase);
    expect(chars).toHaveLength(1);
    expect(mockEnsureCharactersFromConcept).not.toHaveBeenCalled();
    expect(mockEnsureBookHasWorld).not.toHaveBeenCalled();
  });

});
