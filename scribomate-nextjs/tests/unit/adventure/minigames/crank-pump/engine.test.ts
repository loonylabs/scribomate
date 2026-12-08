/**
 * Crank Pump — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateBands,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/crank-pump/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Crank Pump — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { stagesTotal: 2, holdMsPerStage: 3000, bandWidth: 0.22, tapBoost: 0.12, decayPerSec: 0.30, overheatLevel: 0.95 }],
      ['medium', { stagesTotal: 4, holdMsPerStage: 3000, bandWidth: 0.18, tapBoost: 0.10, decayPerSec: 0.35, overheatLevel: 0.92 }],
      ['hard',   { stagesTotal: 6, holdMsPerStage: 3000, bandWidth: 0.14, tapBoost: 0.08, decayPerSec: 0.40, overheatLevel: 0.90 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('generateBands', () => {
    it('returns the right count and respects width', () => {
      const bands = generateBands(4, 0.18, seededRng(1));
      expect(bands).toHaveLength(4);
      for (const b of bands) {
        expect(b.bandMax - b.bandMin).toBeCloseTo(0.18, 5);
        expect(b.bandMin).toBeGreaterThanOrEqual(0.15);
        expect(b.bandMax).toBeLessThanOrEqual(0.77);
      }
    });
    it('consecutive bands are non-trivially apart (best-effort)', () => {
      const bands = generateBands(6, 0.14, seededRng(13));
      for (let i = 1; i < bands.length; i++) {
        const delta = Math.abs(bands[i]!.bandMin - bands[i - 1]!.bandMin);
        expect(delta).toBeGreaterThan(0.10);
      }
    });
    it('deterministic with same seed', () => {
      expect(generateBands(4, 0.18, seededRng(42))).toEqual(generateBands(4, 0.18, seededRng(42)));
    });
  });

  describe('reducer', () => {
    function startEasy(seed = 1) {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed },
        nowMs: 0,
      });
    }

    it('start initialises pumping with pre-generated stages', () => {
      const s = startEasy();
      expect(s.phase).toBe('pumping');
      expect(s.energy).toBe(0.3);
      expect(s.stages).toHaveLength(2);
      expect(s.currentStageIndex).toBe(0);
      expect(s.stagesCompleted).toBe(0);
    });

    it('tap boosts energy', () => {
      let s = startEasy();
      s = reduce(s, { type: 'tap', nowMs: 100 });
      expect(s.energy).toBeGreaterThan(0.3);
    });

    it('tick decays energy when out of band', () => {
      let s = startEasy();
      s = reduce(s, { type: 'tick', nowMs: 1000 });
      // 1s of 0.30/s decay
      expect(s.energy).toBeLessThan(0.3);
    });

    it('holding inside the first stage advances to the next stage', () => {
      let s = startEasy(); // 2 stages on easy
      // Snap energy into the centre of stage 1's band.
      const stage1 = s.stages[0]!;
      s = { ...s, energy: (stage1.bandMin + stage1.bandMax) / 2, lastTickAt: 0 };
      // Tick 3.5s (>3s holdMsPerStage). With decay 0.30/s, energy may drop
      // below the band — so tick in 200ms chunks and re-snap into the band.
      let now = 0;
      while (s.inBandMs < 3000 && now < 30_000 && s.phase === 'pumping') {
        now += 100;
        const cur = s.stages[s.currentStageIndex];
        if (cur && s.energy < cur.bandMin) {
          s = { ...s, energy: (cur.bandMin + cur.bandMax) / 2 };
        }
        s = reduce(s, { type: 'tick', nowMs: now });
      }
      expect(s.stagesCompleted).toBeGreaterThanOrEqual(1);
    });

    it('clearing ALL stages → success', () => {
      // Use medium (4 stages) for a meatier test.
      let s = reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'medium', seed: 1 },
        nowMs: 0,
      });
      let now = 0;
      while (s.phase === 'pumping' && now < 120_000) {
        now += 100;
        const cur = s.stages[s.currentStageIndex];
        if (cur) {
          // Keep energy centred in the current band.
          s = { ...s, energy: (cur.bandMin + cur.bandMax) / 2 };
        }
        s = reduce(s, { type: 'tick', nowMs: now });
      }
      expect(s.phase).toBe('done');
      expect(s.result?.outcome).toBe('success');
      expect(s.result?.metadata?.correctInputs).toBe(4);
    });

    it('overheating fails immediately', () => {
      let s = startEasy();
      // Spam taps to push past overheat (0.95)
      for (let i = 0; i < 20; i++) s = reduce(s, { type: 'tap', nowMs: i * 10 });
      expect(s.phase).toBe('done');
      expect(s.overheated).toBe(true);
      expect(s.result?.outcome).toBe('fail');
    });

    it('cancel with zero stages cleared → fail', () => {
      let s = startEasy();
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('fail');
      expect(s.result?.metadata?.correctInputs).toBe(0);
    });

    it('cancel with at least one stage cleared → partial', () => {
      let s = startEasy();
      // Fake-clear the first stage (advance state directly to exercise outcome path).
      s = { ...s, stagesCompleted: 1, currentStageIndex: 1, inBandMs: 0 };
      s = reduce(s, { type: 'cancel' });
      expect(s.result?.outcome).toBe('partial');
      expect(s.result?.metadata?.correctInputs).toBe(1);
    });

    it('reset returns to initial', () => {
      let s = startEasy();
      s = reduce(s, { type: 'reset' });
      expect(s).toEqual(createInitialState());
    });
  });
});
