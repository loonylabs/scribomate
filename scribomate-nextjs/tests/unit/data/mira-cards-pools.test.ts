/**
 * Mira Cards — JSON pool integrity tests.
 *
 * Guards the source-of-truth JSON files in src/lib/data/mira-cards/ against:
 *   - Malformed structure (missing fields, wrong shape)
 *   - Duplicate IDs
 *   - Image-path convention drift
 *   - Rarity distribution drift (vs. spec MIRA_CARDS.md §2)
 *   - Sync drift with cfg_mira_card_rarities seed in the migration
 *     (handled by integration test in Session 3 — here we validate the
 *     JSON alone is self-consistent)
 */

import { describe, it, expect } from 'vitest';
import cardsData from '@/lib/data/mira-cards/cards.json';
import { cardsFileSchema } from '@/lib/api/schemas/miraCards.schemas';
import {
  AFFINITY_TAGS_SET,
  TAGS_PER_CARD_MAX,
  TAGS_PER_CARD_MIN,
} from '@/lib/data/mira-cards/affinity-vocabulary';

describe('Mira Cards — cards.json pool integrity', () => {
  it('passes Zod schema validation', () => {
    const result = cardsFileSchema.safeParse(cardsData);
    if (!result.success) {
      console.error(JSON.stringify(result.error.format(), null, 2));
    }
    expect(result.success).toBe(true);
  });

  it('contains exactly 65 cards (28 new added 2026-05-26 + princess split, wildcard + family removed)', () => {
    expect(cardsData.cards).toHaveLength(65);
  });

  it('has no duplicate card IDs', () => {
    const ids = cardsData.cards.map((c) => c.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('has the correct rarity distribution (1L / 5E / 13M / 18G)', () => {
    const counts = cardsData.cards.reduce(
      (acc, c) => {
        acc[c.rarity as keyof typeof acc] = (acc[c.rarity as keyof typeof acc] ?? 0) + 1;
        return acc;
      },
      { common: 0, magic: 0, epic: 0, legendary: 0 },
    );

    expect(counts).toEqual({
      common: 30,
      magic: 21,
      epic: 9,
      legendary: 5,
    });
  });

  it('has the correct archetype distribution (19 hero / 12 setting / 12 conflict / 14 object / 8 virtue)', () => {
    const counts = cardsData.cards.reduce(
      (acc, c) => {
        const arch = c.archetype as keyof typeof acc;
        acc[arch] = (acc[arch] ?? 0) + 1;
        return acc;
      },
      { hero: 0, setting: 0, conflict: 0, object: 0, virtue: 0 },
    );

    expect(counts).toEqual({
      hero: 19,
      setting: 12,
      conflict: 12,
      object: 14,
      virtue: 8,
    });
  });

  it('uses image_path convention `cards/<id>[-<persona>].webp` for every card', () => {
    // Hero + object cards carry their persona name in the filename
    // (e.g. cards/hero-unicorn-senna.webp); other archetypes keep the bare id
    // (cards/setting-echo-wood.webp). Pattern: starts with cards/<id> and
    // optionally has a -<lowercase-name> suffix before .webp.
    for (const card of cardsData.cards) {
      // Suffix may contain its own hyphens (e.g. cards/hero-twins-lin-lev.webp)
      const pattern = new RegExp(`^cards/${card.id}(-[a-z][a-z-]*)?\\.webp$`);
      expect(card.image_path).toMatch(pattern);
    }
  });

  it('has 5 legendaries (Senna + Eldra + Tana + cloud-island + forgotten-song)', () => {
    const legendaries = cardsData.cards.filter((c) => c.rarity === 'legendary');
    expect(legendaries).toHaveLength(5);
    const ids = legendaries.map((c) => c.id).sort();
    expect(ids).toEqual([
      'conflict-forgotten-song',
      'hero-sky-whale-tana',
      'hero-storyteller-eldra',
      'hero-unicorn-senna',
      'setting-cloud-island',
    ]);
  });

  it('does NOT contain the removed Wildcard card', () => {
    const wildcard = cardsData.cards.find((c) => c.id === 'wildcard');
    expect(wildcard).toBeUndefined();
  });

  it('has both de + en i18n entries for every card', () => {
    for (const card of cardsData.cards) {
      expect(card.i18n.de.name).toBeTruthy();
      expect(card.i18n.de.whisper).toBeTruthy();
      expect(card.i18n.en.name).toBeTruthy();
      expect(card.i18n.en.whisper).toBeTruthy();
    }
  });

  it('every card has 3–5 affinity tags from the curated vocabulary', () => {
    for (const card of cardsData.cards) {
      const tags = (card as { tags?: unknown }).tags;
      expect(Array.isArray(tags), `card ${card.id} is missing tags array`).toBe(true);
      const tagArr = tags as string[];
      expect(
        tagArr.length,
        `card ${card.id} has ${tagArr.length} tags (expected ${TAGS_PER_CARD_MIN}–${TAGS_PER_CARD_MAX})`,
      ).toBeGreaterThanOrEqual(TAGS_PER_CARD_MIN);
      expect(tagArr.length).toBeLessThanOrEqual(TAGS_PER_CARD_MAX);
      const unique = new Set(tagArr);
      expect(unique.size, `card ${card.id} has duplicate tags`).toBe(tagArr.length);
      for (const tag of tagArr) {
        expect(
          AFFINITY_TAGS_SET.has(tag),
          `card ${card.id} has unknown tag "${tag}"`,
        ).toBe(true);
      }
    }
  });
});
