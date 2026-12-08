import { describe, test, expect } from 'vitest';
import { shouldSkipImageOptimization } from '@/lib/cms/image-optimizer';

describe('shouldSkipImageOptimization', () => {
  test('returns false for null/undefined', () => {
    expect(shouldSkipImageOptimization(null)).toBe(false);
    expect(shouldSkipImageOptimization(undefined)).toBe(false);
    expect(shouldSkipImageOptimization('')).toBe(false);
  });

  test('returns true for 127.0.0.1 URLs (local Supabase)', () => {
    expect(shouldSkipImageOptimization('http://127.0.0.1:54321/storage/v1/object/public/x.jpg')).toBe(true);
  });

  test('returns true for localhost URLs', () => {
    expect(shouldSkipImageOptimization('http://localhost:3000/foo.png')).toBe(true);
  });

  test('returns false for production Supabase URLs', () => {
    expect(shouldSkipImageOptimization('https://abc.supabase.co/storage/v1/object/public/x.jpg')).toBe(false);
  });

  test('returns false for arbitrary HTTPS URLs', () => {
    expect(shouldSkipImageOptimization('https://example.com/image.png')).toBe(false);
  });
});
