/**
 * Unit tests for API Validation Schemas
 *
 * Tests the Zod schemas in src/lib/api/schemas/
 */

import { describe, it, expect } from 'vitest';
import { uuidSchema, nonEmptyString, localeSchema, paginationSchema } from '@/lib/api/schemas/common.schema';
import { checkoutSchema, couponValidateSchema } from '@/lib/api/schemas/purchases.schema';
import { createBookSchema, updateBookSchema } from '@/lib/api/schemas/books.schema';
import { tosAcceptSchema } from '@/lib/api/schemas/compliance.schema';

describe('Common Schemas', () => {
  describe('uuidSchema', () => {
    it('accepts valid UUID', () => {
      const result = uuidSchema.safeParse('123e4567-e89b-12d3-a456-426614174000');
      expect(result.success).toBe(true);
    });

    it('rejects invalid UUID', () => {
      const result = uuidSchema.safeParse('not-a-uuid');
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('UUID');
      }
    });

    it('rejects empty string', () => {
      const result = uuidSchema.safeParse('');
      expect(result.success).toBe(false);
    });
  });

  describe('nonEmptyString', () => {
    it('accepts non-empty string', () => {
      const result = nonEmptyString.safeParse('hello');
      expect(result.success).toBe(true);
    });

    it('rejects empty string', () => {
      const result = nonEmptyString.safeParse('');
      expect(result.success).toBe(false);
    });
  });

  describe('localeSchema', () => {
    it('accepts "de"', () => {
      const result = localeSchema.safeParse('de');
      expect(result.success).toBe(true);
    });

    it('accepts "en"', () => {
      const result = localeSchema.safeParse('en');
      expect(result.success).toBe(true);
    });

    it('rejects invalid locale', () => {
      const result = localeSchema.safeParse('fr');
      expect(result.success).toBe(false);
    });
  });

  describe('paginationSchema', () => {
    it('accepts valid pagination', () => {
      const result = paginationSchema.safeParse({ page: 2, limit: 50 });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.page).toBe(2);
        expect(result.data.limit).toBe(50);
      }
    });

    it('uses defaults when not provided', () => {
      const result = paginationSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.page).toBe(1);
        expect(result.data.limit).toBe(20);
      }
    });

    it('coerces string values to numbers', () => {
      const result = paginationSchema.safeParse({ page: '3', limit: '25' });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.page).toBe(3);
        expect(result.data.limit).toBe(25);
      }
    });

    it('rejects negative page', () => {
      const result = paginationSchema.safeParse({ page: -1 });
      expect(result.success).toBe(false);
    });

    it('rejects limit over 100', () => {
      const result = paginationSchema.safeParse({ limit: 101 });
      expect(result.success).toBe(false);
    });
  });
});

