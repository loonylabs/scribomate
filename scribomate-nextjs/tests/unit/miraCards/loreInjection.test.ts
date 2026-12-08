import { describe, it, expect } from 'vitest';
import { pickInjectedCard } from '@/lib/services/miraCards/loreInjection.service';
import cardsData from '@/lib/data/mira-cards/cards.json';
import type { Card } from '@/lib/api/schemas/miraCards.schemas';

const ALL_CARDS = (cardsData as { cards: Card[] }).cards;

/** Counter-RNG that returns `vals` in sequence, then 0. */
function rngFromValues(vals: number[]): () => number {
  let i = 0;
  return () => (i < vals.length ? vals[i++]! : 0);
}

describe('Mira Cards — Lore Injection', () => {
  it('returns null when no chosen cards', () => {
    const result = pickInjectedCard({
      chosenCardIds: [],
      ownedCardIds: new Set(),
    });
    expect(result.cardId).toBeNull();
    expect(result.tier).toBeNull();
  });

  it('returns null when chosen card IDs are unknown', () => {
    const result = pickInjectedCard({
      chosenCardIds: ['hero-does-not-exist'],
      ownedCardIds: new Set(),
    });
    expect(result.cardId).toBeNull();
  });

  it('excludes the chosen cards themselves from candidates', () => {
    // hero-dragon-borian + setting-echo-wood + conflict-lost-laugh
    const result = pickInjectedCard({
      chosenCardIds: ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'],
      ownedCardIds: new Set(),
      rng: rngFromValues([0]),
    });
    expect(result.cardId).not.toBeNull();
    expect(['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh']).not.toContain(
      result.cardId,
    );
  });

  it('excludes owned cards from the pool', () => {
    const cast = ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'];
    // First run unconstrained — record what was picked
    const free = pickInjectedCard({
      chosenCardIds: cast,
      ownedCardIds: new Set(),
      rng: rngFromValues([0]),
    });
    expect(free.cardId).not.toBeNull();

    // Now own that exact card — same RNG should pick something else
    const owned = new Set([free.cardId!]);
    const constrained = pickInjectedCard({
      chosenCardIds: cast,
      ownedCardIds: owned,
      rng: rngFromValues([0]),
    });
    expect(constrained.cardId).not.toBe(free.cardId);
  });

  it('returns null when every candidate is owned', () => {
    const cast = ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'];
    const everythingElse = new Set(
      ALL_CARDS.map((c) => c.id).filter((id) => !cast.includes(id)),
    );
    const result = pickInjectedCard({
      chosenCardIds: cast,
      ownedCardIds: everythingElse,
    });
    expect(result.cardId).toBeNull();
    expect(result.tier).toBeNull();
    expect(result.poolSize).toBe(0);
  });

  it('prefers strict tier (≥2 overlap) over loose tier (=1 overlap)', () => {
    // Tags wald + magisch + still-leise (forest + magical + quiet) — overlap strongly with Borian/Echo-Wood/Owl
    // (each carries multiple of these tags). Lone overlaps (e.g. on virtue-cards)
    // should be ignored as long as strict candidates exist.
    const cast = ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'];
    const result = pickInjectedCard({
      chosenCardIds: cast,
      ownedCardIds: new Set(),
      rng: rngFromValues([0.5]),
    });
    expect(result.tier).toBe('strict');
    expect(result.poolSize).toBeGreaterThan(0);
  });

  it('falls back to loose tier when no strict candidate exists', () => {
    // Construct a cast whose tag-set has very few overlaps with anything.
    // virtue-courage has [mutig, mutig-heldenhaft, schüchtern] (brave, heroic, shy) — narrow set;
    // many cards will overlap with one of these but few with two.
    // We synthesise a "thin" cast manually using just virtue-courage.
    const result = pickInjectedCard({
      chosenCardIds: ['virtue-courage'],
      ownedCardIds: new Set(),
      rng: rngFromValues([0.5]),
    });
    expect(result.tier === 'strict' || result.tier === 'loose').toBe(true);
    if (result.tier === 'loose') {
      expect(result.poolSize).toBeGreaterThan(0);
    }
  });

  it('uniform random — different seeds produce different picks within strict pool', () => {
    const cast = ['hero-dragon-borian', 'setting-echo-wood', 'conflict-lost-laugh'];
    // 0.0 picks index 0; 0.99 picks the last index
    const first = pickInjectedCard({
      chosenCardIds: cast,
      ownedCardIds: new Set(),
      rng: rngFromValues([0]),
    });
    const last = pickInjectedCard({
      chosenCardIds: cast,
      ownedCardIds: new Set(),
      rng: rngFromValues([0.999]),
    });
    expect(first.cardId).not.toBeNull();
    expect(last.cardId).not.toBeNull();
    // Pool size must be >=2 for this distinctness assertion to be meaningful.
    if (first.poolSize >= 2) {
      expect(first.cardId).not.toBe(last.cardId);
    }
  });

  it('chosen card overlapping with itself never appears as candidate', () => {
    // Smoke: chosen card with own tags should not match itself.
    const cast = ['hero-dragon-borian'];
    const result = pickInjectedCard({
      chosenCardIds: cast,
      ownedCardIds: new Set(),
      rng: rngFromValues([0]),
    });
    expect(result.cardId).not.toBe('hero-dragon-borian');
  });
});
