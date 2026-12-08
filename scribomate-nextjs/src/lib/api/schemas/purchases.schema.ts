/**
 * Purchase-related Zod Schemas
 *
 * Schemas for payment/checkout validation.
 *
 * @module lib/api/schemas/purchases
 */

import { z } from 'zod';
import { optionalNonEmptyString, couponCodeSchema } from './common.schema';

// =============================================================================
// Package ID Schema
// =============================================================================

/**
 * Package ID validation
 * Credit packages use simple string IDs: 'starter', 'creator', 'pro'
 * Not UUIDs - these are config-defined identifiers
 */
const packageIdSchema = z
  .string()
  .min(1, 'Package ID is required')
  .max(50, 'Package ID too long')
  .regex(/^[a-z0-9_-]+$/, 'Invalid package ID format');

// =============================================================================
// Checkout Schema
// =============================================================================

/**
 * Schema for POST /api/purchases/checkout
 *
 * Payment-critical endpoint - strict validation required.
 * withdrawalConsent is required per German law (§ 356 Abs. 5 BGB).
 */
export const checkoutSchema = z.object({
  /** Credit package ID (e.g., 'starter', 'creator', 'pro') */
  packageId: packageIdSchema,

  /** Optional coupon code */
  couponCode: optionalNonEmptyString,

  /**
   * Withdrawal consent flag
   * Required per § 356 Abs. 5 BGB for digital content purchases.
   * User must acknowledge they waive their right of withdrawal.
   */
  withdrawalConsent: z.boolean().refine((val) => val === true, {
    message:
      'Withdrawal consent is required for digital content purchases (§ 356 Abs. 5 BGB)',
  }),

  /** Timestamp when consent was given (auto-generated if not provided) */
  withdrawalConsentTimestamp: z
    .string()
    .datetime()
    .optional()
    .default(() => new Date().toISOString()),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

// =============================================================================
// Coupon Validation Schema
// =============================================================================

/**
 * Schema for POST /api/purchases/coupon/validate
 */
export const couponValidateSchema = z.object({
  /** Coupon code to validate (4-20 alphanumeric chars) */
  couponCode: couponCodeSchema,

  /** Optional package ID to validate coupon against specific package */
  packageId: packageIdSchema.optional(),
});

export type CouponValidateInput = z.infer<typeof couponValidateSchema>;

// =============================================================================
// Purchase Initiate Schema
// =============================================================================

/**
 * Schema for POST /api/purchases/initiate
 *
 * Initiates a new purchase session.
 */
export const purchaseInitiateSchema = z.object({
  /** Credit package ID (e.g., 'starter', 'creator', 'pro') */
  package_id: packageIdSchema,

  /** Optional coupon code */
  coupon_code: optionalNonEmptyString,
});

export type PurchaseInitiateInput = z.infer<typeof purchaseInitiateSchema>;

// =============================================================================
// Checkout LS Schema (snake_case variant for Lemon Squeezy)
// =============================================================================

/**
 * Schema for POST /api/purchases/checkout-ls
 *
 * Lemon Squeezy checkout with snake_case fields.
 */
export const checkoutLsSchema = z.object({
  /** Credit package ID (e.g., 'starter', 'creator', 'pro') */
  package_id: packageIdSchema,

  /** Optional coupon code */
  coupon_code: optionalNonEmptyString,

  /**
   * Withdrawal consent flag
   * Required per § 356 Abs. 5 BGB for digital content purchases.
   */
  withdrawal_consent: z.boolean().refine((val) => val === true, {
    message:
      'Withdrawal consent is required for digital content purchases (§ 356 Abs. 5 BGB)',
  }),

  /** Timestamp when consent was given */
  withdrawal_consent_timestamp: z
    .string()
    .datetime()
    .optional()
    .default(() => new Date().toISOString()),
});

export type CheckoutLsInput = z.infer<typeof checkoutLsSchema>;

// =============================================================================
// Purchase Confirm Schema
// =============================================================================

/**
 * Schema for POST /api/purchases/[id]/confirm
 *
 * Confirms a pending purchase.
 */
export const purchaseConfirmSchema = z.object({
  /** Payment reference from payment provider (max 500 chars) */
  payment_reference: z.string().min(1, 'Payment reference is required').max(500),
});

export type PurchaseConfirmInput = z.infer<typeof purchaseConfirmSchema>;
