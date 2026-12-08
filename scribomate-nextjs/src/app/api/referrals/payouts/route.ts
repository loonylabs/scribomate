/**
 * Payouts API
 *
 * GET  /api/referrals/payouts - List payouts for a partner
 * POST /api/referrals/payouts - Process a payout for a partner
 */

import { NextRequest, NextResponse } from 'next/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { requireAdmin, getUserRole } from '@/lib/auth/requireAdmin';
import { errors, withValidation } from '@/lib/api';
import { payoutProcessSchema } from '@/lib/api/schemas/referrals.schema';

/**
 * List payouts
 * Query params: partnerId (optional - filter by partner)
 *
 * Admin only endpoint
 */
export async function GET(request: NextRequest) {
  const context = 'api/referrals/payouts.GET';

  try {
    // Require admin role
    const authError = await requireAdmin();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const partnerId = searchParams.get('partnerId');

    const referralService = new ReferralService();

    // If partnerId provided, filter by partner; otherwise list all
    const payouts = partnerId
      ? await referralService.getPartnerPayouts(partnerId)
      : await referralService.getAllPayouts();

    return NextResponse.json({ payouts });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to list payouts', {
      context,
      error: errorMessage,
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}

/**
 * Process a payout for a partner
 * Pays out all approved commissions
 */
export const POST = withValidation(
  payoutProcessSchema,
  async ({ body }) => {
    const context = 'api/referrals/payouts.POST';

    try {
      // Require admin role and get user info
      const authError = await requireAdmin();
      if (authError) return authError;

      const userInfo = await getUserRole();
      if (!userInfo) {
        return errors.unauthorized();
      }

      const referralService = new ReferralService();

      // Check if partner exists and is approved
      const partner = await referralService.getPartnerById(body.partnerId);
      if (!partner) {
        return errors.notFound('Partner');
      }
      if (partner.status !== 'approved') {
        return errors.validation('Partner must be approved for payouts');
      }

      const result = await referralService.processPayout(
        {
          partnerId: body.partnerId,
          payoutMethod: body.payoutMethod,
          payoutReference: body.payoutReference,
          notes: body.notes,
        },
        userInfo.userId
      );

      if (!result.success) {
        return errors.validation(result.message || 'Failed to process payout');
      }

      logger.info('Payout processed', {
        context,
        metadata: {
          partnerId: body.partnerId,
          payoutId: result.payout_id,
          amountCents: result.amount_cents,
          commissionsPaid: result.commissions_paid,
        },
      });

      return NextResponse.json(
        {
          payoutId: result.payout_id,
          amountCents: result.amount_cents,
          commissionsPaid: result.commissions_paid,
        },
        { status: 201 }
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to process payout', {
        context,
        error: errorMessage,
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : errorMessage);
    }
  }
);
