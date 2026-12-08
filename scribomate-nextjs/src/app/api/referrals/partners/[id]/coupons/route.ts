/**
 * Partner Coupons API
 *
 * GET  /api/referrals/partners/[id]/coupons - Get partner's coupons
 * POST /api/referrals/partners/[id]/coupons - Create a referral coupon for partner
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { errors, withValidation } from '@/lib/api';
import { partnerCouponCreateSchema } from '@/lib/api/schemas/referrals.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Get all coupons for a partner
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const context = 'api/referrals/partners/[id]/coupons.GET';
  const { id } = await params;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const referralService = new ReferralService();
    const coupons = await referralService.getPartnerCoupons(id);

    return NextResponse.json({ coupons });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to get partner coupons', {
      context,
      error: errorMessage,
      metadata: { partnerId: id },
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}

/**
 * Create a referral coupon for partner
 */
export const POST = withValidation(
  partnerCouponCreateSchema,
  async ({ body, params }) => {
    const context = 'api/referrals/partners/[id]/coupons.POST';
    const id = params?.id;

    if (!id) {
      return errors.validation('Partner ID is required');
    }

    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        return errors.unauthorized();
      }

      const referralService = new ReferralService();

      // Check if partner is approved
      const partner = await referralService.getPartnerById(id);
      if (!partner) {
        return errors.notFound('Partner');
      }
      if (partner.status !== 'approved') {
        return errors.validation('Partner must be approved before creating coupons');
      }

      const result = await referralService.createReferralCoupon({
        partnerId: id,
        couponCode: body.couponCode,
        discountPercent: body.discountPercent,
        commissionPercent: body.commissionPercent,
        description: body.description,
      });

      if (!result.success) {
        return errors.validation(result.message || 'Failed to create coupon');
      }

      logger.info('Referral coupon created', {
        context,
        metadata: {
          partnerId: id,
          couponId: result.coupon_id,
          code: body.couponCode,
        },
      });

      return NextResponse.json({ couponId: result.coupon_id }, { status: 201 });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create referral coupon', {
        context,
        error: errorMessage,
        metadata: { partnerId: id },
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : errorMessage);
    }
  }
);
