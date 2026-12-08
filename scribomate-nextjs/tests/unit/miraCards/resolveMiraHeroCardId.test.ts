/**
 * resolveMiraHeroCardId — derives the hero card-id from a book's persisted
 * miraSeed, for the audio-player cover fallback.
 */

import { describe, it, expect } from 'vitest';
import { resolveMiraHeroCardId } from '@/lib/miraCards/resolveMiraHeroCardId';

describe('resolveMiraHeroCardId', () => {
  it('returns builder.heroId for builder mode', () => {
    expect(
      resolveMiraHeroCardId({
        mode: 'builder',
        builder: { heroId: 'hero-unicorn-senna' },
      }),
    ).toBe('hero-unicorn-senna');
  });

  it('resolves tonight mode via the pitch (pitch.requires.hero)', () => {
    // lina-dragon-laugh.requires.hero === hero-dragon-borian (see loadPitches.test.ts)
    expect(
      resolveMiraHeroCardId({
        mode: 'tonight',
        tonight: { pitchId: 'lina-dragon-laugh' },
      }),
    ).toBe('hero-dragon-borian');
  });

  it('returns null for an unknown pitch id', () => {
    expect(
      resolveMiraHeroCardId({
        mode: 'tonight',
        tonight: { pitchId: 'not-a-pitch' },
      }),
    ).toBeNull();
  });

  it('returns null for missing / non-Mira seeds', () => {
    expect(resolveMiraHeroCardId(null)).toBeNull();
    expect(resolveMiraHeroCardId(undefined)).toBeNull();
    expect(resolveMiraHeroCardId('whatever')).toBeNull();
    expect(resolveMiraHeroCardId({})).toBeNull();
    expect(resolveMiraHeroCardId({ mode: 'unknown-mode' })).toBeNull();
  });

  it('returns null when the mode-matching payload lacks its id field', () => {
    expect(resolveMiraHeroCardId({ mode: 'builder', builder: {} })).toBeNull();
    expect(resolveMiraHeroCardId({ mode: 'builder' })).toBeNull();
    expect(resolveMiraHeroCardId({ mode: 'tonight', tonight: {} })).toBeNull();
    expect(resolveMiraHeroCardId({ mode: 'tonight' })).toBeNull();
  });
});
