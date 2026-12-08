import { describe, it, expect, vi } from 'vitest';
import { resolveSpeakerVoice, pickUnusedVoice, resolveSpeakerVoices } from '@/lib/voice/cascadeResolver';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ELEVENLABS_VOICE_IDS } from '@/lib/voice/adminProviderVoices';

/**
 * Mock Supabase client builder — keeps tests readable.
 * Each ".from(table)" returns a thenable that resolves to mocked data.
 */
function makeSupabase(overrides: {
  book?: { voice_config: unknown; world_id: string | null; series_id: string | null };
  bookEntities?: Array<{ entity_id: string; cnt_entities: { id: string; name: string; voice_config: unknown; entity_type: string } }>;
  world?: { voice_config: unknown };
  series?: { voice_config: unknown };
}, fromSpy?: ((table: string) => void)): SupabaseClient {
  return {
    from: (table: string) => {
      fromSpy?.(table);
      const builder = {
        select: () => builder,
        eq: () => builder,
        single: async () => {
          if (table === 'cnt_books') return { data: overrides.book ?? null, error: null };
          if (table === 'cnt_worlds') return { data: overrides.world ?? null, error: null };
          if (table === 'cnt_series') return { data: overrides.series ?? null, error: null };
          return { data: null, error: null };
        },
        then: undefined as unknown,
      } as unknown as {
        select: () => typeof builder;
        eq: () => typeof builder;
        single: () => Promise<{ data: unknown; error: null }>;
        then?: (resolve: (value: { data: unknown; error: null }) => void) => void;
      };
      // For .eq() without .single() (bookEntities query)
      if (table === 'cnt_book_entities') {
        builder.then = (resolve) => resolve({ data: overrides.bookEntities ?? [], error: null });
      }
      return builder;
    },
  } as unknown as SupabaseClient;
}

describe('pickUnusedVoice', () => {
  it('returns a voice not in the used list', () => {
    const used = ELEVENLABS_VOICE_IDS.slice(0, 2);
    const result = pickUnusedVoice('Tom', used);
    expect(used).not.toContain(result);
  });

  it('is deterministic for the same name', () => {
    const a = pickUnusedVoice('Tom', []);
    const b = pickUnusedVoice('Tom', []);
    expect(a).toBe(b);
  });

  it('wraps around when all catalog voices are used', () => {
    const used = [...ELEVENLABS_VOICE_IDS];
    const result = pickUnusedVoice('ExtraSpeaker', used);
    // Must return one of the catalog voices (wrap-around).
    expect(used).toContain(result);
  });
});

describe('resolveSpeakerVoice', () => {
  it('resolves Narrator from cnt_books.voice_config.narrator', async () => {
    const supabase = makeSupabase({
      book: {
        voice_config: {
          narrator: { voiceName: 'Charon' },
          adhocSpeakers: [],
          updatedAt: '2026-04-17T00:00:00Z',
        },
        world_id: null,
        series_id: null,
      },
    });
    const result = await resolveSpeakerVoice('Narrator', { bookId: 'b1' }, supabase);
    expect(result.voice).toBe('Charon');
    expect(result.source).toBe('narrator');
  });

  it('resolves Narrator with case-insensitive match', async () => {
    const supabase = makeSupabase({
      book: {
        voice_config: { narrator: { voiceName: 'Kore' }, adhocSpeakers: [], updatedAt: '' },
        world_id: null, series_id: null,
      },
    });
    const result = await resolveSpeakerVoice('narrator', { bookId: 'b1' }, supabase);
    expect(result.voice).toBe('Kore');
    expect(result.source).toBe('narrator');
  });

  it('resolves named character from linked entity voice_config', async () => {
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: null, series_id: null },
      bookEntities: [{
        entity_id: 'e1',
        cnt_entities: {
          id: 'e1', name: 'Tom', entity_type: 'character',
          voice_config: { voiceName: 'Puck', updatedAt: '' },
        },
      }],
    });
    const result = await resolveSpeakerVoice('Tom', { bookId: 'b1' }, supabase);
    expect(result.voice).toBe('Puck');
    expect(result.source).toBe('entity');
  });

  it('falls back to adhocSpeakers when no entity match', async () => {
    const supabase = makeSupabase({
      book: {
        voice_config: {
          narrator: { voiceName: 'Charon' },
          adhocSpeakers: [{ name: 'Tom', voiceName: 'Orus' }],
          updatedAt: '',
        },
        world_id: null, series_id: null,
      },
      bookEntities: [],
    });
    const result = await resolveSpeakerVoice('Tom', { bookId: 'b1' }, supabase);
    expect(result.voice).toBe('Orus');
    expect(result.source).toBe('adhoc');
  });

  it('matches adhocSpeakers via an alias', async () => {
    const supabase = makeSupabase({
      book: {
        voice_config: {
          narrator: { voiceName: 'Charon' },
          adhocSpeakers: [
            {
              name: 'Turbosahne',
              voiceName: 'Orus',
              aliases: ['Turbo', 'der Frosch'],
              source: 'cast',
            },
          ],
          updatedAt: '',
        },
        world_id: null, series_id: null,
      },
      bookEntities: [],
    });
    // Alias hit — must resolve to canonical voice, not fallback.
    const aliasResult = await resolveSpeakerVoice('Turbo', { bookId: 'b1' }, supabase);
    expect(aliasResult.voice).toBe('Orus');
    expect(aliasResult.source).toBe('adhoc');

    const descriptorResult = await resolveSpeakerVoice('der Frosch', { bookId: 'b1' }, supabase);
    expect(descriptorResult.voice).toBe('Orus');
    expect(descriptorResult.source).toBe('adhoc');

    // Canonical name still works.
    const canonical = await resolveSpeakerVoice('Turbosahne', { bookId: 'b1' }, supabase);
    expect(canonical.voice).toBe('Orus');
    expect(canonical.source).toBe('adhoc');
  });

  it('falls back to pickUnusedVoice when nothing matches', async () => {
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: null, series_id: null },
      bookEntities: [],
    });
    const result = await resolveSpeakerVoice('SomeUnknownGhost', { bookId: 'b1' }, supabase);
    expect(result.source).toBe('fallback');
    expect(typeof result.voice).toBe('string');
  });
});

