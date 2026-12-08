/**
 * Admin API Zod Schemas
 *
 * Schemas for admin-only endpoints (coupons, books, users).
 *
 * @module lib/api/schemas/admin
 */

import { z } from 'zod';
import { uuidSchema, couponCodeSchema, optionalDescriptionSchema } from './common.schema';

// =============================================================================
// Admin Coupons Schema
// =============================================================================

/**
 * Coupon types enum
 */
export const couponTypeSchema = z.enum(['percent_discount', 'fixed_credits']);

// Note: couponCodeSchema is imported from common.schema.ts

/**
 * Valid package IDs for coupon restrictions
 */
export const packageIdSchema = z.enum(['starter', 'creator', 'pro']);

/**
 * Schema for POST /api/admin/coupons
 *
 * Creates a new coupon.
 */
export const adminCouponCreateSchema = z
  .object({
    /** Unique coupon code */
    code: couponCodeSchema,

    /** Type of coupon discount */
    coupon_type: couponTypeSchema.default('percent_discount'),

    /** Percentage discount (1-100) - required for percent_discount type */
    discount_percent: z.number().int().min(1).max(100).optional(),

    /** Fixed credit amount - required for fixed_credits type */
    fixed_credits_amount: z.number().int().min(1).optional(),

    /** Maximum total uses (null = unlimited) */
    max_uses: z.number().int().min(1).optional().nullable(),

    /** Maximum uses per user */
    max_uses_per_user: z.number().int().min(1).default(1),

    /** Only valid for first purchase */
    is_first_purchase_only: z.boolean().default(false),

    /** Commission percent for referrer (if applicable) */
    referrer_credit_percent: z.number().min(0).max(100).optional(),

    /** Restrict to specific user */
    restricted_to_user_id: uuidSchema.optional().nullable(),

    /** Restrict to specific credit packages (null/empty = all packages) */
    applicable_packages: z.array(packageIdSchema).optional().nullable(),

    /** Expiration date */
    expires_at: z.string().datetime().optional().nullable(),

    /** Internal description/notes */
    description: optionalDescriptionSchema,
  })
  .refine(
    (data) => {
      // Ensure discount_percent is provided for percent_discount type
      if (data.coupon_type === 'percent_discount') {
        return data.discount_percent !== undefined;
      }
      // Ensure fixed_credits_amount is provided for fixed_credits type
      if (data.coupon_type === 'fixed_credits') {
        return data.fixed_credits_amount !== undefined;
      }
      return true;
    },
    {
      message:
        'discount_percent is required for percent_discount type, fixed_credits_amount is required for fixed_credits type',
    }
  );

export type AdminCouponCreateInput = z.infer<typeof adminCouponCreateSchema>;

/**
 * Schema for PATCH /api/admin/coupons/[id]
 *
 * Updates an existing coupon. All fields are optional.
 */
export const adminCouponUpdateSchema = z.object({
  /** Percentage discount (1-100). Null for fixed_credits type. */
  discount_percent: z.number().int().min(1).max(100).optional().nullable(),

  /** Fixed credit amount. Null for percent_discount type. */
  fixed_credits_amount: z.number().int().min(1).optional().nullable(),

  /** Maximum total uses */
  max_uses: z.number().int().min(1).optional().nullable(),

  /** Maximum uses per user */
  max_uses_per_user: z.number().int().min(1).optional(),

  /** Whether coupon is active */
  is_active: z.boolean().optional(),

  /** Only valid for first purchase */
  is_first_purchase_only: z.boolean().optional(),

  /** Commission percent for referrer */
  referrer_credit_percent: z.number().min(0).max(100).optional().nullable(),

  /** Restrict to specific user */
  restricted_to_user_id: uuidSchema.optional().nullable(),

  /** Restrict to specific credit packages (null/empty = all packages) */
  applicable_packages: z.array(packageIdSchema).optional().nullable(),

  /** Expiration date */
  expires_at: z.string().datetime().optional().nullable(),

  /** Internal description/notes */
  description: optionalDescriptionSchema,
});

export type AdminCouponUpdateInput = z.infer<typeof adminCouponUpdateSchema>;
