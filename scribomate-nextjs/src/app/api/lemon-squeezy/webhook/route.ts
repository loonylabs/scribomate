/**
 * Lemon Squeezy Webhook Handler
 *
 * POST /api/lemon-squeezy/webhook
 *
 * IMPORTANT: This endpoint receives raw body for signature verification.
 * No authentication middleware - HMAC signature IS the authentication.
 *
 * Handles:
 * - order_created: Credit purchase completed
 * - order_refunded: Credit purchase refunded
 * - affiliate_created: New affiliate registered
 * - affiliate_updated: Affiliate status/settings changed
 *
 * @see https://docs.lemonsqueezy.com/api/webhooks
 */

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { PurchaseService, ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { getWebhookSecret } from '@/lib/lemon-squeezy';
import { syncAffiliateWithCoupon } from '@/lib/lemon-squeezy/affiliates';
import { LemonSqueezyPaymentData, CustomerInfo } from '@/shared/types/ledger-metadata.types';
import { sendOrderConfirmation } from '@/lib/email/sendOrderConfirmation';
import { loadOrderConfirmationData } from '@/lib/email/orderConfirmationData';

// Disable body parsing - we need raw body for signature verification
export const dynamic = 'force-dynamic';

/**
 * Lemon Squeezy webhook event structure (generic)
 */
interface LSWebhookEvent {
  meta: {
    event_name: string;
    custom_data?: {
      purchase_id?: string;
      user_id?: string;
      package_id?: string;
    };
  };
  data: {
    id: string;
    type: string;
    attributes: Record<string, unknown>;
    relationships?: Record<string, { data: { type: string; id: string } }>;
  };
}

/**
 * Order-specific attributes
 */
interface LSOrderAttributes {
  identifier: string;
  order_number: number;
  status: string;
  subtotal: number;
  discount_total: number;
  tax: number;
  total: number;
  currency: string;
  created_at: string;
  user_email: string;
  user_name: string;
  /** Decimal percentage, e.g. "19.00". Absent/zero when no tax was applied. */
  tax_rate?: string;
  /** e.g. "VAT". Null when no tax was applied. */
  tax_name?: string | null;
  /** Whether the store priced tax-inclusive — decides how `total` splits. */
  tax_inclusive?: boolean;
  /** Test-store order. Grants no revenue and, in production, no credits. */
  test_mode?: boolean;
  /** True once any amount has been sent back. */
  refunded?: boolean;
  /**
   * Amount actually refunded, in cents. Need not equal `total`: Lemon Squeezy
   * supports partial refunds, and reversing a whole package for a partial one
   * would leave the customer with a debt they never incurred.
   */
  refunded_amount?: number;
  first_order_item?: {
    id: number;
    order_id: number;
    product_id: number;
    variant_id: number;
    product_name: string;
    variant_name: string;
  };
}

/**
 * Affiliate-specific attributes
 */
interface LSAffiliateAttributes {
  store_id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  token: string; // The affiliate's referral code
  share_domain: string;
  status: 'active' | 'pending' | 'disabled';
  commission_type: 'percent' | 'fixed';
  commission_amount: number;
  total_earnings: number;
  unpaid_earnings: number;
  created_at: string;
  updated_at: string;
}

/**
 * Verify webhook signature using HMAC SHA256
 */
function verifySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;

  const hmac = crypto.createHmac('sha256', secret);
  const digest = hmac.update(rawBody).digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(signature));
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const signature = request.headers.get('X-Signature');

  // Get raw body for signature verification
  const rawBody = await request.text();

  // Verify signature
  let webhookSecret: string;
  try {
    webhookSecret = getWebhookSecret();
  } catch {
    logger.error('Lemon Squeezy webhook secret not configured', {
      context: 'LemonSqueezyWebhook',
    });
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 });
  }

  if (!verifySignature(rawBody, signature, webhookSecret)) {
    logger.warn('Lemon Squeezy webhook signature verification failed', {
      context: 'LemonSqueezyWebhook',
      metadata: { hasSignature: !!signature },
    });
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  // Parse webhook payload
  let event: LSWebhookEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    logger.error('Failed to parse Lemon Squeezy webhook payload', {
      context: 'LemonSqueezyWebhook',
    });
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const eventName = event.meta.event_name;

  logger.info('Lemon Squeezy webhook received', {
    context: 'LemonSqueezyWebhook',
    metadata: {
      eventName,
      orderId: event.data.id,
      identifier: event.data.attributes.identifier,
    },
  });

  // Handle order_created event (payment completed)
  if (eventName === 'order_created') {
    // Security: Removed debug console.log that exposed sensitive custom_data (F-004)
    // Meta is already logged safely in the webhook received log above

    const { purchase_id, user_id, package_id } = event.meta.custom_data || {};
    const orderAttrs = event.data.attributes as unknown as LSOrderAttributes;

    if (!purchase_id || !user_id) {
      logger.error('Webhook missing custom_data', {
        context: 'LemonSqueezyWebhook',
        metadata: {
          orderId: event.data.id,
          customData: event.meta.custom_data,
        },
      });
      return NextResponse.json({ received: true });
    }

    try {
      const purchaseService = new PurchaseService();

      // Idempotency check: Verify purchase hasn't been completed already
      const existingPurchase = await purchaseService.getPurchaseById(purchase_id);

      if (existingPurchase?.payment_status === 'completed') {
        logger.info('Purchase already completed, skipping duplicate webhook', {
          context: 'LemonSqueezyWebhook',
          metadata: { purchaseId: purchase_id, orderId: event.data.id },
        });
        return NextResponse.json({ received: true });
      }

      // Extract Lemon Squeezy payment data (handle optional fields gracefully)
      const firstOrderItem = orderAttrs.first_order_item;
      const lsData: LemonSqueezyPaymentData = {
        order_id: event.data.id,
        order_item_id: firstOrderItem?.id ? String(firstOrderItem.id) : '',
        customer_id: event.data.relationships?.customer?.data?.id || '',
        product_id: firstOrderItem?.product_id ? String(firstOrderItem.product_id) : '',
        variant_id: firstOrderItem?.variant_id ? String(firstOrderItem.variant_id) : '',
        identifier: orderAttrs.identifier || '',
        status: orderAttrs.status || 'paid',
        subtotal: orderAttrs.subtotal || 0,
        discount_total: orderAttrs.discount_total || 0,
        tax: orderAttrs.tax || 0,
        total: orderAttrs.total || 0,
        currency: orderAttrs.currency || 'EUR',
        created_at: orderAttrs.created_at || new Date().toISOString(),
        // Tax details are carried through verbatim: they decide how `total`
        // splits into net and tax, which varies by the buyer's country.
        order_number: orderAttrs.order_number,
        tax_rate: orderAttrs.tax_rate,
        tax_name: orderAttrs.tax_name,
        tax_inclusive: orderAttrs.tax_inclusive,
        test_mode: orderAttrs.test_mode,
      };

      // Extract customer info (handle optional fields)
      const customerInfo: CustomerInfo = {
        email: orderAttrs.user_email || '',
        name: orderAttrs.user_name || '',
        // Note: Lemon Squeezy billing address would need to be fetched from customer API
        // For now, we only capture email and name from the order
      };

      // Confirm purchase with Lemon Squeezy data
      await purchaseService.confirmPurchaseFromLemonSqueezy(
        user_id,
        purchase_id,
        lsData,
        customerInfo
      );

      logger.info('Purchase confirmed via Lemon Squeezy webhook', {
        context: 'LemonSqueezyWebhook',
        metadata: {
          purchaseId: purchase_id,
          userId: user_id,
          orderId: event.data.id,
          identifier: orderAttrs.identifier,
          total: orderAttrs.total,
          currency: orderAttrs.currency,
        },
      });

      // Order confirmation, which also delivers the withdrawal instruction on a
      // durable medium (§ 312f BGB). Awaited so failures are logged before the
      // request ends, but it never throws — credits are already granted.
      //
      // Loaded through the shared loader rather than assembled here: this call
      // site used to read its fields from a purchase fetched with an explicit
      // column list, that list omitted the consent wording, and every
      // confirmation went out with an empty consent section while the download
      // path — which read the row directly — was correct. Same loader now, so
      // the two cannot drift apart again.
      //
      // The Lemon Squeezy payload still wins where it is authoritative: it
      // carries the figures actually charged, and it arrives before our own row
      // records them.
      const confirmation = await loadOrderConfirmationData(purchase_id, {
        customerName: customerInfo.name || null,
        orderNumber: orderAttrs.order_number ?? null,
        purchasedAt: orderAttrs.created_at || new Date().toISOString(),
        packageName: orderAttrs.first_order_item?.product_name
          || String(existingPurchase?.package_id ?? 'Credit-Paket'),
        paidTotalCents: orderAttrs.total ?? 0,
        paidTaxCents: orderAttrs.tax ?? null,
        currency: orderAttrs.currency || 'EUR',
      });

      if (confirmation) {
        await sendOrderConfirmation({
          purchaseId: purchase_id,
          // Falls back to the address on the order; the sender logs and skips
          // when neither is present rather than sending into the void.
          recipientEmail:
            customerInfo.email || orderAttrs.user_email || confirmation.recipientEmail || '',
          ...confirmation.data,
        });
      } else {
        logger.error('Order confirmation not sent — purchase could not be loaded', {
          context: 'LemonSqueezyWebhook',
          metadata: { purchaseId: purchase_id },
        });
      }

      // Process coupon-related rewards if purchase used a coupon
      if (existingPurchase?.coupon_id) {
        // 1. Process user referral reward (credit bonus for referrer)
        // This is for user-generated referral codes with referrer_credit_percent
        try {
          const userRewardResult = await purchaseService.processUserReferralReward(
            purchase_id,
            existingPurchase.coupon_id as string
          );

          if (userRewardResult.success) {
            logger.info('User referral reward processed', {
              context: 'LemonSqueezyWebhook',
              metadata: {
                purchaseId: purchase_id,
                creditsRewarded: userRewardResult.creditsRewarded,
                referrerUserId: userRewardResult.referrerUserId,
              },
            });
          }
          // If not successful, the coupon might not be a user referral code (no owner_user_id)
          // This is expected for admin-created coupons, so we don't log an error
        } catch (userRewardError) {
          // Log but don't fail the webhook for user reward errors
          logger.warn('Failed to process user referral reward', {
            context: 'LemonSqueezyWebhook',
            error: userRewardError instanceof Error ? userRewardError.message : 'Unknown error',
            metadata: { purchaseId: purchase_id, couponId: existingPurchase.coupon_id },
          });
        }

        // 2. Track partner commission (fiat payout for partners)
        // This is for partner-linked coupons with commission_percent
        try {
          const referralService = new ReferralService();
          const commissionResult = await referralService.recordCommission(
            purchase_id,
            existingPurchase.coupon_id as string
          );

          if (commissionResult.success) {
            logger.info('Referral commission recorded', {
              context: 'LemonSqueezyWebhook',
              metadata: {
                purchaseId: purchase_id,
                commissionId: commissionResult.commission_id,
                commissionAmountCents: commissionResult.commission_amount_cents,
              },
            });
          }
        } catch (commissionError) {
          // Log but don't fail the webhook for commission errors
          logger.warn('Failed to record referral commission', {
            context: 'LemonSqueezyWebhook',
            error: commissionError instanceof Error ? commissionError.message : 'Unknown error',
            metadata: { purchaseId: purchase_id, couponId: existingPurchase.coupon_id },
          });
        }
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : '';
      logger.error('Error processing order_created webhook', {
        context: 'LemonSqueezyWebhook',
        error: errorMessage,
        metadata: {
          purchaseId: purchase_id,
          userId: user_id,
          orderId: event.data.id,
          stack: errorStack,
        },
      });
      // Security: Removed redundant console.error (F-004) - logger.error above is sufficient
      // Return 200 anyway to prevent Lemon Squeezy retries for business logic errors
    }
  }

  // Handle order_refunded event
  if (eventName === 'order_refunded') {
    const { purchase_id, user_id } = event.meta.custom_data || {};
    const orderAttrs = event.data.attributes as unknown as LSOrderAttributes;
    
    if (!purchase_id || !user_id) {
      logger.error('Webhook missing custom_data for refund', {
        context: 'LemonSqueezyWebhook',
        metadata: {
          orderId: event.data.id,
          customData: event.meta.custom_data,
        },
      });
      return NextResponse.json({ received: true });
    }

    try {
      const purchaseService = new PurchaseService();

      // Extract Lemon Squeezy payment data
      const firstOrderItem = orderAttrs.first_order_item;
      const lsData: LemonSqueezyPaymentData = {
        order_id: event.data.id,
        order_item_id: firstOrderItem?.id ? String(firstOrderItem.id) : '',
        customer_id: event.data.relationships?.customer?.data?.id || '',
        product_id: firstOrderItem?.product_id ? String(firstOrderItem.product_id) : '',
        variant_id: firstOrderItem?.variant_id ? String(firstOrderItem.variant_id) : '',
        identifier: orderAttrs.identifier || '',
        status: orderAttrs.status || 'refunded',
        subtotal: orderAttrs.subtotal || 0,
        discount_total: orderAttrs.discount_total || 0,
        tax: orderAttrs.tax || 0,
        total: orderAttrs.total || 0,
        currency: orderAttrs.currency || 'EUR',
        created_at: orderAttrs.created_at || new Date().toISOString(),
        // Decides how many credits come off. Carried through verbatim so the
        // service can reverse a partial refund proportionally.
        refunded_amount: orderAttrs.refunded_amount,
        order_number: orderAttrs.order_number,
        test_mode: orderAttrs.test_mode,
      };

      const customerInfo: CustomerInfo = {
        email: orderAttrs.user_email || '',
        name: orderAttrs.user_name || '',
      };

      // Process the refund and deduct credits
      const result = await purchaseService.refundPurchaseFromLemonSqueezy(
        user_id,
        purchase_id,
        lsData,
        customerInfo
      );

      logger.info('Order refunded and credits deducted', {
        context: 'LemonSqueezyWebhook',
        metadata: {
          purchaseId: purchase_id,
          userId: user_id,
          orderId: event.data.id,
          identifier: orderAttrs.identifier,
          newBalance: result.newBalance,
        },
      });
    } catch (error) {
      logger.error('Error processing order_refunded webhook', {
        context: 'LemonSqueezyWebhook',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: {
          purchaseId: purchase_id,
          userId: user_id,
          orderId: event.data.id,
        },
      });
    }
  }

  // ===========================================================================
  // AFFILIATE EVENTS
  // ===========================================================================

  // Handle affiliate_created event
  // Triggered when a new affiliate registers via the Affiliate Hub
  if (eventName === 'affiliate_created') {
    const affiliateAttrs = event.data.attributes as unknown as LSAffiliateAttributes;
    const lsAffiliateId = event.data.id;

    logger.info('New LS affiliate created', {
      context: 'LemonSqueezyWebhook',
      metadata: {
        lsAffiliateId,
        email: affiliateAttrs.user_email,
        name: affiliateAttrs.user_name,
        token: affiliateAttrs.token,
        status: affiliateAttrs.status,
      },
    });

    try {
      const referralService = new ReferralService();

      // Link LS affiliate to internal partner
      const linkResult = await referralService.linkLSAffiliate(
        lsAffiliateId,
        affiliateAttrs.user_email,
        affiliateAttrs.token,
        affiliateAttrs.commission_amount
      );

      if (linkResult.success && linkResult.partnerId) {
        // Sync the token to match our coupon code
        const couponCode = await referralService.getPartnerPrimaryCouponCode(linkResult.partnerId);

        if (couponCode && couponCode.toUpperCase() !== affiliateAttrs.token.toUpperCase()) {
          // Get partner's commission rate to sync to LS
          const partner = await referralService.getPartnerById(linkResult.partnerId);
          const commissionPercent = partner?.default_commission_percent || 10;

          try {
            // Update LS affiliate token to match our coupon code
            await syncAffiliateWithCoupon(lsAffiliateId, couponCode, commissionPercent);

            // Update local record with synced values
            await referralService.updateLSSyncStatus(
              linkResult.partnerId,
              couponCode.toUpperCase(),
              commissionPercent
            );

            logger.info('LS affiliate token synced with coupon', {
              context: 'LemonSqueezyWebhook',
              metadata: {
                lsAffiliateId,
                partnerId: linkResult.partnerId,
                originalToken: affiliateAttrs.token,
                syncedToken: couponCode,
                commissionPercent,
              },
            });
          } catch (syncError) {
            logger.warn('Failed to sync LS affiliate token', {
              context: 'LemonSqueezyWebhook',
              error: syncError instanceof Error ? syncError.message : 'Unknown error',
              metadata: { lsAffiliateId, couponCode },
            });
          }
        }
      } else {
        logger.warn('LS affiliate not linked - no matching partner', {
          context: 'LemonSqueezyWebhook',
          metadata: {
            lsAffiliateId,
            email: affiliateAttrs.user_email,
            message: linkResult.message,
          },
        });
      }
    } catch (error) {
      logger.error('Error processing affiliate_created webhook', {
        context: 'LemonSqueezyWebhook',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { lsAffiliateId, email: affiliateAttrs.user_email },
      });
    }
  }

  // Handle affiliate_updated event
  // Triggered when an affiliate's status or settings change
  if (eventName === 'affiliate_updated') {
    const affiliateAttrs = event.data.attributes as unknown as LSAffiliateAttributes;
    const lsAffiliateId = event.data.id;

    logger.info('LS affiliate updated', {
      context: 'LemonSqueezyWebhook',
      metadata: {
        lsAffiliateId,
        email: affiliateAttrs.user_email,
        status: affiliateAttrs.status,
        token: affiliateAttrs.token,
        commissionAmount: affiliateAttrs.commission_amount,
      },
    });

    try {
      const referralService = new ReferralService();
      const partner = await referralService.getPartnerByLSAffiliateId(lsAffiliateId);

      if (partner) {
        // Update local sync status with latest LS values
        await referralService.updateLSSyncStatus(
          partner.id,
          affiliateAttrs.token,
          affiliateAttrs.commission_amount
        );

        logger.info('Partner LS sync status updated', {
          context: 'LemonSqueezyWebhook',
          metadata: {
            partnerId: partner.id,
            lsAffiliateId,
            token: affiliateAttrs.token,
          },
        });
      }
    } catch (error) {
      logger.error('Error processing affiliate_updated webhook', {
        context: 'LemonSqueezyWebhook',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { lsAffiliateId },
      });
    }
  }

  return NextResponse.json({ received: true });
}
