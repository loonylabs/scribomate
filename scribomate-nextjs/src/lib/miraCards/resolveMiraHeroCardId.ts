/**
 * resolveMiraHeroCardId — derive the Mira hero card-id from a book's persisted
 * `book_data.book.miraSeed`.
 *
 * Used by the audio player to show the hero card image as a zero-cost cover
 * fallback when the book has no generated illustration (the common case —
 * usually only story + audio are created, no Lite run).
 *
 * The hero card-id IS the Mira card id (e.g. `hero-dragon-borian`), so the
 * caller can hand the result straight to `useMiraCardImages().get(id)`.
 *
 * Robust against loosely-typed JSONB: accepts `unknown` and narrows internally
 * rather than trusting the stored shape.
 *
 *   - mode 'builder' → seed.builder.heroId (the user-picked hero card)
 *   - mode 'tonight' → resolve via the pitch (pitch.requires.hero)
 *
 * Returns `null` for non-Mira books, unknown modes, or missing fields.
 */

import { getPitchById } from './loadPitches';

export function resolveMiraHeroCardId(miraSeed: unknown): string | null {
  if (!miraSeed || typeof miraSeed !== 'object') return null;

  const seed = miraSeed as {
    mode?: unknown;
    tonight?: { pitchId?: unknown } | null;
    builder?: { heroId?: unknown } | null;
  };

  if (seed.mode === 'builder') {
    const heroId = seed.builder?.heroId;
    return typeof heroId === 'string' ? heroId : null;
  }

  if (seed.mode === 'tonight') {
    const pitchId = seed.tonight?.pitchId;
    if (typeof pitchId !== 'string') return null;
    return getPitchById(pitchId)?.requires.hero ?? null;
  }

  return null;
}
