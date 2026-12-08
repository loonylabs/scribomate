/**
 * Mira Cards — loadPitches helper tests.
 */

import { describe, it, expect } from 'vitest';
import {
  getAllPitches,
  getPitchById,
  getPitchesForAge,
  isPlayablePitch,
  getMissingCardsForPitch,
} from '@/lib/miraCards/loadPitches';

const STARTER_PACK = [
  'hero-mole-mortimer',
  'hero-firefly-pim',
  'hero-dragon-borian',
  'setting-library-under-hill',
  'setting-lantern-workshop',
  'setting-echo-wood',
  'conflict-forgotten-name',
  'conflict-cold-winter-day',
  'conflict-lost-laugh',
  'object-paper-boat',
  'virtue-courage',
];

describe('loadPitches', () => {
  it('getAllPitches returns a non-empty list', () => {
    expect(getAllPitches().length).toBeGreaterThan(0);
  });

  it('getPitchById returns the pitch for a valid ID', () => {
    const pitch = getPitchById('lina-dragon-laugh');
    expect(pitch).not.toBeNull();
    expect(pitch?.requires.hero).toBe('hero-dragon-borian');
  });

  it('getPitchById returns null for unknown ID', () => {
    expect(getPitchById('not-a-pitch')).toBeNull();
  });

  it('getPitchesForAge filters by ageRange inclusion', () => {
    const age5 = getPitchesForAge(5);
    for (const p of age5) {
      expect(p.ageRange.min).toBeLessThanOrEqual(5);
      expect(p.ageRange.max).toBeGreaterThanOrEqual(5);
    }
  });

  it('isPlayablePitch returns true when all 3 required cards are owned', () => {
    const pitch = getPitchById('lina-dragon-laugh')!;
    expect(isPlayablePitch(pitch, STARTER_PACK)).toBe(true);
  });

  it('isPlayablePitch returns false when missing a card', () => {
    const pitch = getPitchById('lina-dragon-laugh')!;
    const incomplete = STARTER_PACK.filter((id) => id !== 'hero-dragon-borian');
    expect(isPlayablePitch(pitch, incomplete)).toBe(false);
  });

  it('getMissingCardsForPitch lists missing required cards', () => {
    const pitch = getPitchById('lina-dragon-laugh')!;
    const incomplete = STARTER_PACK.filter(
      (id) => id !== 'hero-dragon-borian' && id !== 'setting-echo-wood',
    );
    const missing = getMissingCardsForPitch(pitch, incomplete);
    expect(missing.sort()).toEqual(['hero-dragon-borian', 'setting-echo-wood']);
  });

  it('getMissingCardsForPitch returns [] when fully playable', () => {
    const pitch = getPitchById('lina-dragon-laugh')!;
    expect(getMissingCardsForPitch(pitch, STARTER_PACK)).toEqual([]);
  });
});
