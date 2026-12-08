/**
 * Referral System Types
 *
 * Types for the affiliate/referral partner system including
 * partners, commissions, and payouts.
 */

// =============================================================================
// Enums / Constants
// =============================================================================

export const PARTNER_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  SUSPENDED: 'suspended',
  TERMINATED: 'terminated',
} as const;

export const COMMISSION_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  PAID: 'paid',
} as const;

export const PAYOUT_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const;

export const PAYOUT_METHOD = {
  BANK_TRANSFER: 'bank_transfer',
  PAYPAL: 'paypal',
  STRIPE_CONNECT: 'stripe_connect',
  LEMON_SQUEEZY: 'lemon_squeezy', // LS handles payouts automatically
} as const;

export type PartnerStatus = (typeof PARTNER_STATUS)[keyof typeof PARTNER_STATUS];
export type CommissionStatus = (typeof COMMISSION_STATUS)[keyof typeof COMMISSION_STATUS];
export type PayoutStatus = (typeof PAYOUT_STATUS)[keyof typeof PAYOUT_STATUS];
export type PayoutMethod = (typeof PAYOUT_METHOD)[keyof typeof PAYOUT_METHOD];

// =============================================================================
// Database Row Types
// =============================================================================

export interface ReferralPartner {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  default_commission_percent: number;
  payout_method: PayoutMethod;
  payout_details: PayoutDetails;
  total_earned: number;
  total_paid: number;
  pending_balance: number;
  status: PartnerStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  approved_at: string | null;
  approved_by: string | null;
  // Lemon Squeezy Affiliate Integration
  ls_affiliate_id: string | null;
  ls_affiliate_token: string | null;
  ls_commission_percent: number | null;
  ls_synced_at: string | null;
}

export interface PayoutDetails {
  // Bank transfer
  bank_name?: string;
  account_holder?: string;
  iban?: string;
  bic?: string;
  // PayPal
  paypal_email?: string;
  // Stripe Connect
  stripe_connect_id?: string;
}

export interface Commission {
  id: string;
  partner_id: string;
  purchase_id: string;
  coupon_id: string | null;
  purchase_amount_cents: number;
  commission_percent: number;
  commission_amount_cents: number;
  status: CommissionStatus;
  payout_id: string | null;
  paid_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payout {
  id: string;
  partner_id: string;
  amount_cents: number;
  currency: string;
  payout_method: PayoutMethod;
  payout_reference: string | null;
  status: PayoutStatus;
  processed_by: string | null;
  notes: string | null;
  created_at: string;
  processed_at: string | null;
}

// =============================================================================
// Extended Coupon Type (with referral fields)
// =============================================================================

export interface ReferralCoupon {
  id: string;
  code: string;
  coupon_type: string;
  discount_percent: number | null;
  fixed_credits_amount: number | null;
  referrer_id: string | null;
  commission_percent: number | null;
  is_active: boolean;
  expires_at: string | null;
  max_uses: number | null;
  used_count: number;
  description: string | null;
  created_at: string;
}

// =============================================================================
// API Request/Response Types
// =============================================================================

export interface CreatePartnerRequest {
  name: string;
  email: string;
  default_commission_percent?: number;
  payout_method?: PayoutMethod;
  payout_details?: PayoutDetails;
  notes?: string;
}

export interface UpdatePartnerRequest {
  name?: string;
  email?: string;
  default_commission_percent?: number;
  payout_method?: PayoutMethod;
  payout_details?: PayoutDetails;
  status?: PartnerStatus;
  notes?: string;
}

export interface CreateReferralCouponRequest {
  partnerId: string;
  couponCode: string;
  discountPercent?: number;
  commissionPercent?: number;
  description?: string;
  maxUses?: number;
  expiresAt?: string;
}

export interface ProcessPayoutRequest {
  partnerId: string;
  payoutMethod: PayoutMethod;
  payoutReference: string;
  notes?: string;
}

// =============================================================================
// Statistics Types
// =============================================================================

export interface PartnerStatistics {
  total_referrals: number;
  total_earned: number;
  total_paid: number;
  pending_balance: number;
  pending_commissions: number;
  approved_commissions: number;
  active_coupons: number;
}

export interface PartnerDashboardData {
  partner: ReferralPartner;
  statistics: PartnerStatistics;
  recent_commissions: Commission[];
  active_coupons: ReferralCoupon[];
}

// =============================================================================
// Service Response Types
// =============================================================================

export interface RecordCommissionResult {
  success: boolean;
  commission_id: string | null;
  commission_amount_cents: number;
  message: string;
}

export interface ProcessPayoutResult {
  success: boolean;
  payout_id: string | null;
  amount_cents: number;
  commissions_paid: number;
  message: string;
}

export interface CreateCouponResult {
  success: boolean;
  coupon_id: string | null;
  message: string;
}

// =============================================================================
// Lemon Squeezy Affiliate Types
// =============================================================================

/**
 * Lemon Squeezy Affiliate data from webhook
 */
export interface LSAffiliateData {
  id: string;
  email: string;
  token: string; // The affiliate's referral code
  commission_percent: number;
  status: 'active' | 'pending' | 'rejected';
  created_at: string;
}

/**
 * Result of syncing partner with LS affiliate
 */
export interface SyncAffiliateResult {
  success: boolean;
  partner_id: string | null;
  ls_affiliate_id: string;
  message: string;
}

/**
 * Result of updating LS affiliate token
 */
export interface UpdateAffiliateTokenResult {
  success: boolean;
  new_token: string;
  message: string;
}
