/**
 * Unit tests for the typed ffmpeg filter builders.
 *
 * No real ffmpeg calls — these only assert string serialization so the
 * filter graph stays deterministic across re-runs.
 */

import { describe, it, expect } from 'vitest';
import {
  buildHighPassFilter,
  buildLowPassFilter,
  buildDenoiseFilter,
  buildDeesserFilter,
  buildCompressorFilter,
  buildLoudnormMeasureFilter,
  buildLoudnormApplyFilter,
} from '@/lib/services/audio-mastering/ffmpeg-filters';

describe('buildHighPassFilter', () => {
  it('formats correct ffmpeg filter string', () => {
    expect(buildHighPassFilter(80)).toBe('highpass=f=80');
    expect(buildHighPassFilter(100)).toBe('highpass=f=100');
  });
});

describe('buildLowPassFilter', () => {
  it('formats correct ffmpeg filter string', () => {
    expect(buildLowPassFilter(12000)).toBe('lowpass=f=12000');
  });
});

describe('buildDenoiseFilter', () => {
  it('serializes nr and nf', () => {
    expect(buildDenoiseFilter(10, -25)).toBe('afftdn=nr=10:nf=-25');
    expect(buildDenoiseFilter(20, -30)).toBe('afftdn=nr=20:nf=-30');
  });
});

describe('buildDeesserFilter', () => {
  it('clamps to [0, 1] and serializes with two decimals', () => {
    expect(buildDeesserFilter(0.4)).toBe('deesser=i=0.40');
    expect(buildDeesserFilter(0.5)).toBe('deesser=i=0.50');
    expect(buildDeesserFilter(-0.5)).toBe('deesser=i=0.00');
    expect(buildDeesserFilter(1.5)).toBe('deesser=i=1.00');
  });
});

describe('buildCompressorFilter', () => {
  it('serializes all options into ffmpeg syntax with stable order', () => {
    const result = buildCompressorFilter({
      thresholdDb: -20,
      ratio: 2.5,
      attackMs: 5,
      releaseMs: 50,
      makeupDb: 2,
    });
    expect(result).toBe(
      'acompressor=threshold=-20dB:ratio=2.5:attack=5:release=50:makeup=2',
    );
  });

  it('handles tighter ratios (dialog profile)', () => {
    const result = buildCompressorFilter({
      thresholdDb: -20,
      ratio: 3,
      attackMs: 5,
      releaseMs: 50,
      makeupDb: 2,
    });
    expect(result).toContain('ratio=3');
  });
});

describe('buildLoudnormMeasureFilter', () => {
  it('builds pass-1 measure filter with json print format', () => {
    const result = buildLoudnormMeasureFilter({ lufs: -16, tp: -1.5, lra: 9 });
    expect(result).toBe('loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json');
  });
});

describe('buildLoudnormApplyFilter', () => {
  const baseOpts = {
    lufs: -16,
    tp: -1.5,
    lra: 9,
    inputI: -22.3,
    inputTp: -3.1,
    inputLra: 11.4,
    inputThresh: -32.5,
    targetOffset: 0.5,
  };

  it('serializes target + measured values', () => {
    const result = buildLoudnormApplyFilter(baseOpts);
    expect(result).toContain('loudnorm=I=-16');
    expect(result).toContain('TP=-1.5');
    expect(result).toContain('LRA=9');
    expect(result).toContain('measured_I=-22.3');
    expect(result).toContain('measured_TP=-3.1');
    expect(result).toContain('measured_LRA=11.4');
    expect(result).toContain('measured_thresh=-32.5');
    expect(result).toContain('offset=0.5');
    expect(result).toContain('print_format=summary');
  });

  it('defaults to linear=true when no flag is passed (backwards compat)', () => {
    expect(buildLoudnormApplyFilter(baseOpts)).toContain('linear=true');
  });

  it('emits linear=false when caller opts into the dynamic algorithm', () => {
    const result = buildLoudnormApplyFilter({ ...baseOpts, linear: false });
    expect(result).toContain('linear=false');
    expect(result).not.toContain('linear=true');
  });

  it('emits linear=true when caller explicitly opts in', () => {
    const result = buildLoudnormApplyFilter({ ...baseOpts, linear: true });
    expect(result).toContain('linear=true');
  });
});
