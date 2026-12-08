/**
 * deriveTargets — quantitative build-target derivation from naturalSize × age.
 *
 * Covers all 8 size/age combinations (2 sizes × 4 ages). Asserts:
 *   - beatCount is clamped to BEAT_COUNT_RANGE[age] in both directions
 *   - minLocations / minChainHotspots / minUseCombos derive from the
 *     formula (Math.ceil etc. boundary cases)
 *   - actionsPerBeat is rounded sensibly
 */
import { describe, it, expect } from 'vitest';
import {
  deriveTargets,
  ACTION_BUDGET,
  PLAYTIME_MIN,
} from '@/lib/services/adventure/sizing';

describe('deriveTargets', () => {
  describe('action budget constants', () => {
    it('compact = 30, standard = 60 (drives ~15/30 min wall-clock)', () => {
      expect(ACTION_BUDGET.compact).toBe(30);
      expect(ACTION_BUDGET.standard).toBe(60);
    });

    it('playtime constants mirror the action budgets at ~30s/action', () => {
      expect(PLAYTIME_MIN.compact).toBe(15);
      expect(PLAYTIME_MIN.standard).toBe(30);
    });
  });

  describe('age 7-8 (BEAT_COUNT_RANGE 3-5)', () => {
    it('compact → 3 beats (round(30/12)=3, in range)', () => {
      const t = deriveTargets('compact', '7-8');
      expect(t.actionBudget).toBe(30);
      expect(t.beatCount).toBe(3);
      expect(t.minLocations).toBe(4); // ceil(3 × 1.3) = 4
      // raw = ceil(30 × 0.3) = 9; reconciled = max(9, ceil(9/4)*4 = 12) = 12
      // The reconciliation prevents per-location/global drift: the prompt's
      // per-location plan (ceil(9/4)=3 chain × 4 locations) would already
      // commit to 12 chain, so 9 as a global target was a contradiction.
      expect(t.minChainHotspots).toBe(12);
      expect(t.minUseCombos).toBe(3);
      expect(t.actionsPerBeat).toBe(10); // 30/3
    });

    it('standard → 5 beats (round(60/12)=5, clamped at range.max=5)', () => {
      const t = deriveTargets('standard', '7-8');
      expect(t.beatCount).toBe(5);
      expect(t.minLocations).toBe(7); // ceil(5 × 1.3) = 7
      // raw=18; reconciled = max(18, ceil(18/7)*7 = 21) = 21
      expect(t.minChainHotspots).toBe(21);
      expect(t.minUseCombos).toBe(5);
      expect(t.actionsPerBeat).toBe(12);
    });
  });

  describe('age 9-11 (BEAT_COUNT_RANGE 5-7)', () => {
    it('compact → 5 beats (clamped at range.min)', () => {
      const t = deriveTargets('compact', '9-11');
      expect(t.beatCount).toBe(5);
      expect(t.minLocations).toBe(7);
      // raw=9; reconciled = max(9, ceil(9/7)*7 = 14) = 14
      expect(t.minChainHotspots).toBe(14);
      expect(t.minUseCombos).toBe(5);
      expect(t.actionsPerBeat).toBe(6); // 30/5
    });

    it('standard → 5 beats (round(60/12)=5, hits range.min)', () => {
      const t = deriveTargets('standard', '9-11');
      expect(t.beatCount).toBe(5);
      expect(t.actionsPerBeat).toBe(12);
    });
  });

  describe('age 12-13 (BEAT_COUNT_RANGE 6-9)', () => {
    it('compact → 6 beats (clamped at range.min)', () => {
      const t = deriveTargets('compact', '12-13');
      expect(t.beatCount).toBe(6);
      expect(t.actionsPerBeat).toBe(5); // 30/6
    });

    it('standard → 6 beats (round(60/12)=5 → clamped to range.min=6)', () => {
      const t = deriveTargets('standard', '12-13');
      expect(t.beatCount).toBe(6);
      expect(t.minLocations).toBe(8);
      // raw=18; reconciled = max(18, ceil(18/8)*8 = 24) = 24
      // This is the exact reconciliation that caught the 2026-05-19 bug:
      // the prompt cited "≥9 chain" AND "ceil(9/8) × 8 = 16 chain", a
      // visible contradiction. After reconciliation, target = per-location ×
      // locations so prompt + validator agree on one number (24 here).
      expect(t.minChainHotspots).toBe(24);
      expect(t.minUseCombos).toBe(6);
      expect(t.actionsPerBeat).toBe(10);
    });
  });

  describe('age 14+ (BEAT_COUNT_RANGE 7-10)', () => {
    it('compact → 7 beats (clamped at range.min)', () => {
      const t = deriveTargets('compact', '14+');
      expect(t.beatCount).toBe(7);
      expect(t.actionsPerBeat).toBe(4); // round(30/7) = 4
    });

    it('standard → 7 beats (round(60/12)=5 → clamped to range.min=7)', () => {
      const t = deriveTargets('standard', '14+');
      expect(t.beatCount).toBe(7);
      expect(t.actionsPerBeat).toBe(9); // round(60/7) = 9
    });
  });

  describe('consistency invariants', () => {
    const sizes = ['compact', 'standard'] as const;
    const ages = ['7-8', '9-11', '12-13', '14+'] as const;

    for (const size of sizes) {
      for (const age of ages) {
        it(`${size} × ${age}: minLocations ≥ 4 and minChainHotspots ≥ minUseCombos`, () => {
          const t = deriveTargets(size, age);
          // Even at the smallest config (compact + 7-8 → 3 beats), we
          // need at least 4 locations so the map has somewhere to go.
          expect(t.minLocations).toBeGreaterThanOrEqual(4);
          // ChainHotspots must dominate useCombos — every combo lives on
          // a chain hotspot (or playerSelf), but not every chain hotspot
          // has a combo. The ratio is healthy at our budgets.
          expect(t.minChainHotspots).toBeGreaterThanOrEqual(t.minUseCombos);
        });

        it(`${size} × ${age}: minChainHotspots ≥ ceil(target / locations) × locations (reconciliation)`, () => {
          // The build-interactables prompt computes chainPerLocation as
          // ceil(minChainHotspots / minLocations) and multiplies back to
          // get the per-location-aggregated minimum. For the prompt's
          // accounting to align with the validator's adventure-wide floor
          // — preventing the 2026-05-19 "≥9 vs ceil(9/8)×8=16" drift —
          // minChainHotspots must be ≥ that per-location ceiling.
          const t = deriveTargets(size, age);
          const perLocationCeiling = Math.ceil(t.minChainHotspots / t.minLocations) * t.minLocations;
          expect(t.minChainHotspots).toBeGreaterThanOrEqual(perLocationCeiling);
        });
      }
    }
  });
});
