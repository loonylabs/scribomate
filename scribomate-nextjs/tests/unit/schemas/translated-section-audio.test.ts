/**
 * Tests for translated section audio schema validation
 *
 * @since Per-Language TTS (TR03)
 */

import { describe, it, expect } from 'vitest';
import { initiateTranslatedSectionAudioRequestSchema } from '@/lib/api/schemas/translation.schemas';

describe('initiateTranslatedSectionAudioRequestSchema', () => {
  const validRequest = {
    bookId: '123e4567-e89b-12d3-a456-426614174000',
    targetLocale: 'en',
    ttsModel: 'google/tts-chirp3',
    ttsVoice: 'en-US-Chirp3-HD-Aoede',
    sectionId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  };

  it('should accept a valid request', () => {
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
  });

  it('should reject missing bookId', () => {
    const { bookId, ...rest } = validRequest;
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('should reject invalid bookId (not UUID)', () => {
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse({
      ...validRequest,
      bookId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing targetLocale', () => {
    const { targetLocale, ...rest } = validRequest;
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('should reject empty targetLocale', () => {
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse({
      ...validRequest,
      targetLocale: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing ttsModel', () => {
    const { ttsModel, ...rest } = validRequest;
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('should reject empty ttsModel', () => {
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse({
      ...validRequest,
      ttsModel: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject missing ttsVoice', () => {
    const { ttsVoice, ...rest } = validRequest;
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('should reject empty ttsVoice', () => {
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse({
      ...validRequest,
      ttsVoice: '',
    });
    expect(result.success).toBe(false);
  });

  it('should accept long locale codes', () => {
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse({
      ...validRequest,
      targetLocale: 'pt-BR',
    });
    expect(result.success).toBe(true);
  });

  it('should reject overly long locale codes (>5 chars)', () => {
    const result = initiateTranslatedSectionAudioRequestSchema.safeParse({
      ...validRequest,
      targetLocale: 'en-US-extra',
    });
    expect(result.success).toBe(false);
  });
});
