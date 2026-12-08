/**
 * Coupon Validate API
 *
 * POST /api/purchases/coupon/validate
 * Validate a coupon code for the authenticated user.
 * Optionally validates against a specific package.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { PurchaseService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

export async function POST(request: NextRequest) {
  const context = 'api/purchases/coupon/validate.POST';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const { couponCode, packageId } = body;

    if (!couponCode) {
      return errors.validation('couponCode is required');
    }

    const purchaseService = new PurchaseService();
    const result = await purchaseService.validateCoupon(couponCode, user.id, packageId);

    return NextResponse.json(result);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('Failed to validate coupon', {
      context,
      error: errorMessage,
    });

    return errors.internal(errorMessage);
  }
}
