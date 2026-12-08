/**
 * Referral API Zod Schemas
 *
 * Schemas for referral/affiliate partner system endpoints.
 *
 * @module lib/api/schemas/referrals
 */

import { z } from 'zod';
import { uuidSchema, couponCodeSchema, optionalDescriptionSchema } from './common.schema';

// =============================================================================
// Enums (matching referral.types.ts)
// =============================================================================

export const partnerStatusSchema = z.enum([
  'pending',
  'approved',
  'suspended',
  'terminated',
]);

export const commissionStatusSchema = z.enum([
  'pending',
  'approved',
  'rejected',
  'paid',
]);

export const payoutMethodSchema = z.enum([
  'bank_transfer',
  'paypal',
  'stripe_connect',
  'lemon_squeezy',
]);

// =============================================================================
// Payout Details Schema
// =============================================================================

export const payoutDetailsSchema = z.object({
  // Bank transfer details (with sensible max lengths)
  bank_name: z.string().max(100).optional(),
  account_holder: z.string().max(200).optional(),
  iban: z.string().max(34).optional(), // IBAN max length is 34
  bic: z.string().max(11).optional(), // BIC/SWIFT max length is 11
  // PayPal details
  paypal_email: z.string().email().max(254).optional(), // RFC 5321 max email length
  // Stripe Connect details
  stripe_connect_id: z.string().max(100).optional(),
});

// =============================================================================
// Partner Schemas
// =============================================================================

/**
 * Schema for POST /api/referrals/partners
 *
 * Creates a new referral partner.
 */
export const partnerCreateSchema = z.object({
  /** Partner name */
  name: z.string().min(1, 'Name is required').max(100),

  /** Partner email (max 254 per RFC 5321) */
  email: z.string().email('Invalid email format').max(254),

  /** Default commission percentage (0-100) */
  default_commission_percent: z.number().min(0).max(100).default(10),

  /** Preferred payout method */
  payout_method: payoutMethodSchema.default('bank_transfer'),

  /** Payout details (bank, PayPal, etc.) */
  payout_details: payoutDetailsSchema.optional(),

  /** Internal notes */
  notes: optionalDescriptionSchema,
});

export type PartnerCreateInput = z.infer<typeof partnerCreateSchema>;

/**
 * Schema for PUT /api/referrals/partners/[id]
 *
 * Updates an existing partner. All fields are optional.
 */
export const partnerUpdateSchema = z.object({
  /** Partner name */
  name: z.string().min(1).max(100).optional(),

  /** Partner email (max 254 per RFC 5321) */
  email: z.string().email('Invalid email format').max(254).optional(),

  /** Default commission percentage (0-100) */
  default_commission_percent: z.number().min(0).max(100).optional(),

  /** Preferred payout method */
  payout_method: payoutMethodSchema.optional(),

  /** Payout details */
  payout_details: payoutDetailsSchema.optional(),

  /** Partner status */
  status: partnerStatusSchema.optional(),

  /** Internal notes */
  notes: optionalDescriptionSchema,
});

export type PartnerUpdateInput = z.infer<typeof partnerUpdateSchema>;

// =============================================================================
// Commission Schemas
// =============================================================================

/**
 * Commission action for approval/rejection
 */
export const commissionActionSchema = z.enum(['approve', 'reject']);

/**
 * Schema for PUT /api/referrals/commissions/[id]
 *
 * Updates commission status.
 */
export const commissionUpdateSchema = z.object({
  /** Action to perform */
  action: commissionActionSchema,

  /** Optional notes about the decision */
  notes: optionalDescriptionSchema,
});

export type CommissionUpdateInput = z.infer<typeof commissionUpdateSchema>;

// =============================================================================
// Partner Coupon Schemas
// =============================================================================

// Note: couponCodeSchema is imported from common.schema.ts
// Kept as alias for backwards compatibility
export const partnerCouponCodeSchema = couponCodeSchema;

/**
 * Schema for POST /api/referrals/partners/[id]/coupons
 *
 * Creates a coupon for a specific partner.
 */
export const partnerCouponCreateSchema = z.object({
  /** Unique coupon code */
  couponCode: partnerCouponCodeSchema,

  /** Discount percentage (1-100) */
  discountPercent: z.number().int().min(1).max(100).optional(),

  /** Commission percentage for the partner (0-100) */
  commissionPercent: z.number().min(0).max(100).optional(),

  /** Description of the coupon */
  description: optionalDescriptionSchema,

  /** Maximum uses (null = unlimited) */
  maxUses: z.number().int().min(1).optional().nullable(),

  /** Expiration date */
  expiresAt: z.string().datetime().optional().nullable(),
});

export type PartnerCouponCreateInput = z.infer<typeof partnerCouponCreateSchema>;

// =============================================================================
// Payout Schemas
// =============================================================================

/**
 * Schema for POST /api/referrals/payouts
 *
 * Processes a payout for a partner.
 */
export const payoutProcessSchema = z.object({
  /** Partner ID to process payout for */
  partnerId: uuidSchema,

  /** Payout method to use */
  payoutMethod: payoutMethodSchema,

  /** Reference from payment processor (max 500 chars) */
  payoutReference: z.string().min(1, 'Payout reference is required').max(500),

  /** Optional notes */
  notes: optionalDescriptionSchema,
});

export type PayoutProcessInput = z.infer<typeof payoutProcessSchema>;

// =============================================================================
// Referral Code Schemas
// =============================================================================

/**
 * Schema for POST /api/referrals/code
 *
 * Creates or claims a referral code for the current user.
 */
export const referralCodeCreateSchema = z.object({
  /** Optional custom code (if not provided, auto-generated) */
  customCode: z
    .string()
    .min(4, 'Custom code must be at least 4 characters')
    .max(20, 'Custom code must be at most 20 characters')
    .regex(/^[A-Za-z0-9]+$/, 'Custom code must be alphanumeric')
    .optional(),
});

export type ReferralCodeCreateInput = z.infer<typeof referralCodeCreateSchema>;
