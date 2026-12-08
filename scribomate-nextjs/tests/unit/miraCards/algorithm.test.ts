/**
 * Mira Cards — Algorithm tests.
 *
 * These tests verify the TypeScript primitives in src/lib/miraCards/algorithm.ts
 * which are the Logic-Spec mirror of the SQL RPCs. Statistical assertions over
 * 10000 iterations verify the drop-rate distribution and the weighted-random
 * bias behave as specified.
 *
 * If a test here fails, the SQL RPC likely needs the same change (or vice versa).
 */

import { describe, it, expect } from 'vitest';
import {
  rollRarity,
  rollWonderDay,
  weightedRandomPick,
  getDustForDuplicate,
  getUpgradeCost,
  RARITY_DROP_RATES,
  WONDER_DAY_PROBABILITY,
  OWNED_CARD_WEIGHT,
  DUST_PER_DUPLICATE,
  UPGRADE_COST,
} from '@/lib/miraCards/algorithm';

// Statistical test helper: assert observed proportion is within tolerance of expected.
// Over 10000 iterations, the binomial standard deviation is small enough that
// a 3 % tolerance is well above noise floor for any of our drop rates.
function assertProportion(observed: number, expected: number, tolerance: number, label: string) {
  const diff = Math.abs(observed - expected);
  if (diff > tolerance) {
    throw new Error(
      `${label}: observed ${observed.toFixed(4)} vs expected ${expected.toFixed(4)} ` +
        `(diff ${diff.toFixed(4)} > tolerance ${tolerance})`,
    );
  }
}

// ============================================================================
// Constants — sanity check against MIRA_CARDS.md spec
// ============================================================================

describe('algorithm constants', () => {
  it('rarity drop rates sum to 1.0', () => {
    const sum = Object.values(RARITY_DROP_RATES).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1.0, 5);
  });

  it('matches spec values exactly', () => {
    expect(RARITY_DROP_RATES.common).toBe(0.65);
    expect(RARITY_DROP_RATES.magic).toBe(0.22);
    expect(RARITY_DROP_RATES.epic).toBe(0.10);
    expect(RARITY_DROP_RATES.legendary).toBe(0.03);
    expect(WONDER_DAY_PROBABILITY).toBe(0.20);
    expect(OWNED_CARD_WEIGHT).toBe(0.3);
    expect(DUST_PER_DUPLICATE.common).toBe(10);
    expect(DUST_PER_DUPLICATE.magic).toBe(25);
    expect(DUST_PER_DUPLICATE.epic).toBe(50);
    expect(DUST_PER_DUPLICATE.legendary).toBe(100);
    // Upgrade flags are bitmask values: Gold=1, Holo=2, Living=4
    expect(UPGRADE_COST[1]).toBe(50);
    expect(UPGRADE_COST[2]).toBe(100);
    expect(UPGRADE_COST[4]).toBe(200);
  });
});

// ============================================================================
// rollRarity
// ============================================================================

describe('rollRarity', () => {
  it('rolls common at the boundary inputs', () => {
    expect(rollRarity(0)).toBe('common');
    expect(rollRarity(0.64999)).toBe('common');
  });

  it('rolls magic at the magic-tier inputs', () => {
    expect(rollRarity(0.65)).toBe('magic');
    expect(rollRarity(0.86999)).toBe('magic');
  });

  it('rolls epic at the epic-tier inputs', () => {
    expect(rollRarity(0.87)).toBe('epic');
    expect(rollRarity(0.96999)).toBe('epic');
  });

  it('rolls legendary at the legendary-tier inputs', () => {
    expect(rollRarity(0.97)).toBe('legendary');
    expect(rollRarity(0.99999)).toBe('legendary');
  });

  it('distribution over 10000 trials matches 65/22/10/3 within 2% tolerance', () => {
    const counts = { common: 0, magic: 0, epic: 0, legendary: 0 };
    const N = 10000;
    for (let i = 0; i < N; i++) {
      counts[rollRarity(Math.random())]++;
    }
    assertProportion(counts.common / N, 0.65, 0.02, 'common');
    assertProportion(counts.magic / N, 0.22, 0.02, 'magic');
    assertProportion(counts.epic / N, 0.10, 0.02, 'epic');
    assertProportion(counts.legendary / N, 0.03, 0.02, 'legendary');
  });
});

// ============================================================================
// rollWonderDay
// ============================================================================

