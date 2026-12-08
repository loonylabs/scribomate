/**
 * Common Zod Schemas
 *
 * Reusable base schemas for API validation.
 * Import these in domain-specific schema files.
 *
 * @module lib/api/schemas/common
 */

import { z } from 'zod';

// =============================================================================
// Primitive Schemas
// =============================================================================

/**
 * UUID validation schema
 * Used for all ID fields (bookId, userId, worldId, etc.)
 */
export const uuidSchema = z.string().uuid('Invalid UUID format');

/**
 * Non-empty string schema
 * Used for required string fields
 */
export const nonEmptyString = z.string().min(1, 'This field is required');

/**
 * Optional non-empty string schema
 * Empty strings are transformed to undefined
 */
export const optionalNonEmptyString = z
  .string()
  .optional()
  .transform((val) => (val === '' ? undefined : val));

/**
 * Locale schema
 * Supports 'de' and 'en'
 */
export const localeSchema = z.enum(['de', 'en']);

// =============================================================================
// Pagination Schema
// =============================================================================

/**
 * Pagination query parameters schema
 * Coerces strings to numbers (from query params)
 */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationParams = z.infer<typeof paginationSchema>;

// =============================================================================
// Date Schemas
// =============================================================================

/**
 * ISO datetime string schema
 */
export const datetimeSchema = z.string().datetime('Invalid datetime format');

/**
 * Optional datetime with default to now
 */
export const optionalDatetimeWithDefault = z
  .string()
  .datetime()
  .optional()
  .default(() => new Date().toISOString());

// =============================================================================
// Bounded String Schemas
// =============================================================================

/**
 * Coupon code format: 4-20 alphanumeric characters
 * Used by admin and referral coupon endpoints
 */
export const couponCodeSchema = z
  .string()
  .min(4, 'Coupon code must be at least 4 characters')
  .max(20, 'Coupon code must be at most 20 characters')
  .regex(/^[A-Za-z0-9]+$/, 'Coupon code must be alphanumeric');

/**
 * Description field with max length (2000 chars)
 * Used for notes, descriptions, and other text fields
 */
export const descriptionSchema = z.string().max(2000, 'Description cannot exceed 2000 characters');

/**
 * Optional description field
 * Empty strings and null are transformed to undefined
 */
export const optionalDescriptionSchema = z
  .string()
  .max(2000, 'Description cannot exceed 2000 characters')
  .optional()
  .nullable()
  .transform((val) => (val === '' || val === null ? undefined : val));
