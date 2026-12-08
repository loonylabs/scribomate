/**
 * Tests for enrichWithExistingCharacters — the pre-LLM enrichment hook
 * that loads cnt_entities into body.existingCharacters so the Visual-
 * extract LLM matches by exact name instead of inventing variants
 * ("Mausi" for "Die leuchtende Maus" — "the glowing mouse").
 *
 * Drill-down tests: cover the no-op short-circuits, the happy-path mapping,
 * and the swallow-on-error fallback that keeps the LLM call alive when
 * the DB read is flaky.
 */

import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import type { SupabaseClient } from '@supabase/supabase-js';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';
import { enrichWithExistingCharacters } from '@/lib/services/jobs/orchestrators/helpers/extractCharactersEnrichBody';

const FAKE_SUPABASE = {} as SupabaseClient;

interface MinimalBody {
  bookId?: string;
  existingCharacters?: Array<{ id: string; name: string; description?: string; traits?: string[] }>;
  storyTitle?: string;
}

function makeDetail(overrides: Partial<CharacterDetail> = {}): CharacterDetail {
  return {
    entityId: 'e-1',
    worldId: 'w-1',
    name: 'Krümel',
    description: 'Eine kleine, gerissene Maus.',
    species: 'Maus',
    gender: 'female',
    traits: ['gerissen', 'mutig'],
    isProtagonist: true,
    ...overrides,
  };
}

describe('enrichWithExistingCharacters — no-op short-circuits', () => {
  it('skips when bookId is missing', async () => {
    const loader = vi.fn();
    const body: MinimalBody = { storyTitle: 'X' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out).toBe(body);
    expect(loader).not.toHaveBeenCalled();
  });

  it('skips when body already carries explicit existingCharacters (book-creator wizard)', async () => {
    const loader = vi.fn();
    const body: MinimalBody = {
      bookId: 'b1',
      existingCharacters: [{ id: 'wizard-1', name: 'Max' }],
    };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out).toBe(body);
    expect(loader).not.toHaveBeenCalled();
  });

  it('skips when DB returns zero entities', async () => {
    const loader = vi.fn().mockResolvedValue([]);
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out).toBe(body);
    expect(loader).toHaveBeenCalledWith('b1', FAKE_SUPABASE);
  });
});

describe('enrichWithExistingCharacters — happy path mapping', () => {
  it('injects loaded characters into body.existingCharacters', async () => {
    const loader = vi.fn().mockResolvedValue([
      makeDetail({ name: 'Isa', traits: ['neugierig', 'mutig'] }),
      makeDetail({ entityId: 'e-2', name: 'Der Schatten', traits: ['treu'] }),
      makeDetail({ entityId: 'e-3', name: 'Die leuchtende Maus', traits: ['sanft'] }),
    ]);
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out.existingCharacters).toHaveLength(3);
    expect(out.existingCharacters!.map((c) => c.name)).toEqual([
      'Isa',
      'Der Schatten',
      'Die leuchtende Maus',
    ]);
  });

  it('maps CharacterDetail.entityId → existingCharacters.id', async () => {
    const loader = vi.fn().mockResolvedValue([
      makeDetail({ entityId: 'real-uuid-here', name: 'Krümel' }),
    ]);
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out.existingCharacters![0].id).toBe('real-uuid-here');
  });

  it('falls back to name when entityId is missing (legacy fixtures)', async () => {
    const loader = vi.fn().mockResolvedValue([
      makeDetail({ entityId: undefined, name: 'NoIdChar' }),
    ]);
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out.existingCharacters![0].id).toBe('NoIdChar');
  });

  it('preserves untouched body fields', async () => {
    const loader = vi.fn().mockResolvedValue([makeDetail()]);
    const body: MinimalBody = { bookId: 'b1', storyTitle: 'My Story' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out.storyTitle).toBe('My Story');
    expect(out.bookId).toBe('b1');
  });

  it('defaults missing description to empty string + traits to [] (defensive)', async () => {
    const loader = vi.fn().mockResolvedValue([
      makeDetail({ description: undefined, traits: undefined }),
    ]);
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out.existingCharacters![0].description).toBe('');
    expect(out.existingCharacters![0].traits).toEqual([]);
  });

  it('REGRESSION GUARD: passes gender/species/role/isProtagonist through 1:1 (gender-flip fix)', async () => {
    // Before the fix, the helper only mapped name/description/traits — so
    // the LLM had no canonical identity to anchor to and would happily
    // flip Zibbo from `männlich` (male) to `female`. The mapping must surface
    // every identity field the loader provides.
    const loader = vi.fn().mockResolvedValue([
      makeDetail({
        name: 'Zibbo',
        gender: 'male',
        species: 'Maus',
        role: 'Protagonist',
        isProtagonist: true,
      }),
    ]);
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    const ec = out.existingCharacters![0] as Record<string, unknown>;
    expect(ec.gender).toBe('male');
    expect(ec.species).toBe('Maus');
    expect(ec.role).toBe('Protagonist');
    expect(ec.isProtagonist).toBe(true);
  });
});

describe('enrichWithExistingCharacters — error fallback', () => {
  it('REGRESSION GUARD: swallows loader errors + returns original body unchanged', async () => {
    // The Visual-extract MUST NOT crash on a flaky DB read — it falls
    // back to the unguided mode. The race-bug regression is a fresh
    // book where existing-characters lookup fails AND the LLM picks
    // a fresh name, but that's a Mausi-style risk, not a functional
    // failure. The hook guarantees the LLM call still proceeds.
    const loader = vi.fn().mockRejectedValue(new Error('Connection refused'));
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out).toBe(body);
    expect(out.existingCharacters).toBeUndefined();
  });

  it('handles non-Error rejection (string thrown) gracefully', async () => {
    const loader = vi.fn().mockRejectedValue('plain string error');
    const body: MinimalBody = { bookId: 'b1' };
    const out = await enrichWithExistingCharacters(body, loader, FAKE_SUPABASE);
    expect(out).toBe(body);
  });
});