describe('resolveSpeakerVoice — container cascade', () => {
  it('resolves from world characterDefaults when no book-level match', async () => {
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: 'w1', series_id: null },
      bookEntities: [],
      world: {
        voice_config: {
          characterDefaults: [{ entityName: 'Tom', voiceName: 'Leda' }],
        },
      },
    });
    const result = await resolveSpeakerVoice('Tom', { bookId: 'b1' }, supabase);
    expect(result.voice).toBe('Leda');
    expect(result.source).toBe('world');
  });

  it('resolves from series characterDefaults when no book/world match', async () => {
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: null, series_id: 's1' },
      bookEntities: [],
      series: {
        voice_config: {
          characterDefaults: [{ entityName: 'Tom', voiceName: 'Zephyr' }],
        },
      },
    });
    const result = await resolveSpeakerVoice('Tom', { bookId: 'b1' }, supabase);
    expect(result.voice).toBe('Zephyr');
    expect(result.source).toBe('series');
  });

  it('prefers entity over world/series when both present', async () => {
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: 'w1', series_id: 's1' },
      bookEntities: [{
        entity_id: 'e1',
        cnt_entities: {
          id: 'e1', name: 'Tom', entity_type: 'character',
          voice_config: { voiceName: 'Puck', updatedAt: '' },
        },
      }],
      world: { voice_config: { characterDefaults: [{ entityName: 'Tom', voiceName: 'Leda' }] } },
      series: { voice_config: { characterDefaults: [{ entityName: 'Tom', voiceName: 'Zephyr' }] } },
    });
    const result = await resolveSpeakerVoice('Tom', { bookId: 'b1' }, supabase);
    expect(result.voice).toBe('Puck');
    expect(result.source).toBe('entity');
  });
});

describe('resolveSpeakerVoices (batch)', () => {
  it('tracks already-used voices across resolutions', async () => {
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: null, series_id: null },
      bookEntities: [],
    });
    const result = await resolveSpeakerVoices(['Alpha', 'Beta', 'Gamma'], { bookId: 'b1' }, supabase);
    const voices = result.map((r) => r.resolved.voice);
    // Fallback deduplication — all 3 should be distinct (12 voices available)
    const unique = new Set(voices);
    expect(unique.size).toBe(3);
  });

  it('hits the DB at most 4 times regardless of speaker count (R36.1)', async () => {
    const fromSpy = vi.fn();
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: 'w1', series_id: 's1' },
      bookEntities: [],
      world: { voice_config: { characterDefaults: [] } },
      series: { voice_config: { characterDefaults: [] } },
    }, fromSpy);

    await resolveSpeakerVoices(
      ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'],
      { bookId: 'b1' },
      supabase,
    );

    // One query each: cnt_books, cnt_book_entities, cnt_worlds, cnt_series
    expect(fromSpy).toHaveBeenCalledTimes(4);
    expect(fromSpy).toHaveBeenCalledWith('cnt_books');
    expect(fromSpy).toHaveBeenCalledWith('cnt_book_entities');
    expect(fromSpy).toHaveBeenCalledWith('cnt_worlds');
    expect(fromSpy).toHaveBeenCalledWith('cnt_series');
  });

  it('skips world/series queries when book has no world/series link', async () => {
    const fromSpy = vi.fn();
    const supabase = makeSupabase({
      book: { voice_config: null, world_id: null, series_id: null },
      bookEntities: [],
    }, fromSpy);

    await resolveSpeakerVoices(['A', 'B', 'C'], { bookId: 'b1' }, supabase);

    // Only cnt_books + cnt_book_entities; world/series skipped.
    expect(fromSpy).toHaveBeenCalledTimes(2);
    expect(fromSpy).toHaveBeenCalledWith('cnt_books');
    expect(fromSpy).toHaveBeenCalledWith('cnt_book_entities');
  });
});
