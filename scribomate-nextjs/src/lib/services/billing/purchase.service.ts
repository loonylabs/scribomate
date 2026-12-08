/**
 * Purchase Service
 *
 * Handles credit package purchases, Lemon Squeezy checkout sessions,
 * and coupon validation.
 */

import { logger } from '@/lib/logging';
import { getCreditPackageById } from '@/shared/config/credit-packages.config';
import {
  createMinimalMetadata,
  createLemonSqueezyMetadata,
  LemonSqueezyPaymentData,
  CustomerInfo,
} from '@/shared/types/ledger-metadata.types';
import { getAdminClient } from '@/lib/supabase/admin';
import { getUserRole } from '@/lib/auth/requireAdmin';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/supabase/database.types';
import { initLemonSqueezy, createCheckout, getStoreId } from '@/lib/lemon-squeezy';
import { getVariantId, getCheckoutUrls, LS_CHECKOUT_CONFIG } from '@/lib/lemon-squeezy/config';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import {
  CURRENT_WITHDRAWAL_CONSENT_VERSION,
  WITHDRAWAL_CONSENT_TEXT,
} from '@/shared/config/withdrawal-consent';

// =============================================================================
// Types
// =============================================================================

export interface WithdrawalConsentData {
  withdrawalConsent: boolean;
  withdrawalConsentTimestamp: string;
}

export interface CheckoutSessionResult {
  checkoutUrl?: string;
  credits_allocated?: boolean;
  newBalance?: number;
}

export interface CouponValidationResult {
  valid: boolean;
  message?: string;
  coupon_id?: string;
  coupon_type?: string;
  credits_amount?: number;
  discount_percent?: number;
  owner_user_id?: string;
  referrer_credit_percent?: number;
  applicable_packages?: string[] | null;
}

// The consent wording lives in `src/shared/config/withdrawal-consent.ts`, so
// tests can assert against the exact text instead of retyping it. Rule: never
// edit a shipped version, add a new one.

// =============================================================================
// Service Class
// =============================================================================

export class PurchaseService {
  private supabase: SupabaseClient<Database>;

  constructor() {
    // Use admin client to bypass RLS - purchases require elevated permissions
    this.supabase = getAdminClient();
  }

  /**
   * Initiate a purchase (create pending record in DB)
   */
  async initiatePurchase(
    userId: string,
    userEmail: string,
    packageId: string,
    couponCode?: string,
    withdrawalConsent?: WithdrawalConsentData
  ): Promise<Record<string, unknown>> {
    const pkg = getCreditPackageById(packageId);
    if (!pkg) throw new Error(`Package "${packageId}" not found`);

    let coupon_id: string | null = null;
    let discount_percent = 0;
    // Expected amount, VAT included — same figure the pricing page showed.
    // What the customer actually paid arrives later in the order webhook and
    // may differ (e.g. Lemon Squeezy-side discounts); treat this as intent.
    let final_price_cents = pkg.price_cents;

    if (couponCode) {
      const validation = await this.validateCoupon(couponCode, userId, packageId);
      if (!validation.valid) throw new Error(validation.message);

      coupon_id = validation.coupon_id || null;
      if (validation.coupon_type === 'percent_discount' && validation.discount_percent) {
        discount_percent = Number(validation.discount_percent);
        final_price_cents = Math.round(pkg.price_cents * (1 - discount_percent / 100));
      }
    }

    // Build insert data with withdrawal consent (§ 356 Abs. 5 BGB)
    const insertData = {
      user_id: userId,
      email_at_purchase: userEmail,
      package_id: packageId,
      credits_purchased: pkg.credit_amount,
      price_cents: final_price_cents,
      discount_percent,
      display_savings_percent: pkg.display_savings_percent,
      coupon_id,
      coupon_code: couponCode?.toUpperCase(),
      payment_status: 'pending',
      // Withdrawal consent (§ 356 Abs. 5 BGB)
      ...(withdrawalConsent?.withdrawalConsent && {
        withdrawal_consent_given: true,
        withdrawal_consent_timestamp: withdrawalConsent.withdrawalConsentTimestamp,
        withdrawal_consent_text: WITHDRAWAL_CONSENT_TEXT,
      }),
    };

    const { data, error } = await this.supabase
      .from('bill_credit_purchases')
      .insert(insertData)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  /**
   * Confirm a purchase (mark as completed, add credits)
   */
  // EGRESS OPTIMIZATION: Define explicit columns for purchase queries
  /**
   * Columns read for a single purchase.
   *
   * Kept explicit for egress, but note what that costs: a column missing here
   * does not fail, it silently reads as undefined. Without
   * `withdrawal_consent_text` here, the order confirmation carries an empty
   * "Ihre Zustimmung beim Kauf" ("your consent at purchase") section while the
   * wording sits in the database untouched. Guarded by
   * tests/unit/services/purchase-columns.test.ts.
   */
  private static readonly PURCHASE_COLUMNS = `
    id, user_id, package_id, credits_purchased, price_cents,
    discount_percent, coupon_id, coupon_code, payment_status,
    payment_reference, ledger_id, created_at, updated_at,
    paid_total_cents, refunded_total_cents, withdrawal_consent_text
  `;

  /**
   * Confirm a purchase (mark as completed, add credits)
   * Used for 100% coupon redemptions that bypass payment provider
   */
  async confirmPurchase(
    userId: string,
    purchaseId: string,
    paymentReference: string
  ): Promise<{ success: boolean; newBalance: number }> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data: purchase, error: fetchError } = await this.supabase
      .from('bill_credit_purchases')
      .select(PurchaseService.PURCHASE_COLUMNS)
      .eq('id', purchaseId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !purchase) throw new Error('Purchase not found');

