/**
 * audioFade utilities tests
 *
 * Covers the shared linear fade math used by both the Timeline Editor
 * preview and the Remotion export.
 */

import { describe, test, expect, vi } from 'vitest';
import { computeFadeMultiplier, computeClipGain, scheduleFadeEnvelope } from '@/shared/utils/audioFade';

describe('computeFadeMultiplier', () => {
  test('returns 1 when no fades are configured', () => {
    expect(computeFadeMultiplier(0, 10, 0, 0)).toBe(1);
    expect(computeFadeMultiplier(5, 10, 0, 0)).toBe(1);
    expect(computeFadeMultiplier(10, 10, 0, 0)).toBe(1);
  });

  test('applies linear fade in from 0 to full volume', () => {
    // fadeIn=2s, duration=10s
    expect(computeFadeMultiplier(0, 10, 2, 0)).toBe(0);
    expect(computeFadeMultiplier(1, 10, 2, 0)).toBe(0.5);
    expect(computeFadeMultiplier(2, 10, 2, 0)).toBe(1);
    expect(computeFadeMultiplier(5, 10, 2, 0)).toBe(1);
  });

  test('applies linear fade out to 0 at clip end', () => {
    // fadeOut=2s, duration=10s → fadeOut starts at t=8
    expect(computeFadeMultiplier(7, 10, 0, 2)).toBe(1);
    expect(computeFadeMultiplier(8, 10, 0, 2)).toBe(1);
    expect(computeFadeMultiplier(9, 10, 0, 2)).toBe(0.5);
    expect(computeFadeMultiplier(10, 10, 0, 2)).toBe(0);
  });

  test('combines fade in and fade out on the same clip', () => {
    // fadeIn=1s, fadeOut=1s, duration=10s
    expect(computeFadeMultiplier(0, 10, 1, 1)).toBe(0);
    expect(computeFadeMultiplier(0.5, 10, 1, 1)).toBe(0.5);
    expect(computeFadeMultiplier(1, 10, 1, 1)).toBe(1);
    expect(computeFadeMultiplier(5, 10, 1, 1)).toBe(1);
    expect(computeFadeMultiplier(9, 10, 1, 1)).toBe(1);
    expect(computeFadeMultiplier(9.5, 10, 1, 1)).toBe(0.5);
    expect(computeFadeMultiplier(10, 10, 1, 1)).toBe(0);
  });

  test('clamps overlapping fades proportionally when fadeIn + fadeOut > duration', () => {
    // fadeIn=6s, fadeOut=6s, duration=8s → scaled to 4+4=8
    // At t=4 (middle), both fades meet → should be at ~1.0 (peak of both ramps)
    const mid = computeFadeMultiplier(4, 8, 6, 6);
    expect(mid).toBeGreaterThan(0.99);
    expect(mid).toBeLessThanOrEqual(1);
    // At t=0 should still be 0
    expect(computeFadeMultiplier(0, 8, 6, 6)).toBe(0);
    // At t=8 should still be 0
    expect(computeFadeMultiplier(8, 8, 6, 6)).toBe(0);
  });

  test('handles zero-duration clips gracefully', () => {
    expect(computeFadeMultiplier(0, 0, 1, 1)).toBe(0);
  });

  test('handles localTime outside clip bounds', () => {
    // Negative time → fade-in start (0 if fadeIn > 0)
    expect(computeFadeMultiplier(-1, 10, 2, 0)).toBe(0);
    // Beyond duration → fade-out end (0 if fadeOut > 0)
    expect(computeFadeMultiplier(11, 10, 0, 2)).toBe(0);
    // Negative time with no fadeIn → full volume
    expect(computeFadeMultiplier(-1, 10, 0, 0)).toBe(1);
  });

  test('never returns values outside [0, 1]', () => {
    for (let t = -1; t <= 11; t += 0.5) {
      const value = computeFadeMultiplier(t, 10, 2, 3);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});

describe('computeClipGain', () => {
  test('multiplies base volume with fade envelope', () => {
    const clip = {
      duration: 10,
      volume: 0.5,
      fadeIn: { duration: 2 },
      fadeOut: { duration: 2 },
    };
    // Middle of clip: full envelope (1.0) * volume (0.5) = 0.5
    expect(computeClipGain(5, clip)).toBe(0.5);
    // Start of fade-in: 0 * 0.5 = 0
    expect(computeClipGain(0, clip)).toBe(0);
    // Halfway through fade-in: 0.5 * 0.5 = 0.25
    expect(computeClipGain(1, clip)).toBe(0.25);
  });

  test('respects volume when no fades are set', () => {
    const clip = { duration: 10, volume: 0.7 };
    expect(computeClipGain(0, clip)).toBeCloseTo(0.7);
    expect(computeClipGain(5, clip)).toBeCloseTo(0.7);
    expect(computeClipGain(10, clip)).toBeCloseTo(0.7);
  });

  test('returns 0 when volume is 0 regardless of fade state', () => {
    const clip = {
      duration: 10,
      volume: 0,
      fadeIn: { duration: 2 },
      fadeOut: { duration: 2 },
    };
    expect(computeClipGain(5, clip)).toBe(0);
  });

  test('handles fade-in only (no fade-out)', () => {
    const clip = {
      duration: 10,
      volume: 1,
      fadeIn: { duration: 2 },
    };
    expect(computeClipGain(0, clip)).toBe(0);
    expect(computeClipGain(1, clip)).toBe(0.5);
    expect(computeClipGain(2, clip)).toBe(1);
    expect(computeClipGain(10, clip)).toBe(1);
  });
});

describe('scheduleFadeEnvelope', () => {
  /** Minimal AudioParam mock that records automation calls. */
  function createMockGainParam() {
    return {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    };
  }

  test('schedules fade in, sustain, and fade out relative to startAt', () => {
    const param = createMockGainParam();
    scheduleFadeEnvelope(param as unknown as AudioParam, 100, {
      effectiveDuration: 10,
      baseVolume: 0.8,
      fadeInDuration: 2,
      fadeOutDuration: 3,
    });

    // Fade in: 0 at t=100, 0.8 at t=102
    expect(param.setValueAtTime).toHaveBeenCalledWith(0, 100);
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(0.8, 102);
    // Sustain hold: 0.8 at t=107 (start of fade out = end - fOut = 110 - 3)
    expect(param.setValueAtTime).toHaveBeenCalledWith(0.8, 107);
    // Fade out: 0 at t=110 (= startAt + effectiveDuration)
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(0, 110);
  });

  test('schedules a constant volume when no fades are configured', () => {
    const param = createMockGainParam();
    scheduleFadeEnvelope(param as unknown as AudioParam, 0, {
      effectiveDuration: 5,
      baseVolume: 0.5,
      fadeInDuration: 0,
      fadeOutDuration: 0,
    });

    expect(param.setValueAtTime).toHaveBeenCalledWith(0.5, 0);
    expect(param.setValueAtTime).toHaveBeenCalledTimes(1);
    expect(param.linearRampToValueAtTime).not.toHaveBeenCalled();
  });

  test('clamps overlapping fades proportionally', () => {
    const param = createMockGainParam();
    // fadeIn=6 + fadeOut=6 = 12 > duration 8 → scale = 8/12 → each becomes ~5.333
    scheduleFadeEnvelope(param as unknown as AudioParam, 0, {
      effectiveDuration: 8,
      baseVolume: 1,
      fadeInDuration: 6,
      fadeOutDuration: 6,
    });

    // Fade in end should be scaled to ~5.333
    const expectedFadeInEnd = 8 * (6 / 12);
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(1, expectedFadeInEnd);
    // Fade out should end exactly at duration (=8)
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(0, 8);
  });

  test('clamps baseVolume to [0, 1]', () => {
    const param = createMockGainParam();
    scheduleFadeEnvelope(param as unknown as AudioParam, 0, {
      effectiveDuration: 5,
      baseVolume: 1.5, // out of range
      fadeInDuration: 0,
      fadeOutDuration: 0,
    });
    expect(param.setValueAtTime).toHaveBeenCalledWith(1, 0);
  });
});
