/**
 * Single Commission API
 *
 * PUT /api/referrals/commissions/[id] - Approve or reject a commission
 */

import { NextResponse } from 'next/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { errors, withValidation } from '@/lib/api';
import { commissionUpdateSchema } from '@/lib/api/schemas/referrals.schema';

/**
 * Approve or reject a commission
 */
export const PUT = withValidation(
  commissionUpdateSchema,
  async ({ body, params }) => {
    const context = 'api/referrals/commissions/[id].PUT';
    const id = params?.id;

    if (!id) {
      return errors.validation('Commission ID is required');
    }

    try {
      // Require admin role
      const authError = await requireAdmin();
      if (authError) return authError;

      const referralService = new ReferralService();

      let commission;
      if (body.action === 'approve') {
        commission = await referralService.approveCommission(id);
      } else {
        commission = await referralService.rejectCommission(id, body.notes);
      }

      logger.info(`Commission ${body.action}d`, {
        context,
        metadata: { commissionId: id, action: body.action },
      });

      return NextResponse.json({ commission });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update commission', {
        context,
        error: errorMessage,
        metadata: { commissionId: id },
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : errorMessage);
    }
  }
);