    // Mark as completed
    await this.supabase
      .from('bill_credit_purchases')
      .update({
        payment_status: 'completed',
        payment_reference: paymentReference,
        updated_at: new Date().toISOString(),
      })
      .eq('id', purchaseId);

    // Build minimal metadata (no payment provider data for free coupons)
    const metadata = createMinimalMetadata(purchaseId, purchase.package_id);

    // Add credits via RPC
    const { data, error: rpcError } = await this.supabase.rpc('add_credits_to_user', {
      p_user_id: userId,
      p_credits_amount: purchase.credits_purchased,
      p_ledger_type: 'purchase',
      p_coupon_id: purchase.coupon_id ?? undefined,
      p_metadata: metadata as unknown as Json,
    });

    if (rpcError) throw rpcError;
    const result = Array.isArray(data) ? data[0] : data;

    // Update credit_purchases with ledger_id
    if (result?.ledger_id) {
      await this.supabase.from('bill_credit_purchases')
        .update({ ledger_id: result.ledger_id })
        .eq('id', purchaseId);
    }

    return {
      success: result?.success,
      newBalance: result?.new_balance,
    };
  }

  /**
   * Validate a coupon code
   * @param couponCode The coupon code to validate
   * @param userId The user ID to validate against
   * @param packageId Optional package ID to validate coupon restrictions
   */
  async validateCoupon(couponCode: string, userId: string, packageId?: string): Promise<CouponValidationResult> {
    // Note: validate_coupon SQL function returns more fields than the generated DB types declare.
    // Using type assertion to access the full result shape from the actual SQL function.
    const { data, error } = await this.supabase.rpc('validate_coupon', {
      p_coupon_code: couponCode,
      p_user_id: userId,
    }) as unknown as { data: Record<string, unknown>[] | Record<string, unknown> | null; error: { message: string } | null };

    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;

    return {
      valid: result?.valid as boolean,
      message: result?.message as string | undefined,
      coupon_id: result?.coupon_id as string | undefined,
      coupon_type: result?.coupon_type as string | undefined,
      credits_amount: result?.credits_amount as number | undefined,
      discount_percent: result?.discount_percent as number | undefined,
      owner_user_id: result?.owner_user_id as string | undefined,
      referrer_credit_percent: result?.referrer_credit_percent as number | undefined,
      applicable_packages: result?.applicable_packages as string[] | null | undefined,
    };
  }

  /**
   * Process user referral reward after successful purchase
   * Gives credits to the referrer based on referrer_credit_percent
   */
  async processUserReferralReward(
    purchaseId: string,
    couponId: string
  ): Promise<{ success: boolean; creditsRewarded?: number; referrerUserId?: string }> {
    try {
      const { data, error } = await this.supabase.rpc('process_user_referral_reward', {
        p_purchase_id: purchaseId,
        p_coupon_id: couponId,
      });

      if (error) {
        logger.error('Failed to process referral reward', {
          context: 'PurchaseService.processUserReferralReward',
          error: error.message,
          metadata: { purchaseId, couponId },
        });
        return { success: false };
      }

      const result = Array.isArray(data) ? data[0] : data;

      if (result?.success) {
        logger.info('Referral reward processed', {
          context: 'PurchaseService.processUserReferralReward',
          metadata: {
            purchaseId,
            couponId,
            creditsRewarded: result.credits_rewarded,
            referrerUserId: result.referrer_user_id,
          },
        });
      }

      return {
        success: result?.success || false,
        creditsRewarded: result?.credits_rewarded,
        referrerUserId: result?.referrer_user_id,
      };
    } catch (err) {
      logger.error('Exception processing referral reward', {
        context: 'PurchaseService.processUserReferralReward',
        error: err instanceof Error ? err.message : 'Unknown error',
        metadata: { purchaseId, couponId },
      });
      return { success: false };
    }
  }

  /**
   * Get a purchase by ID (for webhook idempotency check)
   */
  async getPurchaseById(purchaseId: string): Promise<Record<string, unknown> | null> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_credit_purchases')
      .select(PurchaseService.PURCHASE_COLUMNS)
      .eq('id', purchaseId)
      .single();

    if (error) {
      logger.error('Failed to fetch purchase', {
        context: 'PurchaseService',
        error: error.message,
        metadata: { purchaseId },
      });
      return null;
    }

    return data;
  }

  /**
   * Get user's current credit balance
   */
  async getUserBalance(userId: string): Promise<number> {
    const { data, error } = await this.supabase.rpc('get_current_quota', {
      p_user_id: userId,
    });

    if (error) {
      logger.error('Failed to get user balance', {
        context: 'PurchaseService',
        error: error.message,
        metadata: { userId },
      });
      return 0;
    }

    const result = Array.isArray(data) ? data[0] : data;
    return result?.credits_remaining || 0;
  }

  // =============================================================================
  // Lemon Squeezy Methods
  // =============================================================================

  /**
   * Confirm a purchase from Lemon Squeezy webhook
   * Similar to confirmPurchase but with Lemon Squeezy data structure
   */
  async confirmPurchaseFromLemonSqueezy(
    userId: string,
    purchaseId: string,
    lsData: LemonSqueezyPaymentData,
    customerInfo?: CustomerInfo
  ): Promise<{ success: boolean; newBalance: number }> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data: purchase, error: fetchError } = await this.supabase
      .from('bill_credit_purchases')
      .select(PurchaseService.PURCHASE_COLUMNS)
      .eq('id', purchaseId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !purchase) throw new Error('Purchase not found');

    // Mark as completed and record what was actually charged. `price_cents`
    // stays as the amount we expected at checkout; these columns hold what
    // Lemon Squeezy reports, which is authoritative for receipts and refunds.
    await this.supabase
      .from('bill_credit_purchases')
      .update({
        payment_status: 'completed',
        payment_reference: lsData.order_id,
        paid_total_cents: lsData.total,
        paid_tax_cents: lsData.tax,
        paid_currency: lsData.currency,
        // Absent rather than 0 when Lemon Squeezy applied no tax — a stored 0
        // would claim "0% verified" where we simply were not told.
        paid_tax_rate: lsData.tax_rate ? Number(lsData.tax_rate) : null,
        paid_tax_inclusive: lsData.tax_inclusive ?? null,
        ls_order_number: lsData.order_number ?? null,
        is_test_mode: lsData.test_mode ?? false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', purchaseId);

    // Build structured metadata for Lemon Squeezy
    const metadata = createLemonSqueezyMetadata(
      purchaseId,
      purchase.package_id,
      lsData,
      customerInfo
    );

    // Add credits via RPC
    const { data, error: rpcError } = await this.supabase.rpc('add_credits_to_user', {
      p_user_id: userId,
      p_credits_amount: purchase.credits_purchased,
      p_ledger_type: 'purchase',
      p_coupon_id: purchase.coupon_id ?? undefined,
      p_metadata: metadata as unknown as Json,
    });

    if (rpcError) throw rpcError;
    const result = Array.isArray(data) ? data[0] : data;

    // Update credit_purchases with ledger_id
    if (result?.ledger_id) {
      await this.supabase.from('bill_credit_purchases')
        .update({ ledger_id: result.ledger_id })
        .eq('id', purchaseId);
    }

    return {
      success: result?.success,
      newBalance: result?.new_balance,
    };
  }

  /**
   * Refund a purchase from Lemon Squeezy webhook
   */
  async refundPurchaseFromLemonSqueezy(
    userId: string,
    purchaseId: string,
    lsData: LemonSqueezyPaymentData,
    customerInfo?: CustomerInfo
  ): Promise<{ success: boolean; newBalance: number }> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data: purchase, error: fetchError } = await this.supabase
      .from('bill_credit_purchases')
      .select(PurchaseService.PURCHASE_COLUMNS)
      .eq('id', purchaseId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !purchase) throw new Error('Purchase not found');

    if (purchase.payment_status === 'refunded') {
      logger.info('Purchase already refunded', {
        context: 'PurchaseService.refundPurchaseFromLemonSqueezy',
        metadata: { purchaseId },
      });
      return { success: true, newBalance: await this.getUserBalance(userId) };
    }

    // Build structured metadata for Lemon Squeezy
    const metadata = createLemonSqueezyMetadata(
      purchaseId,
      purchase.package_id,
      lsData,
      customerInfo
    );

    // Reverse only what this event actually added.
    //
    // `refunded_amount` is CUMULATIVE (verified against the Lemon Squeezy test
    // store, 2026-08-01): two partial refunds of €4.00 and €2.00 on a €9.99
    // order report 400 and then 600, never 200. Deducting straight from that
    // figure reverses 60% of the package on the second event although 40% was
    // already gone — 100% off for a 60% refund. The customer loses credits they
    // paid for.
    //
    // Subtracting what we have already settled fixes that and makes redelivery
    // harmless in the same stroke: an identical event yields a delta of zero.
    //
    // Reference for the proportion is what the customer was charged; the event
    // total is the fallback for orders predating paid_total_cents. An absent
    // refunded_amount means the whole order — the behaviour before this field
    // was read, and the safe reading of an event that omits it.
    const chargedCents = purchase.paid_total_cents ?? lsData.total;
    const alreadyRefundedCents = purchase.refunded_total_cents ?? 0;
    const reportedCents = lsData.refunded_amount;

    let creditsToDeduct: number;
    let refundedTotalCents: number;

    if (typeof reportedCents === 'number' && chargedCents > 0) {
      const newlyRefunded = reportedCents - alreadyRefundedCents;

      if (newlyRefunded <= 0) {
        logger.info('Refund webhook adds nothing beyond what was settled', {
          context: 'PurchaseService.refundPurchaseFromLemonSqueezy',
          metadata: { purchaseId, reportedCents, alreadyRefundedCents },
        });
        return { success: true, newBalance: await this.getUserBalance(userId) };
      }

      creditsToDeduct = Math.round(
        purchase.credits_purchased * Math.min(1, newlyRefunded / chargedCents)
      );
      refundedTotalCents = Math.min(reportedCents, chargedCents);
    } else {
      // No amount reported: treat it as the whole order.
      creditsToDeduct = purchase.credits_purchased;
      refundedTotalCents = chargedCents;
    }

    // Partial as long as the order has not been fully returned. Based on the
    // cumulative total, not this event — two halves add up to a full refund.
    const isPartial = refundedTotalCents < chargedCents;

    // Only a full reversal marks the order refunded. A partially refunded order
    // still carries money the customer paid, and the refund calculation skips
    // anything not 'completed' — flipping the status here would hide the
    // remainder from every later refund.
    await this.supabase
      .from('bill_credit_purchases')
      .update({
        payment_status: isPartial ? 'completed' : 'refunded',
        refunded_total_cents: refundedTotalCents,
        updated_at: new Date().toISOString(),
      })
      .eq('id', purchaseId);

    const refundAmount = -Math.abs(creditsToDeduct);

    const { data, error: rpcError } = await this.supabase.rpc('add_credits_to_user', {
      p_user_id: userId,
      p_credits_amount: refundAmount,
      p_ledger_type: 'refund',
      p_coupon_id: purchase.coupon_id ?? undefined,
      p_metadata: metadata as unknown as Json,
    });

    if (rpcError) throw rpcError;
    const result = Array.isArray(data) ? data[0] : data;

    return {
      success: result?.success,
      newBalance: result?.new_balance,
    };
  }

  /**
   * Create a Lemon Squeezy Checkout Session
   * Handles 100% coupons by bypassing Lemon Squeezy entirely
   * Requires withdrawal consent per 356 Abs. 5 BGB
   */
  async createLemonSqueezyCheckout(
    userId: string,
    userEmail: string,
    packageId: string,
    couponCode?: string,
    withdrawalConsent?: WithdrawalConsentData
  ): Promise<CheckoutSessionResult> {
    logger.debug('Creating Lemon Squeezy checkout', {
      context: 'PurchaseService.createLemonSqueezyCheckout',
      metadata: { userId, packageId, hasCoupon: !!couponCode },
    });

    const pkg = getCreditPackageById(packageId);
    if (!pkg) {
      logger.error('Package not found', { context: 'PurchaseService', metadata: { packageId } });
      throw new Error('Package not found: ' + packageId);
    }

    // Validate coupon and calculate final price
    let finalPriceCents = pkg.price_cents;
    let discountPercent = 0;
    let couponId: string | null = null;
    let affiliateToken: string | null = null;

    if (couponCode) {
      const couponResult = await this.validateCoupon(couponCode, userId, packageId);
      if (couponResult.valid) {
        couponId = couponResult.coupon_id || null;
        if (couponResult.discount_percent) {
          discountPercent = Number(couponResult.discount_percent);
          finalPriceCents = Math.round(pkg.price_cents * (1 - discountPercent / 100));
        }

        // Look up affiliate token for LS tracking
        if (couponId) {
          affiliateToken = await this.getAffiliateTokenForCoupon(couponId);
          if (affiliateToken) {
            logger.debug('Found affiliate token for coupon', {
              context: 'PurchaseService',
              metadata: { couponCode, affiliateToken },
            });
          }
        }
      } else {
        // Invalid coupon - proceed without discount instead of blocking purchase
        logger.warn('Coupon invalid at checkout, proceeding without discount', {
          context: 'PurchaseService',
          metadata: { couponCode, message: couponResult.message },
        });
        // Reset couponCode so it's not passed to the purchase record
        couponCode = undefined;
      }
    }

    // 100% Coupon - Bypass Lemon Squeezy entirely
    if (finalPriceCents === 0) {
      logger.info('100% coupon applied, bypassing Lemon Squeezy', {
        context: 'PurchaseService',
        metadata: { userId, packageId, couponCode },
      });

      const purchase = await this.initiatePurchase(
        userId,
        userEmail,
        packageId,
        couponCode,
        withdrawalConsent
      );
      const result = await this.confirmPurchase(userId, purchase.id as string, 'FREE_COUPON_100_PERCENT');

      return { credits_allocated: true, newBalance: result.newBalance };
    }

    // Feature flag: block real money checkout when payments are disabled
    // Only 100% coupons (handled above) are allowed when flag is off
    const userRole = await getUserRole();
    const isAdmin = userRole?.role === 'admin';

    if (!isFeatureEnabled('livePaymentsEnabled') && !isAdmin) {
      logger.warn('Live payments disabled, blocking checkout attempt', {
        context: 'PurchaseService',
        metadata: { userId, packageId, finalPriceCents },
      });
      throw new Error('Payments are currently disabled. Please use a valid 100% discount coupon.');
    }

    // Create pending purchase in DB with withdrawal consent
    const purchase = await this.initiatePurchase(
      userId,
      userEmail,
      packageId,
      couponCode,
      withdrawalConsent
    );

    // Initialize Lemon Squeezy
    initLemonSqueezy();

    // Get variant ID for the package
    const variantId = getVariantId(packageId);
    const storeId = getStoreId();
    const { success: successUrl } = getCheckoutUrls();

    logger.debug('Creating Lemon Squeezy checkout', {
      context: 'PurchaseService',
      metadata: {
        storeId,
        variantId,
        purchaseId: purchase.id,
        originalPriceCents: pkg.price_cents,
        discountPercent,
        finalPriceCents,
        hasCoupon: !!couponCode,
      },
    });

    // Create Lemon Squeezy Checkout
    // If coupon is applied, use customPrice to override the variant's default price
    const { data: checkout, error: checkoutError } = await createCheckout(storeId, variantId, {
      // Apply discounted price if coupon is valid
      ...(discountPercent > 0 && { customPrice: finalPriceCents }),
      checkoutData: {
        email: userEmail,
        custom: {
          purchase_id: purchase.id as string,
          user_id: userId,
          package_id: packageId,
          ...(couponCode && { coupon_code: couponCode }),
          ...(discountPercent > 0 && { discount_percent: String(discountPercent) }),
        },
      },
      checkoutOptions: {
        embed: LS_CHECKOUT_CONFIG.embed,
        media: LS_CHECKOUT_CONFIG.media,
        logo: LS_CHECKOUT_CONFIG.logo,
        dark: LS_CHECKOUT_CONFIG.dark,
        buttonColor: LS_CHECKOUT_CONFIG.buttonColor,
      },
      productOptions: {
        name: discountPercent > 0
          ? `${pkg.display_name} - ${pkg.credit_amount.toLocaleString('de-DE')} Credits (${discountPercent}% Rabatt)`
          : `${pkg.display_name} - ${pkg.credit_amount.toLocaleString('de-DE')} Credits`,
        description: 'Scribomate Credit Package',
        redirectUrl: successUrl,
      },
    });

    if (checkoutError || !checkout) {
      // Log full error details including cause array
      const errorDetails = {
        message: checkoutError?.message || 'Unknown error',
        cause: (checkoutError as unknown as Record<string, unknown>)?.cause || [],
        name: (checkoutError as unknown as Record<string, unknown>)?.name,
        statusCode: (checkoutError as unknown as Record<string, unknown>)?.statusCode,
      };
      logger.error('Failed to create Lemon Squeezy checkout', {
        context: 'PurchaseService',
        error: JSON.stringify(errorDetails, null, 2),
        metadata: { purchaseId: purchase.id, storeId, variantId, errorDetails },
      });
      throw new Error('Failed to create checkout session: ' + errorDetails.message);
    }

    let checkoutUrl = checkout.data.attributes.url;

    // Append affiliate tracking if coupon has a linked partner
    if (affiliateToken) {
      const separator = checkoutUrl.includes('?') ? '&' : '?';
      checkoutUrl = `${checkoutUrl}${separator}aff=${encodeURIComponent(affiliateToken)}`;

      logger.debug('Affiliate tracking added to checkout URL', {
        context: 'PurchaseService',
        metadata: { affiliateToken },
      });
    }

    logger.info('Lemon Squeezy Checkout created', {
      context: 'PurchaseService',
      metadata: {
        purchaseId: purchase.id,
        checkoutUrl,
        finalPriceCents,
        discountPercent,
        hasAffiliateTracking: !!affiliateToken,
      },
    });

    return { checkoutUrl };
  }

  /**
   * Get the LS affiliate token for a coupon (if it has a linked partner)
   * Used for affiliate tracking in LS checkout
   */
  private async getAffiliateTokenForCoupon(couponId: string): Promise<string | null> {
    // First get the coupon to find its referrer
    const { data: coupon, error: couponError } = await this.supabase
      .from('bill_coupon_codes')
      .select('referrer_id')
      .eq('id', couponId)
      .single();

    if (couponError || !coupon?.referrer_id) {
      return null;
    }

    // Now get the partner's LS affiliate token
    const { data: partner, error: partnerError } = await this.supabase
      .from('bill_partner_accounts')
      .select('ls_affiliate_token, status')
      .eq('id', coupon.referrer_id)
      .single();

    if (partnerError || !partner) {
      return null;
    }

    // Check if partner is approved and has LS affiliate token
    if (partner.status === 'approved' && partner.ls_affiliate_token) {
      return partner.ls_affiliate_token as string;
    }

    return null;
  }
}
