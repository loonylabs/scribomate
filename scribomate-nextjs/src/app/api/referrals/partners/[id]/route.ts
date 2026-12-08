/**
 * Single Referral Partner API
 *
 * GET    /api/referrals/partners/[id] - Get partner details
 * PUT    /api/referrals/partners/[id] - Update partner
 * DELETE /api/referrals/partners/[id] - Delete/terminate partner
 */

import { NextRequest, NextResponse } from 'next/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { errors, withValidation } from '@/lib/api';
import { partnerUpdateSchema } from '@/lib/api/schemas/referrals.schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Get partner details with statistics
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const context = 'api/referrals/partners/[id].GET';
  const { id } = await params;

  try {
    // Require admin role
    const authError = await requireAdmin();
    if (authError) return authError;

    const referralService = new ReferralService();
    const partner = await referralService.getPartnerById(id);

    if (!partner) {
      return errors.notFound('Partner');
    }

    const statistics = await referralService.getPartnerStatistics(id);
    const coupons = await referralService.getPartnerCoupons(id);

    return NextResponse.json({
      partner,
      statistics,
      coupons,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to get partner', {
      context,
      error: errorMessage,
      metadata: { partnerId: id },
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}

/**
 * Update partner
 */
export const PUT = withValidation(
  partnerUpdateSchema,
  async ({ body, params }) => {
    const context = 'api/referrals/partners/[id].PUT';
    const id = params?.id;

    if (!id) {
      return errors.validation('Partner ID is required');
    }

    try {
      // Require admin role
      const authError = await requireAdmin();
      if (authError) return authError;

      const referralService = new ReferralService();

      const partner = await referralService.updatePartner(id, body);

      logger.info('Partner updated', {
        context,
        metadata: { partnerId: id },
      });

      return NextResponse.json({ partner });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update partner', {
        context,
        error: errorMessage,
        metadata: { partnerId: id },
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : errorMessage);
    }
  }
);

/**
 * Terminate partner (soft delete - sets status to 'terminated')
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const context = 'api/referrals/partners/[id].DELETE';
  const { id } = await params;

  try {
    // Require admin role
    const authError = await requireAdmin();
    if (authError) return authError;

    const referralService = new ReferralService();
    const partner = await referralService.updatePartner(id, { status: 'terminated' });

    logger.info('Partner terminated', {
      context,
      metadata: { partnerId: id },
    });

    return NextResponse.json({ partner });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to terminate partner', {
      context,
      error: errorMessage,
      metadata: { partnerId: id },
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}
