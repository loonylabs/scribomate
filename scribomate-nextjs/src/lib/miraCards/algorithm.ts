/**
 * Mira Cards — Algorithm primitives (Logic-Spec)
 *
 * These pure TypeScript functions mirror the SQL RPC logic in the migration
 * 20260526120000_mira_cards_foundation.sql. They serve as:
 *   1. The Source-of-Truth Logic-Spec — manually kept in sync with the RPCs.
 *   2. Testable algorithm primitives (the SQL RPCs themselves are smoke-tested
 *      manually; statistical correctness is verified by these TS tests).
 *   3. Potentially reusable building blocks for client-side previews in
 *      Session 2 (e.g. estimating "what would you draw").
 *
 * IMPORTANT: If the RPC implementation changes (e.g. tweaking weights, drop
 * rates, dust values), these constants MUST be updated in lockstep — otherwise
 * tests pass while production diverges.
 */

import type { CardRarity } from './loadCards';

// ============================================================================
// Constants (must match migration file)
// ============================================================================

/** Drop rate for each rarity tier when opening a daily pack. */
export const RARITY_DROP_RATES: Record<CardRarity, number> = {
  common: 0.65,
  magic: 0.22,
  epic: 0.10,
  legendary: 0.03,
};

/** Probability of a "Wundertag" (2 cards in pack instead of 1). */
export const WONDER_DAY_PROBABILITY = 0.20;

/**
 * Weight for cards the user already owns (anti-duplicate bias).
 *
 * Used by Efraimidis-Spirakis weighted sampling — owned cards get
 * key = random()^(1/0.3) = random()^3.33, unowned get random()^1.
 * Net effect: with k owned + n unowned in a rarity pool,
 * P(any owned wins) ≈ k × 0.3 / (k × 0.3 + n × 1.0).
 */
export const OWNED_CARD_WEIGHT = 0.3;

/** Magic Dust awarded per duplicate card by rarity. */
export const DUST_PER_DUPLICATE: Record<CardRarity, number> = {
  common: 10,
  magic: 25,
  epic: 50,
  legendary: 100,
};

/**
 * Upgrade flags — `user_mira_cards.upgrade_level` is a bitmask, each flag
 * bought independently (no ordering enforced).
 */
export const UPGRADE_GOLD = 1;
export const UPGRADE_HOLO = 2;
export const UPGRADE_LIVING = 4;

export type UpgradeFlag = typeof UPGRADE_GOLD | typeof UPGRADE_HOLO | typeof UPGRADE_LIVING;

/** Magic Dust cost per upgrade flag. */
export const UPGRADE_COST: Record<UpgradeFlag, number> = {
  [UPGRADE_GOLD]: 50,
  [UPGRADE_HOLO]: 100,
  [UPGRADE_LIVING]: 200,
};

/** True if the bitmask already contains the flag. */
export function hasUpgrade(level: number, flag: UpgradeFlag): boolean {
  return (level & flag) !== 0;
}

// ============================================================================
// Algorithms
// ============================================================================

/**
 * Roll a rarity tier given a uniform random [0, 1).
 * Mirrors the SQL CASE chain in rpc_mira_open_daily_pack.
 *
 * Distribution: 65% common, 22% magic, 10% epic, 3% legendary.
 *
 * @param rand - injected random number in [0, 1) for testability
 */
export function rollRarity(rand: number): CardRarity {
  if (rand < 0.65) return 'common';
  if (rand < 0.87) return 'magic'; // 0.65 + 0.22
  if (rand < 0.97) return 'epic';  // 0.87 + 0.10
  return 'legendary';
}

/**
 * Roll whether today is a Wundertag (2 cards instead of 1).
 *
 * @param rand - injected random number in [0, 1) for testability
 */
export function rollWonderDay(rand: number): boolean {
  return rand < WONDER_DAY_PROBABILITY;
}

/**
 * Weighted random pick from a pool with anti-duplicate bias.
 *
 * Uses the Efraimidis-Spirakis algorithm: each candidate gets key =
 * random()^(1/weight); the candidate with the highest key wins. The result
 * is true weighted sampling — P(card_i picked) is proportional to weight_i.
 *
 * Mirrors the SQL subquery in rpc_mira_open_daily_pack:
 *   SELECT card_id FROM (
 *     SELECT card_id, power(random(), 1.0 / weight) AS roll FROM pool
 *   ) ORDER BY roll DESC LIMIT 1
 *
 * Owned cards get weight 0.3 (= 70% less likely individually than unowned).
 * With 5 owned + 5 unowned in pool: P(any owned wins) ≈ 5×0.3 / (5×0.3 + 5×1.0)
 * ≈ 23 %.
 *
 * @param pool - list of card IDs to pick from
 * @param ownedIds - set of card IDs the user already owns
 * @param randomFn - random source (default Math.random), injectable for tests
 * @returns the picked card ID, or null if pool is empty
 */
export function weightedRandomPick(
  pool: string[],
  ownedIds: Set<string>,
  randomFn: () => number = Math.random,
): string | null {
  if (pool.length === 0) return null;

  let bestCardId: string | null = null;
  let bestKey = -Infinity;

  for (const cardId of pool) {
    const weight = ownedIds.has(cardId) ? OWNED_CARD_WEIGHT : 1.0;
    // random() always returns a value in (0, 1); guard against u === 0 by
    // using a tiny epsilon (otherwise Math.pow(0, X) = 0 for all weights).
    const u = randomFn() || Number.EPSILON;
    const key = Math.pow(u, 1 / weight);
    if (key > bestKey) {
      bestKey = key;
      bestCardId = cardId;
    }
  }

  return bestCardId;
}

/**
 * Get Magic Dust amount for a duplicate card of the given rarity.
 */
export function getDustForDuplicate(rarity: CardRarity): number {
  return DUST_PER_DUPLICATE[rarity];
}

/**
 * Get the Magic Dust cost for a specific upgrade flag.
 */
export function getUpgradeCost(flag: UpgradeFlag): number {
  return UPGRADE_COST[flag];
}
