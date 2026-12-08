/**
 * Purchase Initiate API
 *
 * POST /api/purchases/initiate
 * Initiate a credit package purchase (creates pending record in DB).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { PurchaseService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { errors, withValidation } from '@/lib/api';
import { purchaseInitiateSchema } from '@/lib/api/schemas/purchases.schema';

const context = 'api/purchases/initiate.POST';

export const POST = withValidation(purchaseInitiateSchema, async ({ body }) => {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !user.email) {
      return errors.unauthorized();
    }

    const { package_id, coupon_code } = body;

    const purchaseService = new PurchaseService();

    const purchase = await purchaseService.initiatePurchase(
      user.id,
      user.email,
      package_id,
      coupon_code
    );

    return NextResponse.json(
      {
        success: true,
        message: 'Purchase initiated',
        purchase,
      },
      { status: 201 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('Failed to initiate purchase', {
      context,
      error: errorMessage,
    });

    // Don't leak error details in production
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
});
