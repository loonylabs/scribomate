/**
 * Translation Schema Tests
 * Tests for translation-related schemas
 */

import { describe, it, expect } from 'vitest';
import {
  updateTranslationRequestSchema,
} from '@/lib/api/schemas/translation.schemas';

describe('updateTranslationRequestSchema', () => {
  const validRequest = {
    sectionId: '123e4567-e89b-12d3-a456-426614174000',
    bookId: '123e4567-e89b-12d3-a456-426614174001',
    targetLocale: 'en',
    translatedName: 'The Dark Forest',
    translatedContent: 'Once upon a time there was a dark forest.',
  };

  it('should accept valid request', () => {
    const result = updateTranslationRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
  });

  it('should reject empty translatedName', () => {
    const result = updateTranslationRequestSchema.safeParse({
      ...validRequest,
      translatedName: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject empty translatedContent', () => {
    const result = updateTranslationRequestSchema.safeParse({
      ...validRequest,
      translatedContent: '',
    });
    expect(result.success).toBe(false);
  });

  it('should reject non-UUID sectionId', () => {
    const result = updateTranslationRequestSchema.safeParse({
      ...validRequest,
      sectionId: 'not-uuid',
    });
    expect(result.success).toBe(false);
  });
});
