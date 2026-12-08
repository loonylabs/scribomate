// tests/unit/schemas/media.schemas.test.ts

import { describe, it, expect } from 'vitest';
import { uploadUserVideoSchema } from '@/lib/api/schemas/media.schemas';

describe('uploadUserVideoSchema', () => {
  it('accepts global scope without bookId', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'global',
      durationSeconds: 30,
    });
    expect(result.success).toBe(true);
  });

  it('accepts book scope with bookId', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'book',
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      durationSeconds: 10,
    });
    expect(result.success).toBe(true);
  });

  it('accepts optional name', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'global',
      durationSeconds: 15,
      name: 'My Video',
    });
    expect(result.success).toBe(true);
  });

  it('rejects book scope without bookId', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'book',
      durationSeconds: 10,
    });
    expect(result.success).toBe(false);
  });

  it('rejects duration over 60s', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'global',
      durationSeconds: 90,
    });
    expect(result.success).toBe(false);
  });

  it('rejects negative duration', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'global',
      durationSeconds: -5,
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid scope', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'invalid',
      durationSeconds: 10,
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid bookId format', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'book',
      bookId: 'not-a-uuid',
      durationSeconds: 10,
    });
    expect(result.success).toBe(false);
  });

  it('rejects name longer than 100 characters', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'global',
      durationSeconds: 10,
      name: 'a'.repeat(101),
    });
    expect(result.success).toBe(false);
  });

  it('accepts duration at exactly 60s', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'global',
      durationSeconds: 60,
    });
    expect(result.success).toBe(true);
  });

  it('accepts duration at 0s', () => {
    const result = uploadUserVideoSchema.safeParse({
      scope: 'global',
      durationSeconds: 0,
    });
    expect(result.success).toBe(true);
  });
});
