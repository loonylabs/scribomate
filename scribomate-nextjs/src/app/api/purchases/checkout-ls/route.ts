/**
 * Lemon Squeezy Checkout API Route
 *
 * POST /api/purchases/checkout-ls
 *
 * Creates a Lemon Squeezy checkout session for credit package purchases.
 * Requires authentication and withdrawal consent per German law (§ 356 Abs. 5 BGB).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { PurchaseService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { errors, withValidation } from '@/lib/api';
import { checkoutLsSchema } from '@/lib/api/schemas/purchases.schema';

export const POST = withValidation(checkoutLsSchema, async ({ body }) => {
  try {
    // Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // No new purchases while a termination is running. The user has not agreed
    // to the current terms, so they must not enter a new contract under them —
    // and buying credit that expires with the account weeks later helps nobody.
    // Spending the existing balance stays open, which is the whole point of
    // giving notice rather than locking the account.
    const { data: profile } = await getAdminClient()
      .from('user_profiles')
      .select('tos_termination_effective_at')
      .eq('id', user.id)
      .maybeSingle();

    const terminationDate = (profile as { tos_termination_effective_at: string | null } | null)
      ?.tos_termination_effective_at;

    if (terminationDate) {
      logger.info('Checkout refused — termination in progress', {
        context: 'CheckoutLS',
        metadata: { userId: user.id, terminationDate },
      });
      return errors.validation(
        'Solange die Zustimmung zu den neuen AGB aussteht, sind keine Käufe möglich.'
      );
    }

    const {
      package_id,
      coupon_code,
      withdrawal_consent,
      withdrawal_consent_timestamp,
    } = body;

    logger.info('Creating Lemon Squeezy checkout', {
      context: 'CheckoutLS',
      metadata: {
        userId: user.id,
        packageId: package_id,
        hasCoupon: !!coupon_code,
      },
    });

    // Create checkout session
    const purchaseService = new PurchaseService();
    const result = await purchaseService.createLemonSqueezyCheckout(
      user.id,
      user.email!,
      package_id,
      coupon_code,
      {
        withdrawalConsent: withdrawal_consent,
        withdrawalConsentTimestamp: withdrawal_consent_timestamp,
      }
    );

    // Handle 100% coupon case (credits already allocated)
    if (result.credits_allocated) {
      logger.info('Credits allocated via 100% coupon', {
        context: 'CheckoutLS',
        metadata: {
          userId: user.id,
          newBalance: result.newBalance,
        },
      });

      return NextResponse.json({
        credits_allocated: true,
        newBalance: result.newBalance,
      });
    }

    // Return checkout URL
    return NextResponse.json({
      checkoutUrl: result.checkoutUrl,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('Lemon Squeezy checkout failed', {
      context: 'CheckoutLS',
      error: errorMessage,
    });

    // Return user-friendly error for known issues
    if (errorMessage.includes('Package') && errorMessage.includes('not found')) {
      return errors.validation('Invalid package selected');
    }

    if (errorMessage.includes('coupon') || errorMessage.includes('Coupon')) {
      return errors.validation(errorMessage);
    }

    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : 'Failed to create checkout session');
  }
});
