/**
 * Billing Services - Barrel Export
 *
 * Consolidated billing-related services:
 * - PurchaseService: Credit purchases, checkout sessions, coupons
 * - ReferralService: Partner management, commissions, payouts
 * - TierService: Tier configurations, upgrade paths
 */

// Purchase Service
export {
  PurchaseService,
  type WithdrawalConsentData,
  type CheckoutSessionResult,
  type CouponValidationResult,
} from './purchase.service';

// Referral Service
export { ReferralService } from './referral.service';

// Tier Service
export { TierService, tierService } from './tier.service';
