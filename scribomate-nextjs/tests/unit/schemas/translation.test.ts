/**
 * Translation Schema Tests
 * Validates translateSectionRequestSchema Zod validation
 */

import { describe, it, expect } from 'vitest';
import { translateSectionRequestSchema } from '@/lib/api/schemas/translation.schemas';

describe('translateSectionRequestSchema', () => {
  const validRequest = {
    sectionId: '123e4567-e89b-12d3-a456-426614174000',
    bookId: '123e4567-e89b-12d3-a456-426614174001',
    sourceLocale: 'de',
    targetLocale: 'en',
    sourceText: 'Es war einmal ein dunkler Wald.',
    sourceName: 'Der dunkle Wald',
  };

  it('should accept a valid request', () => {
    const result = translateSectionRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
  });

  it('should accept a valid request with optional fields', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      model: 'gemini-2.5-flash',
      temperaturePreset: 'balanced',
      reasoningEffort: 'low',
    });
    expect(result.success).toBe(true);
  });

  it('should reject same source and target locale', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      targetLocale: 'de',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain('Target locale must differ');
    }
  });

  it('should reject empty source text', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      sourceText: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject empty source name', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      sourceName: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject invalid sectionId (not UUID)', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      sectionId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('should reject invalid bookId (not UUID)', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      bookId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('should reject invalid temperature preset', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      temperaturePreset: 'precise',
    });
    expect(result.success).toBe(false);
  });

  it('should reject locale codes shorter than 2 chars', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      sourceLocale: 'x',
    });
    expect(result.success).toBe(false);
  });

  it('should accept 5-char locale codes', () => {
    const result = translateSectionRequestSchema.safeParse({
      ...validRequest,
      sourceLocale: 'pt-BR',
      targetLocale: 'en-US',
    });
    expect(result.success).toBe(true);
  });
});
