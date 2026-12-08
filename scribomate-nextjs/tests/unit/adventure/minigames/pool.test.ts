/**
 * Mini-Game Pool — Filter + Registry Tests
 *
 * The pool is the single source of truth the build-LLM sees. Bugs here
 * cause adventures to ship with games above their target age or below
 * their genre fit — fixing it later means re-building the adventure.
 */

import { describe, it, expect } from 'vitest';
import {
  MINIGAME_REGISTRY,
  getAvailablePool,
  getMiniGameMetadata,
  isMiniGameAvailable,
} from '@/lib/services/adventure/minigames/pool';
import type { MiniGameKind } from '@/shared/types/adventure.minigames.types';

const ALL_KINDS: MiniGameKind[] = [
  'simon-says',
  'pendulum-strike',
  'number-cracker',
  'wire-fix',
  'deduction',
  'frequency-scan',
  'button-mash',
  'insult-duel',
  'voodoo-recipe',
];

describe('MINIGAME_REGISTRY — completeness', () => {
  it('contains an entry for every MiniGameKind', () => {
    for (const kind of ALL_KINDS) {
      expect(MINIGAME_REGISTRY[kind]).toBeDefined();
      expect(MINIGAME_REGISTRY[kind].kind).toBe(kind);
    }
  });

  it.each(ALL_KINDS)('%s metadata is well-formed', (kind) => {
    const meta = MINIGAME_REGISTRY[kind];
    expect(meta.label).toBeTruthy();
    expect(meta.description.length).toBeGreaterThan(20);
    expect(meta.whenToUse.length).toBeGreaterThan(10);
    expect(meta.ageMin).toBeGreaterThanOrEqual(7);
    expect(meta.ageMin).toBeLessThanOrEqual(14);
    expect(['A', 'B', 'C']).toContain(meta.contentClass);
    expect(['memory', 'logic', 'reflex', 'wit', 'reaction']).toContain(meta.skillType);
    expect(typeof meta.combatSuitable).toBe('boolean');
    expect(Array.isArray(meta.genreAffinity)).toBe(true);
    expect(meta.genreAffinity.length).toBeGreaterThan(0);
  });
});