describe('rollWonderDay', () => {
  it('returns true for rand < 0.20', () => {
    expect(rollWonderDay(0)).toBe(true);
    expect(rollWonderDay(0.19999)).toBe(true);
  });

  it('returns false for rand >= 0.20', () => {
    expect(rollWonderDay(0.2)).toBe(false);
    expect(rollWonderDay(0.99999)).toBe(false);
  });

  it('distribution over 10000 trials hits ~20% within 2% tolerance', () => {
    const N = 10000;
    let trueCount = 0;
    for (let i = 0; i < N; i++) {
      if (rollWonderDay(Math.random())) trueCount++;
    }
    assertProportion(trueCount / N, 0.20, 0.02, 'wonder-day rate');
  });
});

// ============================================================================
// weightedRandomPick
// ============================================================================

describe('weightedRandomPick', () => {
  it('returns null for empty pool', () => {
    expect(weightedRandomPick([], new Set())).toBeNull();
  });

  it('returns the single element when pool has one card', () => {
    const pick = weightedRandomPick(['hero-dragon'], new Set());
    expect(pick).toBe('hero-dragon');
  });

  it('still picks the single element even if owned (no rarity-rerolling at this layer)', () => {
    const pick = weightedRandomPick(['hero-unicorn'], new Set(['hero-unicorn']));
    expect(pick).toBe('hero-unicorn');
  });

  it('picks unowned cards much more often than owned (anti-dup bias)', () => {
    const pool = [
      'c-1', 'c-2', 'c-3', 'c-4', 'c-5', // 5 unowned
      'c-6', 'c-7', 'c-8', 'c-9', 'c-10', // 5 owned
    ];
    const owned = new Set(['c-6', 'c-7', 'c-8', 'c-9', 'c-10']);

    let ownedPicks = 0;
    const N = 10000;
    for (let i = 0; i < N; i++) {
      const pick = weightedRandomPick(pool, owned);
      if (pick && owned.has(pick)) ownedPicks++;
    }

    // Expected: 5 * 0.3 / (5 * 1.0 + 5 * 0.3) = 1.5 / 6.5 ≈ 23%
    // Compare with pure-random baseline: 5/10 = 50%
    const observedOwnedRate = ownedPicks / N;
    assertProportion(observedOwnedRate, 0.231, 0.03, 'owned-pick rate with 5 owned of 10');
  });

  it('still picks owned cards 100% of the time when entire pool is owned (no fallback)', () => {
    const pool = ['c-1', 'c-2'];
    const owned = new Set(['c-1', 'c-2']);

    const N = 1000;
    for (let i = 0; i < N; i++) {
      const pick = weightedRandomPick(pool, owned);
      expect(pick).not.toBeNull();
      expect(owned.has(pick!)).toBe(true);
    }
  });

  it('never picks owned card when only unowned cards in pool', () => {
    const pool = ['c-1', 'c-2', 'c-3'];
    const owned = new Set<string>();

    const N = 1000;
    for (let i = 0; i < N; i++) {
      const pick = weightedRandomPick(pool, owned);
      expect(pick).not.toBeNull();
      expect(owned.has(pick!)).toBe(false);
    }
  });

  it('roughly uniform distribution among unowned cards when no owned', () => {
    const pool = ['c-1', 'c-2', 'c-3', 'c-4'];
    const counts: Record<string, number> = { 'c-1': 0, 'c-2': 0, 'c-3': 0, 'c-4': 0 };
    const N = 10000;
    for (let i = 0; i < N; i++) {
      const pick = weightedRandomPick(pool, new Set());
      counts[pick!]++;
    }
    // Each card ~ 25%, tolerance 3%
    for (const card of pool) {
      assertProportion(counts[card]! / N, 0.25, 0.03, `uniform pick of ${card}`);
    }
  });
});

// ============================================================================
// Dust + Upgrade helpers
// ============================================================================

describe('getDustForDuplicate', () => {
  it('returns 10/25/50/100 for common/magic/epic/legendary', () => {
    expect(getDustForDuplicate('common')).toBe(10);
    expect(getDustForDuplicate('magic')).toBe(25);
    expect(getDustForDuplicate('epic')).toBe(50);
    expect(getDustForDuplicate('legendary')).toBe(100);
  });
});

describe('getUpgradeCost', () => {
  it('returns 50/100/200 for upgrade flags Gold/Holo/Living', () => {
    expect(getUpgradeCost(1)).toBe(50);
    expect(getUpgradeCost(2)).toBe(100);
    expect(getUpgradeCost(4)).toBe(200);
  });
});
