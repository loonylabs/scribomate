import { describe, it, expect } from 'vitest';
import {
  MALE_VOICES,
  FEMALE_VOICES,
  ALL_VOICES,
  voicesForGender,
  isStrictGender,
} from '@/lib/voice/voicePool';
import { ELEVENLABS_VOICES, ELEVENLABS_VOICE_BY_ID } from '@/lib/voice/adminProviderVoices';

describe('voicePool (ElevenLabs catalog)', () => {
  describe('catalog derivation', () => {
    it('MALE_VOICES contains every male voice id and nothing else', () => {
      for (const id of MALE_VOICES) {
        expect(ELEVENLABS_VOICE_BY_ID[id]?.gender).toBe('male');
      }
      const catalogMales = ELEVENLABS_VOICES.filter((v) => v.gender === 'male').map((v) => v.id);
      expect([...MALE_VOICES].sort()).toEqual(catalogMales.sort());
    });

    it('FEMALE_VOICES contains every female voice id and nothing else', () => {
      for (const id of FEMALE_VOICES) {
        expect(ELEVENLABS_VOICE_BY_ID[id]?.gender).toBe('female');
      }
      const catalogFemales = ELEVENLABS_VOICES.filter((v) => v.gender === 'female').map((v) => v.id);
      expect([...FEMALE_VOICES].sort()).toEqual(catalogFemales.sort());
    });

    it('ALL_VOICES equals the full catalog', () => {
      expect([...ALL_VOICES].sort()).toEqual(ELEVENLABS_VOICES.map((v) => v.id).sort());
    });

    it('MALE_VOICES and FEMALE_VOICES are disjoint', () => {
      const maleSet = new Set(MALE_VOICES);
      for (const f of FEMALE_VOICES) {
        expect(maleSet.has(f)).toBe(false);
      }
    });
  });

  describe('voicesForGender', () => {
    it('returns MALE_VOICES for male', () => {
      expect(voicesForGender('male')).toBe(MALE_VOICES);
    });

    it('returns FEMALE_VOICES for female', () => {
      expect(voicesForGender('female')).toBe(FEMALE_VOICES);
    });

    it('returns ALL_VOICES for nonbinary', () => {
      expect(voicesForGender('nonbinary')).toBe(ALL_VOICES);
    });

    it('returns ALL_VOICES for unknown', () => {
      expect(voicesForGender('unknown')).toBe(ALL_VOICES);
    });

    it('returns ALL_VOICES for undefined', () => {
      expect(voicesForGender(undefined)).toBe(ALL_VOICES);
    });
  });

  describe('isStrictGender', () => {
    it('is true for male and female', () => {
      expect(isStrictGender('male')).toBe(true);
      expect(isStrictGender('female')).toBe(true);
    });

    it('is false for nonbinary, unknown, and undefined', () => {
      expect(isStrictGender('nonbinary')).toBe(false);
      expect(isStrictGender('unknown')).toBe(false);
      expect(isStrictGender(undefined)).toBe(false);
    });
  });
});
