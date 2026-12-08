/**
 * Unit tests for the mastering profile resolution + settings.
 *
 * Asserts the values in profiles.config.ts are consistent (e.g. dialog has
 * tighter LRA than narration) and the source-default mapping is correct.
 */

import { describe, it, expect } from 'vitest';
import {
  MASTERING_PROFILES,
  defaultProfileForSource,
  isMasteringProfile,
} from '@/lib/services/audio-mastering/profiles.config';

describe('MASTERING_PROFILES', () => {
  it('defines all three profiles', () => {
    expect(MASTERING_PROFILES['tts-narration']).toBeDefined();
    expect(MASTERING_PROFILES['tts-dialog']).toBeDefined();
    expect(MASTERING_PROFILES['user-upload']).toBeDefined();
  });

  it('tts-narration uses LRA=9', () => {
    expect(MASTERING_PROFILES['tts-narration'].loudnessRangeLra).toBe(9);
  });

  it('tts-dialog has tighter LRA than tts-narration', () => {
    expect(MASTERING_PROFILES['tts-dialog'].loudnessRangeLra).toBeLessThan(
      MASTERING_PROFILES['tts-narration'].loudnessRangeLra,
    );
  });

  it('all profiles target -16 LUFS', () => {
    for (const profile of Object.values(MASTERING_PROFILES)) {
      expect(profile.loudnessTargetLufs).toBe(-16);
    }
  });

  it('all profiles use -1.5 dBTP true peak ceiling', () => {
    for (const profile of Object.values(MASTERING_PROFILES)) {
      expect(profile.loudnessTruePeakDb).toBe(-1.5);
    }
  });

  it('only user-upload runs the denoiser (TTS is synthetically clean)', () => {
    expect(MASTERING_PROFILES['user-upload'].denoiseNr).toBeGreaterThan(0);
    expect(MASTERING_PROFILES['tts-narration'].denoiseNr ?? 0).toBe(0);
    expect(MASTERING_PROFILES['tts-dialog'].denoiseNr ?? 0).toBe(0);
  });

  it('only user-upload runs the de-esser (TTS has no real sibilance)', () => {
    expect(MASTERING_PROFILES['user-upload'].deEsserIntensity ?? 0).toBeGreaterThan(0);
    expect(MASTERING_PROFILES['tts-narration'].deEsserIntensity ?? 0).toBe(0);
    expect(MASTERING_PROFILES['tts-dialog'].deEsserIntensity ?? 0).toBe(0);
  });

  it('user-upload uses higher HighPass for room rumble', () => {
    expect(MASTERING_PROFILES['user-upload'].highPassHz).toBeGreaterThan(
      MASTERING_PROFILES['tts-narration'].highPassHz,
    );
  });

  it('no profile uses LowPass — TTS top-end is preserved, user uploads are wideband', () => {
    expect(MASTERING_PROFILES['tts-narration'].lowPassHz).toBeUndefined();
    expect(MASTERING_PROFILES['tts-dialog'].lowPassHz).toBeUndefined();
    expect(MASTERING_PROFILES['user-upload'].lowPassHz).toBeUndefined();
  });

  it('TTS profiles run loudnorm in dynamic mode (linear=false) to hit -16 LUFS reliably', () => {
    expect(MASTERING_PROFILES['tts-narration'].loudnormLinear).toBe(false);
    expect(MASTERING_PROFILES['tts-dialog'].loudnormLinear).toBe(false);
  });

  it('user-upload defaults to linear loudnorm (preserves recorded dynamics)', () => {
    // undefined is treated as linear=true downstream
    expect(MASTERING_PROFILES['user-upload'].loudnormLinear ?? true).toBe(true);
  });

  it('all profiles emit 192 kbps / 44.1 kHz output', () => {
    for (const profile of Object.values(MASTERING_PROFILES)) {
      expect(profile.outputBitrateKbps).toBe(192);
      expect(profile.outputSampleRateHz).toBe(44100);
    }
  });
});

describe('defaultProfileForSource', () => {
  it('maps dialog-v2 to tts-dialog', () => {
    expect(defaultProfileForSource('dialog-v2')).toBe('tts-dialog');
  });

  it('maps single-v2-gemini-3.1 to tts-narration', () => {
    expect(defaultProfileForSource('single-v2-gemini-3.1')).toBe('tts-narration');
  });

  it('maps undefined source to tts-narration', () => {
    expect(defaultProfileForSource()).toBe('tts-narration');
    expect(defaultProfileForSource(undefined)).toBe('tts-narration');
  });
});

describe('isMasteringProfile', () => {
  it('accepts the three valid profile names', () => {
    expect(isMasteringProfile('tts-narration')).toBe(true);
    expect(isMasteringProfile('tts-dialog')).toBe(true);
    expect(isMasteringProfile('user-upload')).toBe(true);
  });

  it('rejects unknown values', () => {
    expect(isMasteringProfile('unknown')).toBe(false);
    expect(isMasteringProfile('')).toBe(false);
    expect(isMasteringProfile(null)).toBe(false);
    expect(isMasteringProfile(undefined)).toBe(false);
    expect(isMasteringProfile(42)).toBe(false);
  });
});
