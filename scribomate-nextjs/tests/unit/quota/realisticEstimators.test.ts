/**
 * Realistic Pre-Click Credit Estimators — Tests
 *
 * These estimators are the user-facing counterpart to the server-side worst-case
 * reservations. The display value MUST stay below the server worst-case for ALL
 * plausible inputs — otherwise the displayed "ca. X Credits" would exceed the
 * actual hold on the user's balance (most embarrassing failure mode).
 *
 * We don't import the server-side `estimateIllustratedBookLiteCredits` /
 * `estimateAdventureBuildCredits` here — those hit `calculateWorstCaseCredits`
 * which touches `cfg_models` via Supabase. Instead, we lock in:
 *
 *   - The exact calibration sample from 2026-05-24 (illustrated book + compact adventure)
 *   - Monotonicity: more inputs → strictly more credits
 *   - Fallback behaviour for missing character counts
 *
 * If anyone tweaks the constants, the calibration assertions fail loudly and
 * force a re-justification.
 */

import { describe, it, expect } from 'vitest';
import {
  estimateIllustratedBookLiteRealisticCredits,
  LITE_BASE_CREDITS,
  LITE_PER_ASSET_BUNDLE_CREDITS,
  LITE_FALLBACK_CHARACTER_COUNT,
} from '@/lib/quota/estimators/realistic/illustratedBookLite';
import {
  estimateAdventureBuildRealisticCredits,
  ADVENTURE_BUILD_BASE_CREDITS,
  ADVENTURE_BUILD_PER_BEAT_CREDITS,
} from '@/lib/quota/estimators/realistic/adventureBuild';
import {
  BEAT_COUNT_RANGE,
  type AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';

// ---------------------------------------------------------------------------
// Illustrated Book Lite
// ---------------------------------------------------------------------------

describe('estimateIllustratedBookLiteRealisticCredits', () => {
  it('matches the 2026-05-24 calibration sample (K=3, N=5 → ~45,000)', () => {
    const credits = estimateIllustratedBookLiteRealisticCredits({
      characterCount: 3,
      sectionCount: 5,
    });
    // 500 + (3 + 5) × 5,600 = 45,300
    expect(credits).toBe(45_300);
    // Sanity: within 5% of the actually-observed ~45k value
    expect(credits).toBeGreaterThanOrEqual(42_750);
    expect(credits).toBeLessThanOrEqual(47_250);
  });

  it('uses the linear K+N formula deterministically', () => {
    const credits = estimateIllustratedBookLiteRealisticCredits({
      characterCount: 2,
      sectionCount: 4,
    });
    expect(credits).toBe(LITE_BASE_CREDITS + (2 + 4) * LITE_PER_ASSET_BUNDLE_CREDITS);
  });

  it('falls back to LITE_FALLBACK_CHARACTER_COUNT when characterCount is undefined', () => {
    const credits = estimateIllustratedBookLiteRealisticCredits({
      characterCount: undefined,
      sectionCount: 5,
    });
    expect(credits).toBe(
      LITE_BASE_CREDITS + (LITE_FALLBACK_CHARACTER_COUNT + 5) * LITE_PER_ASSET_BUNDLE_CREDITS,
    );
  });

  it('falls back to LITE_FALLBACK_CHARACTER_COUNT when characterCount is 0', () => {
    const credits = estimateIllustratedBookLiteRealisticCredits({
      characterCount: 0,
      sectionCount: 5,
    });
    expect(credits).toBe(
      LITE_BASE_CREDITS + (LITE_FALLBACK_CHARACTER_COUNT + 5) * LITE_PER_ASSET_BUNDLE_CREDITS,
    );
  });

  it('is monotonic in characterCount', () => {
    const a = estimateIllustratedBookLiteRealisticCredits({ characterCount: 2, sectionCount: 5 });
    const b = estimateIllustratedBookLiteRealisticCredits({ characterCount: 4, sectionCount: 5 });
    expect(b).toBeGreaterThan(a);
  });

  it('is monotonic in sectionCount', () => {
    const a = estimateIllustratedBookLiteRealisticCredits({ characterCount: 3, sectionCount: 3 });
    const b = estimateIllustratedBookLiteRealisticCredits({ characterCount: 3, sectionCount: 9 });
    expect(b).toBeGreaterThan(a);
  });

  it('clamps negative sectionCount to 0 (still valid baseline)', () => {
    const credits = estimateIllustratedBookLiteRealisticCredits({
      characterCount: 3,
      sectionCount: -2,
    });
    expect(credits).toBe(LITE_BASE_CREDITS + 3 * LITE_PER_ASSET_BUNDLE_CREDITS);
  });

  it('stays well below an upper-bound proxy of the server worst-case', () => {
    // Server worst-case envelopes K_MAX=8, N_MAX=12 and pads every LLM call to
    // maxTokens. Empirically that's deep in 6-digit territory. A realistic
    // 8/12 run from our formula is ~112k — which must be below the server
    // worst-case envelope. We don't import the server estimator here (it hits
    // Supabase via cfg_models); instead, we lock in that our worst plausible
    // realistic stays below 150k. If it ever crosses, re-calibrate.
    const upperRealistic = estimateIllustratedBookLiteRealisticCredits({
      characterCount: 8,
      sectionCount: 12,
    });
    expect(upperRealistic).toBeLessThan(150_000);
  });
});

// ---------------------------------------------------------------------------
// Adventure Build
// ---------------------------------------------------------------------------

describe('estimateAdventureBuildRealisticCredits', () => {
  it('matches the 2026-05-24 calibration sample (7-8, compact build → ~10,000)', () => {
    const credits = estimateAdventureBuildRealisticCredits({ ageGroup: '7-8' });
    // 7-8 beat range is 3-5, midpoint = 4. 7000 + 4 × 750 = 10,000.
    expect(credits).toBe(10_000);
  });

  it('uses the midpoint of BEAT_COUNT_RANGE for each age group', () => {
    const cases: Array<{ ageGroup: AdventureEligibleAgeGroup; expectedMid: number }> = [
      { ageGroup: '7-8', expectedMid: 4 },
      { ageGroup: '9-11', expectedMid: 6 },
      { ageGroup: '12-13', expectedMid: 8 }, // (6+9)/2 = 7.5 → round → 8
      { ageGroup: '14+', expectedMid: 9 },   // (7+10)/2 = 8.5 → round → 9
    ];
    for (const { ageGroup, expectedMid } of cases) {
      const credits = estimateAdventureBuildRealisticCredits({ ageGroup });
      expect(credits).toBe(ADVENTURE_BUILD_BASE_CREDITS + expectedMid * ADVENTURE_BUILD_PER_BEAT_CREDITS);
    }
  });

  it('is monotonic across maturity groups (older → more beats → more credits)', () => {
    const c78 = estimateAdventureBuildRealisticCredits({ ageGroup: '7-8' });
    const c911 = estimateAdventureBuildRealisticCredits({ ageGroup: '9-11' });
    const c1213 = estimateAdventureBuildRealisticCredits({ ageGroup: '12-13' });
    const c14 = estimateAdventureBuildRealisticCredits({ ageGroup: '14+' });
    expect(c911).toBeGreaterThan(c78);
    expect(c1213).toBeGreaterThan(c911);
    expect(c14).toBeGreaterThan(c1213);
  });

  it('stays well below the server worst-case envelope for every eligible age group', () => {
    // Same rationale as the Lite ceiling check — we don't reach into the
    // server estimator (it hits Supabase). The Adventure worst-case is
    // ~2× (beats + cast + map + items + interactables + dares + self) + intro,
    // each pass padded to maxTokens. Realistic for the largest age group is
    // ~14.25k, which is well under 80k.
    for (const ageGroup of Object.keys(BEAT_COUNT_RANGE) as AdventureEligibleAgeGroup[]) {
      const credits = estimateAdventureBuildRealisticCredits({ ageGroup });
      expect(credits).toBeLessThan(80_000);
    }
  });
});