describe('getAvailablePool — filter rules', () => {
  it('returns only games whose ageMin <= targetAge', () => {
    const pool = getAvailablePool({ genre: 'mystery', targetAge: 7 });
    for (const game of pool) {
      expect(game.ageMin).toBeLessThanOrEqual(7);
    }
  });

  it('excludes games whose ageMin > targetAge', () => {
    // Wave-3 wit games (insult-duel / voodoo-recipe) require age 9.
    const pool = getAvailablePool({ genre: 'comedy', targetAge: 8 });
    const kinds = pool.map((g) => g.kind);
    expect(kinds).not.toContain('insult-duel');
    expect(kinds).not.toContain('voodoo-recipe');
  });

  it('includes universal-affinity games regardless of genre', () => {
    // simon-says has 'universal' affinity
    const friendshipPool = getAvailablePool({ genre: 'friendship', targetAge: 14 });
    const heroicPool = getAvailablePool({ genre: 'heroic-quest', targetAge: 14 });
    expect(friendshipPool.map((g) => g.kind)).toContain('simon-says');
    expect(heroicPool.map((g) => g.kind)).toContain('simon-says');
  });

  it('matches genre affinity exactly', () => {
    // pendulum-strike is heroic-quest + treasure-hunt — should appear in those
    const heroicPool = getAvailablePool({ genre: 'heroic-quest', targetAge: 14 });
    expect(heroicPool.map((g) => g.kind)).toContain('pendulum-strike');

    // ...and NOT appear in a genre it doesn't carry
    const friendshipPool = getAvailablePool({ genre: 'friendship', targetAge: 14 });
    expect(friendshipPool.map((g) => g.kind)).not.toContain('pendulum-strike');
  });

  it('combatOnly filter keeps only combat-suitable games', () => {
    const pool = getAvailablePool({ genre: 'heroic-quest', targetAge: 14, combatOnly: true });
    for (const game of pool) {
      expect(game.combatSuitable).toBe(true);
    }
  });

  it('combatOnly excludes non-combat games (e.g. deduction)', () => {
    const pool = getAvailablePool({ genre: 'mystery', targetAge: 14, combatOnly: true });
    expect(pool.map((g) => g.kind)).not.toContain('deduction');
    expect(pool.map((g) => g.kind)).not.toContain('frequency-scan');
  });

  it('returns registry-order (deterministic)', () => {
    // Two calls with same filter produce identical results
    const a = getAvailablePool({ genre: 'mystery', targetAge: 14 });
    const b = getAvailablePool({ genre: 'mystery', targetAge: 14 });
    expect(a.map((g) => g.kind)).toEqual(b.map((g) => g.kind));
  });

  it('themes match expands the pool via affinity tags', () => {
    // friendship genre alone excludes insult-duel (no friendship-affinity);
    // adding the 'comedy' theme matches insult-duel's comedy-affinity.
    // includeDisabled: true so this stays valid regardless of the ENABLED_GAMES whitelist.
    const baseline = getAvailablePool({ genre: 'friendship', targetAge: 14, includeDisabled: true });
    const withTheme = getAvailablePool({
      genre: 'friendship',
      themes: ['comedy'],
      targetAge: 14,
      includeDisabled: true,
    });
    expect(baseline.map((g) => g.kind)).not.toContain('insult-duel');
    expect(withTheme.map((g) => g.kind)).toContain('insult-duel');
  });

  it('themes case-insensitive', () => {
    const lower = getAvailablePool({ genre: 'friendship', themes: ['comedy'], targetAge: 14, includeDisabled: true });
    const upper = getAvailablePool({ genre: 'friendship', themes: ['COMEDY'], targetAge: 14, includeDisabled: true });
    expect(lower.map((g) => g.kind)).toEqual(upper.map((g) => g.kind));
  });

  it('ENABLED_GAMES whitelist gates the pool by default', () => {
    // simon-says is in ENABLED_GAMES → appears. contradiction-spotter is not → does not.
    const pool = getAvailablePool({ genre: 'mystery', targetAge: 14 });
    expect(pool.map((g) => g.kind)).toContain('simon-says');
    expect(pool.map((g) => g.kind)).not.toContain('contradiction-spotter');
  });

  it('includeDisabled: true bypasses the whitelist', () => {
    const pool = getAvailablePool({ genre: 'mystery', targetAge: 14, includeDisabled: true });
    expect(pool.map((g) => g.kind)).toContain('simon-says');
    expect(pool.map((g) => g.kind)).toContain('contradiction-spotter');
  });

  it('empty pool when nothing matches', () => {
    // age 4 (younger than all ageMin floors) — pool should be empty
    const pool = getAvailablePool({ genre: 'friendship', targetAge: 4 });
    expect(pool).toEqual([]);
  });
});

describe('getMiniGameMetadata', () => {
  it('returns metadata for a known kind', () => {
    expect(getMiniGameMetadata('simon-says')?.kind).toBe('simon-says');
  });

  it('returns null for an unknown kind', () => {
    expect(getMiniGameMetadata('not-a-game' as MiniGameKind)).toBeNull();
  });
});

describe('isMiniGameAvailable', () => {
  it('true when game passes all filters', () => {
    expect(isMiniGameAvailable('simon-says', { genre: 'mystery', targetAge: 14 })).toBe(true);
  });

  it('false when age below ageMin', () => {
    expect(isMiniGameAvailable('insult-duel', { genre: 'comedy', targetAge: 7 })).toBe(false);
  });

  it('false when combatOnly + game not combat-suitable', () => {
    expect(
      isMiniGameAvailable('deduction', { genre: 'mystery', targetAge: 14, combatOnly: true }),
    ).toBe(false);
  });
});

describe('combat-suitable invariants', () => {
  it('combat-suitable subset never excludes ALL kinds when genre is heroic-quest', () => {
    const pool = getAvailablePool({ genre: 'heroic-quest', targetAge: 14, combatOnly: true });
    expect(pool.length).toBeGreaterThan(0);
  });

  it('combat-suitable games are all reflex / memory (action-paced Class A/B)', () => {
    // Class-C games (deduction / insult-duel / voodoo-recipe) carry per-DARE
    // content (exchanges / recipes / distractors) that does not naturally
    // repeat across combat-attempts. They're excluded from combat-pool.
    const combatGames = Object.values(MINIGAME_REGISTRY).filter((g) => g.combatSuitable);
    for (const g of combatGames) {
      expect(['reflex', 'memory']).toContain(g.skillType);
      expect(g.contentClass).not.toBe('C');
    }
  });
});
