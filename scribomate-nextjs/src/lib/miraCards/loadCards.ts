/**
 * Mira Cards — Card definitions loader (static, build-time)
 *
 * Source of truth for all card metadata. The JSON file lives at
 * `src/lib/data/mira-cards/cards.json` and is bundled into the JS at build
 * time (no DB round-trip, offline-safe via PWA).
 *
 * Rarity values here MUST stay in sync with the `cfg_mira_card_rarities` DB
 * table (used by RPCs for weighted-random draws). The `mira-cards-pools.test.ts`
 * unit test guards both sides.
 */

import cardsData from '@/lib/data/mira-cards/cards.json';

export type CardArchetype = 'hero' | 'setting' | 'conflict' | 'object' | 'virtue';
export type CardRarity = 'common' | 'magic' | 'epic' | 'legendary';

/**
 * Per-locale persona block. Optional — present on hero/object/setting/conflict/virtue
 * cards (additive content layer for richer story generation + immersive detail page).
 *
 * `name` + `pronoun` are only set on hero + object cards (entities with identity).
 * `strength`, `weakness`, `bio` apply to all 5 archetypes that carry persona.
 *
 * Bio guideline: 1–2 sentences, story-/setting-agnostic (no „lebt am Frostfluss") so
 * the same persona works across every hero+setting+conflict combination.
 */
export interface CardPersona {
  name?: string;
  pronoun?: string;
  strength: string;
  weakness: string;
  bio: string;
}

export interface CardI18n {
  name: string;
  whisper: string;
  persona?: CardPersona;
}

export interface Card {
  id: string;
  archetype: CardArchetype;
  rarity: CardRarity;
  symbol: string;
  tone: string;
  image_path: string;
  i18n: Record<'de' | 'en', CardI18n>;
}

const CARDS = cardsData.cards as Card[];

/** All 37 cards in definition order. */
export function getAllCards(): Card[] {
  return CARDS;
}

/** Lookup by ID. Returns null if not found. */
export function getCardById(id: string): Card | null {
  return CARDS.find((c) => c.id === id) ?? null;
}

/** Cards of a specific archetype (heroes, settings, etc.). */
export function getCardsByArchetype(archetype: CardArchetype): Card[] {
  return CARDS.filter((c) => c.archetype === archetype);
}

/** Cards of a specific rarity. */
export function getCardsByRarity(rarity: CardRarity): Card[] {
  return CARDS.filter((c) => c.rarity === rarity);
}

/** Cards owned by user (filter against owned card_id list). */
export function getOwnedCards(ownedIds: string[]): Card[] {
  const set = new Set(ownedIds);
  return CARDS.filter((c) => set.has(c.id));
}

/** Cards NOT owned by user. */
export function getLockedCards(ownedIds: string[]): Card[] {
  const set = new Set(ownedIds);
  return CARDS.filter((c) => !set.has(c.id));
}
