/**
 * Mira Cards — Lore-Injection Service.
 *
 * Picks exactly one "shimmer card" that the story-generation pipeline weaves
 * subtly into the story background. The pick is based on affinity-tag overlap
 * with the user-chosen cast, and excludes cards the user already owns (so we
 * never inject something they could have picked themselves).
 *
 * Match strategy (adaptive — falls back if pool is empty):
 *   1. Pool of unowned cards with ≥2 tag overlap → uniform random
 *   2. Fallback: pool with ≥1 tag overlap → uniform random
 *   3. Fallback: null (no injection this story, sauberer Schimmer-Verzicht)
 *
 * Returns `null` is a normal, expected outcome — callers MUST handle it.
 */

import cardsData from '@/lib/data/mira-cards/cards.json';
import type { Card } from '@/lib/api/schemas/miraCards.schemas';

const ALL_CARDS = (cardsData as { cards: Card[] }).cards;
const CARDS_BY_ID = new Map<string, Card>(ALL_CARDS.map((c) => [c.id, c]));

export interface PickInjectedCardArgs {
  /** Card IDs the user selected for this story (hero+setting+conflict, +optional). */
  chosenCardIds: string[];
  /** Card IDs the user currently owns (deck). Will be excluded from the pool. */
  ownedCardIds: ReadonlySet<string>;
  /**
   * Optional random source — pass a seeded RNG in tests for deterministic
   * assertions. Default: `Math.random`. Must return a float in [0, 1).
   */
  rng?: () => number;
}

export interface PickInjectedCardResult {
  cardId: string | null;
  /** Diagnostic: which tier produced the pick. `null` if no pool matched. */
  tier: 'strict' | 'loose' | null;
  /** Diagnostic: pool size at the tier that produced the pick. */
  poolSize: number;
}

/**
 * Pick one card to be injected as Lore-Schimmer. See module doc-block.
 */
export function pickInjectedCard(args: PickInjectedCardArgs): PickInjectedCardResult {
  const { chosenCardIds, ownedCardIds, rng = Math.random } = args;

  // ── Step 1: collect story-tag-set from chosen cards ───────────────────────
  const storyTags = new Set<string>();
  for (const id of chosenCardIds) {
    const card = CARDS_BY_ID.get(id);
    if (!card) continue;
    for (const tag of card.tags) storyTags.add(tag);
  }

  if (storyTags.size === 0) {
    return { cardId: null, tier: null, poolSize: 0 };
  }

  // ── Step 2: filter candidate pool ─────────────────────────────────────────
  const chosenSet = new Set(chosenCardIds);
  const candidates: Array<{ card: Card; overlap: number }> = [];
  for (const card of ALL_CARDS) {
    if (chosenSet.has(card.id)) continue;
    if (ownedCardIds.has(card.id)) continue;
    if (!card.tags || card.tags.length === 0) continue;

    let overlap = 0;
    for (const t of card.tags) if (storyTags.has(t)) overlap++;
    if (overlap === 0) continue;

    candidates.push({ card, overlap });
  }

  if (candidates.length === 0) {
    return { cardId: null, tier: null, poolSize: 0 };
  }

  // ── Step 3: adaptive tier selection ───────────────────────────────────────
  const strictPool = candidates.filter((c) => c.overlap >= 2);
  if (strictPool.length > 0) {
    return {
      cardId: pickUniform(strictPool, rng).card.id,
      tier: 'strict',
      poolSize: strictPool.length,
    };
  }

  // loose tier: overlap === 1 (by construction since overlap===0 already filtered out)
  return {
    cardId: pickUniform(candidates, rng).card.id,
    tier: 'loose',
    poolSize: candidates.length,
  };
}

function pickUniform<T>(arr: T[], rng: () => number): T {
  const idx = Math.floor(rng() * arr.length);
  // Clamp defensively — Math.random() returning exactly 1.0 would index out of bounds.
  const safe = Math.min(idx, arr.length - 1);
  return arr[safe]!;
}
