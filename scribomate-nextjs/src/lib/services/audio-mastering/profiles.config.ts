/**
 * Mastering profile configurations.
 *
 * Three profiles cover the relevant audio sources today:
 *
 * - `tts-narration` — Single-voice narration (Gemini 3.1 TTS, ~5–60 s sections).
 *                     Minimal-invasive: HighPass + Compressor + Loudnorm.
 *                     No Denoise / De-Esser / LowPass — TTS is synthetic and
 *                     adding those filters introduces "musical noise" artefacts
 *                     and a dull top-end without solving any real problem.
 * - `tts-dialog`    — Multi-voice dialog. Same minimal chain as tts-narration
 *                     but with a tighter LRA target (7) for inter-speaker
 *                     consistency and a higher compression ratio.
 * - `user-upload`   — Reserved for future user-uploaded audio. Full chain
 *                     (HighPass + Denoise + De-Esser + Compressor + Loudnorm)
 *                     because user recordings have real noise floors and
 *                     real sibilants worth taming.
 *
 * @since AM01 (Audio Mastering Foundation)
 */

import type { MasteringProfile } from './types';

export interface ProfileSettings {
  /** HighPass cutoff in Hz (rumble removal). */
  highPassHz: number;
  /** LowPass cutoff in Hz (TTS artefact clipping). Optional — omit for transparent passes. */
  lowPassHz?: number;
  /**
   * afftdn `nr=` value — noise reduction strength in dB.
   * Omit (or 0) to skip the denoise step entirely (recommended for TTS,
   * which has no noise floor — afftdn would invent "musical noise" artefacts).
   */
  denoiseNr?: number;
  /** afftdn `nf=` value — noise floor in dB. Required when `denoiseNr` is set. */
  denoiseNf?: number;
  /**
   * De-esser intensity in [0.0, 1.0]. Omit (or 0) to skip — TTS has no real
   * sibilance to tame and the filter degrades top-end clarity.
   */
  deEsserIntensity?: number;
  /** Compressor threshold in dB. */
  compressorThresholdDb: number;
  /** Compressor ratio (e.g. 2.5 = 2.5:1). */
  compressorRatio: number;
  /** Compressor attack in ms. */
  compressorAttackMs: number;
  /** Compressor release in ms. */
  compressorReleaseMs: number;
  /** Compressor makeup gain in dB. */
  compressorMakeupDb: number;
  /** Loudnorm target integrated loudness (LUFS). */
  loudnessTargetLufs: number;
  /** Loudnorm true peak ceiling (dBTP). */
  loudnessTruePeakDb: number;
  /** Loudnorm loudness range (LU). */
  loudnessRangeLra: number;
  /**
   * Use loudnorm `linear=true` (preserves transients, conservative) or
   * `linear=false` (dynamic algorithm, hits target reliably). Defaults to
   * `true` when undefined.
   *
   * TTS profiles set this to `false` because hitting -16 LUFS reliably
   * matters more than transient preservation — TTS speech is sustained.
   */
  loudnormLinear?: boolean;
  /** Output bitrate in kbps. */
  outputBitrateKbps: number;
  /** Output sample rate in Hz. */
  outputSampleRateHz: number;
}

export const MASTERING_PROFILES: Record<MasteringProfile, ProfileSettings> = {
  // Minimal chain: HighPass (gentle) → Compressor (drift control) → Loudnorm.
  // Hitting -16 LUFS reliably is the entire point; transient preservation
  // matters less for sustained narration → linear=false.
  'tts-narration': {
    highPassHz: 60,
    compressorThresholdDb: -22,
    compressorRatio: 2.5,
    compressorAttackMs: 5,
    compressorReleaseMs: 50,
    compressorMakeupDb: 2,
    loudnessTargetLufs: -16,
    loudnessTruePeakDb: -1.5,
    loudnessRangeLra: 9,
    loudnormLinear: false,
    outputBitrateKbps: 192,
    outputSampleRateHz: 44100,
  },
  // Same minimal chain as narration; tighter LRA + ratio for inter-voice
  // consistency across speakers in adjacent dialog segments.
  'tts-dialog': {
    highPassHz: 60,
    compressorThresholdDb: -22,
    compressorRatio: 3,
    compressorAttackMs: 5,
    compressorReleaseMs: 50,
    compressorMakeupDb: 2,
    loudnessTargetLufs: -16,
    loudnessTruePeakDb: -1.5,
    loudnessRangeLra: 7,
    loudnormLinear: false,
    outputBitrateKbps: 192,
    outputSampleRateHz: 44100,
  },
  // Full studio-style chain — user recordings have real noise/sibilance
  // problems worth fixing. linear=true (default) preserves dynamics of
  // recorded speech.
  'user-upload': {
    highPassHz: 100,
    denoiseNr: 20,
    denoiseNf: -25,
    deEsserIntensity: 0.5,
    compressorThresholdDb: -22,
    compressorRatio: 2,
    compressorAttackMs: 8,
    compressorReleaseMs: 60,
    compressorMakeupDb: 3,
    loudnessTargetLufs: -16,
    loudnessTruePeakDb: -1.5,
    loudnessRangeLra: 11,
    outputBitrateKbps: 192,
    outputSampleRateHz: 44100,
  },
};

/**
 * Picks the default profile for a TTS audio source marker.
 * `dialog-v2` → tighter `tts-dialog`; everything else → `tts-narration`.
 *
 * The mastering API may override this via the `profile` request param.
 */
export function defaultProfileForSource(
  source?: 'single-v2-gemini-3.1' | 'dialog-v2',
): MasteringProfile {
  if (source === 'dialog-v2') return 'tts-dialog';
  return 'tts-narration';
}

/**
 * Type guard for runtime validation (e.g. from CLI args or untyped JSON).
 */
export function isMasteringProfile(value: unknown): value is MasteringProfile {
  return value === 'tts-narration' || value === 'tts-dialog' || value === 'user-upload';
}