describe('Purchase Schemas', () => {
  describe('checkoutSchema', () => {
    const validData = {
      packageId: 'starter',
      withdrawalConsent: true,
    };

    it('accepts valid checkout data', () => {
      const result = checkoutSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('accepts checkout with coupon code', () => {
      const result = checkoutSchema.safeParse({
        ...validData,
        couponCode: 'DISCOUNT20',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.couponCode).toBe('DISCOUNT20');
      }
    });

    it('rejects invalid packageId format', () => {
      const result = checkoutSchema.safeParse({
        ...validData,
        packageId: 'INVALID ID!',
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain('packageId');
      }
    });

    it('rejects missing packageId', () => {
      const result = checkoutSchema.safeParse({
        withdrawalConsent: true,
      });
      expect(result.success).toBe(false);
    });

    it('rejects withdrawalConsent: false (§ 356 Abs. 5 BGB)', () => {
      const result = checkoutSchema.safeParse({
        ...validData,
        withdrawalConsent: false,
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('§ 356');
      }
    });

    it('rejects missing withdrawalConsent', () => {
      const result = checkoutSchema.safeParse({
        packageId: '123e4567-e89b-12d3-a456-426614174000',
      });
      expect(result.success).toBe(false);
    });

    it('provides default withdrawalConsentTimestamp', () => {
      const result = checkoutSchema.safeParse(validData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.withdrawalConsentTimestamp).toBeDefined();
        // Should be a valid ISO date string
        expect(() => new Date(result.data.withdrawalConsentTimestamp)).not.toThrow();
      }
    });

    it('transforms empty couponCode to undefined', () => {
      const result = checkoutSchema.safeParse({
        ...validData,
        couponCode: '',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.couponCode).toBeUndefined();
      }
    });
  });

  describe('couponValidateSchema', () => {
    it('accepts valid coupon code', () => {
      const result = couponValidateSchema.safeParse({ couponCode: 'SAVE10' });
      expect(result.success).toBe(true);
    });

    it('rejects empty coupon code', () => {
      const result = couponValidateSchema.safeParse({ couponCode: '' });
      expect(result.success).toBe(false);
    });

    it('rejects missing coupon code', () => {
      const result = couponValidateSchema.safeParse({});
      expect(result.success).toBe(false);
    });
  });
});

describe('Book Schemas', () => {
  describe('createBookSchema', () => {
    it('accepts valid book with title only', () => {
      const result = createBookSchema.safeParse({ title: 'My Book' });
      expect(result.success).toBe(true);
    });

    it('accepts book with all fields', () => {
      const result = createBookSchema.safeParse({
        title: 'My Book',
        bookData: { genre: 'fantasy' },
        uiState: { currentStep: 1 },
        worldId: '123e4567-e89b-12d3-a456-426614174000',
      });
      expect(result.success).toBe(true);
    });

    it('rejects empty title', () => {
      const result = createBookSchema.safeParse({ title: '' });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('required');
      }
    });

    it('rejects title over 200 characters', () => {
      const result = createBookSchema.safeParse({ title: 'a'.repeat(201) });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('200');
      }
    });

    it('rejects missing title', () => {
      const result = createBookSchema.safeParse({});
      expect(result.success).toBe(false);
    });

    it('rejects invalid worldId (not UUID)', () => {
      const result = createBookSchema.safeParse({
        title: 'My Book',
        worldId: 'not-a-uuid',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('updateBookSchema', () => {
    it('accepts title update only', () => {
      const result = updateBookSchema.safeParse({ title: 'Updated Title' });
      expect(result.success).toBe(true);
    });

    it('accepts bookData update only', () => {
      const result = updateBookSchema.safeParse({ bookData: { updated: true } });
      expect(result.success).toBe(true);
    });

    it('accepts uiState update only', () => {
      const result = updateBookSchema.safeParse({ uiState: { step: 2 } });
      expect(result.success).toBe(true);
    });

    it('accepts multiple fields', () => {
      const result = updateBookSchema.safeParse({
        title: 'New Title',
        bookData: { foo: 'bar' },
      });
      expect(result.success).toBe(true);
    });

    it('rejects empty object', () => {
      const result = updateBookSchema.safeParse({});
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('At least one field');
      }
    });

    it('rejects empty title', () => {
      const result = updateBookSchema.safeParse({ title: '' });
      expect(result.success).toBe(false);
    });
  });
});

// Story Spark Schema tests were removed during the Story Spark Reimagined
// refactor. The new SparkSeed schema (src/lib/api/schemas/storySpark.schemas.ts)
// will have its own test file once it ships in Plan 1 step 6.

describe('Compliance Schema', () => {
  describe('tosAcceptSchema', () => {
    it('accepts empty object', () => {
      const result = tosAcceptSchema.safeParse({});
      expect(result.success).toBe(true);
    });

    it('accepts undefined (optional body)', () => {
      const result = tosAcceptSchema.safeParse(undefined);
      expect(result.success).toBe(true);
    });

    it('accepts valid version', () => {
      const result = tosAcceptSchema.safeParse({ version: '2025-12-10' });
      expect(result.success).toBe(true);
    });

    it('accepts valid acceptanceMethod', () => {
      const result = tosAcceptSchema.safeParse({ acceptanceMethod: 'click' });
      expect(result.success).toBe(true);
    });

    it('rejects invalid acceptanceMethod', () => {
      const result = tosAcceptSchema.safeParse({ acceptanceMethod: 'invalid' });
      expect(result.success).toBe(false);
    });

    it('rejects empty version string', () => {
      const result = tosAcceptSchema.safeParse({ version: '' });
      expect(result.success).toBe(false);
    });
  });
});
