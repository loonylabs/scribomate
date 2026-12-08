/**
 * Audio Mastering Service — Public Type Definitions
 *
 * @since AM01 (Audio Mastering Foundation)
 */

/**
 * Mastering profile.
 *
 * - `tts-narration` — Single-voice TTS narration (default for `source='single-v2-gemini-3.1'`).
 * - `tts-dialog`    — Multi-voice TTS dialog with tighter inter-voice consistency.
 * - `user-upload`   — User-recorded uploads (more aggressive denoise + higher HighPass).
 */
export type MasteringProfile = 'tts-narration' | 'tts-dialog' | 'user-upload';

/**
 * Optional hints. Reserved for future tuning (e.g. language-aware EQ tweaks,
 * whisper-passage handling). Not used in v1.0.
 */
export interface MasteringHints {
  language?: string;
}

/**
 * Loudness measurement before/after mastering.
 *
 * All values come from ffmpeg `loudnorm` filter output (pass 1 = input,
 * pass 2 summary = output).
 */
export interface MasteringMeasurement {
  /** Integrated loudness of the input signal (LUFS). */
  inputLufs: number;
  /** Integrated loudness of the output signal (LUFS). */
  outputLufs: number;
  /** True peak of the input signal (dBTP). */
  inputPeak: number;
  /** True peak of the output signal (dBTP). */
  outputPeak: number;
  /** Loudness range of the input signal (LU). */
  inputLra: number;
  /** Loudness range of the output signal (LU). */
  outputLra: number;
  /** Audio duration in seconds (from ffmpeg, post-processing). */
  durationSec: number;
}

/**
 * Result of a successful mastering pass.
 */
export interface MasteringResult {
  /** Mastered MP3 buffer. */
  buffer: Buffer;
  /** Loudness measurements (input + output). */
  measurement: MasteringMeasurement;
  /** Pipeline version that produced this result (= `MASTERING_VERSION` at run time). */
  version: string;
  /** Profile that was actually applied. */
  profileUsed: MasteringProfile;
}

/**
 * Error thrown by the mastering pipeline.
 *
 * The original cause (ffmpeg stderr, fs error, etc.) is preserved on `cause`
 * for logging/debugging.
 */
export class MasteringError extends Error {
  public readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'MasteringError';
    this.cause = cause;
  }
}

/**
 * Parsed loudnorm pass-1 output. Values feed into pass-2 as `measured_*`
 * filter parameters and double as the input portion of `MasteringMeasurement`.
 */
export interface LoudnormPass1Stats {
  inputI: number;
  inputTp: number;
  inputLra: number;
  inputThresh: number;
  targetOffset: number;
}

/**
 * Parsed loudnorm pass-2 (output summary) values.
 */
export interface LoudnormPass2Stats {
  outputI: number;
  outputTp: number;
  outputLra: number;
  outputThresh: number;
}
