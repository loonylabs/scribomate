/**
 * Typed ffmpeg filter builders for the mastering pipeline.
 *
 * Filter strings are passed to `execFile('ffmpeg', ['-af', ...])` as a single
 * argv element — the shell never sees them — but we still build them via
 * typed builders only (no string concat from arbitrary input) to keep the
 * filter-graph syntax under tight control.
 *
 * @since AM01 (Audio Mastering Foundation)
 */

import type { LoudnormPass1Stats } from './types';

/** `highpass=f=<hz>` — removes rumble below `hz`. */
export function buildHighPassFilter(hz: number): string {
  return `highpass=f=${hz}`;
}

/** `lowpass=f=<hz>` — clips top-end TTS artefacts. */
export function buildLowPassFilter(hz: number): string {
  return `lowpass=f=${hz}`;
}

/**
 * `afftdn=nr=<nr>:nf=<nf>` — FFT denoise.
 *
 * - `nr` — noise reduction in dB (10 = light, 20 = aggressive).
 * - `nf` — noise floor in dB (typical -25).
 */
export function buildDenoiseFilter(nr: number, nf: number): string {
  return `afftdn=nr=${nr}:nf=${nf}`;
}

/**
 * `deesser=i=<intensity>` — sibilance reduction.
 *
 * `intensity` clamped to [0.0, 1.0] and serialized with two decimals so the
 * filter string stays stable across re-runs.
 */
export function buildDeesserFilter(intensity: number): string {
  const clamped = Math.max(0, Math.min(1, intensity));
  return `deesser=i=${clamped.toFixed(2)}`;
}

export interface CompressorOptions {
  thresholdDb: number;
  ratio: number;
  attackMs: number;
  releaseMs: number;
  makeupDb: number;
}

/**
 * `acompressor=threshold=<>dB:ratio=<>:attack=<>:release=<>:makeup=<>`
 *
 * Order is fixed so generated filter strings are deterministic — important
 * for snapshot tests and idempotency assertions.
 */
export function buildCompressorFilter(opts: CompressorOptions): string {
  return [
    `acompressor=threshold=${opts.thresholdDb}dB`,
    `ratio=${opts.ratio}`,
    `attack=${opts.attackMs}`,
    `release=${opts.releaseMs}`,
    `makeup=${opts.makeupDb}`,
  ].join(':');
}

export interface LoudnormTargets {
  /** Target integrated loudness (LUFS, e.g. -16). */
  lufs: number;
  /** Target true peak ceiling (dBTP, e.g. -1.5). */
  tp: number;
  /** Target loudness range (LU, e.g. 9). */
  lra: number;
}

/**
 * Pass 1 — measure-only. ffmpeg writes the JSON measurement to stderr; the
 * pipeline parses it and feeds the values into pass 2.
 */
export function buildLoudnormMeasureFilter(opts: LoudnormTargets): string {
  return [
    `loudnorm=I=${opts.lufs}`,
    `TP=${opts.tp}`,
    `LRA=${opts.lra}`,
    `print_format=json`,
  ].join(':');
}

export interface LoudnormApplyOptions extends LoudnormTargets, LoudnormPass1Stats {
  /**
   * Use the linear algorithm (preserves dynamics, conservative gain).
   *
   * Tradeoff:
   *   - `true`  — phase-/transient-preserving, but backs off when the required
   *               correction exceeds the available headroom → output may land
   *               below target LUFS for already-loud sources.
   *   - `false` — dynamic algorithm, hits target reliably; can pump on
   *               heavily-modulated audio.
   *
   * Default `true` to preserve the original v1.0 behaviour for callers that
   * don't pass a value. TTS profiles set `false` because TTS audio is mostly
   * sustained speech and hitting -16 LUFS reliably matters more than transient
   * preservation.
   */
  linear?: boolean;
}

/**
 * Pass 2 — apply normalization with the measured values from pass 1.
 */
export function buildLoudnormApplyFilter(opts: LoudnormApplyOptions): string {
  const linear = opts.linear ?? true;
  return [
    `loudnorm=I=${opts.lufs}`,
    `TP=${opts.tp}`,
    `LRA=${opts.lra}`,
    `measured_I=${opts.inputI}`,
    `measured_TP=${opts.inputTp}`,
    `measured_LRA=${opts.inputLra}`,
    `measured_thresh=${opts.inputThresh}`,
    `offset=${opts.targetOffset}`,
    `linear=${linear ? 'true' : 'false'}`,
    `print_format=summary`,
  ].join(':');
}
