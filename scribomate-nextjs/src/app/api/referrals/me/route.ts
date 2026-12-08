/**
 * Partner Self-Service API
 *
 * GET /api/referrals/me - Get current user's partner data (if they are a partner)
 *
 * Returns partner info, statistics, coupons, and commissions for the authenticated user.
 * Returns 404 if the user is not a partner.
 */

import { createClient } from '@/lib/supabase/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
import { requireAdmin } from '@/lib/auth/requireAdmin';

/**
 * Get the authenticated user's partner data
 */
export async function GET() {
  const context = 'api/referrals/me.GET';

  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    // Get authenticated user
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const referralService = new ReferralService();

    // Find partner by user ID
    const partner = await referralService.getPartnerByUserId(user.id);

    if (!partner) {
      return successResponse({ partner: null });
    }

    // Get additional data for the partner
    const [statistics, coupons, commissions] = await Promise.all([
      referralService.getPartnerStatistics(partner.id),
      referralService.getPartnerCoupons(partner.id),
      referralService.getPartnerCommissions(partner.id),
    ]);

    logger.debug('Partner self-service data retrieved', {
      context,
      metadata: { userId: user.id, partnerId: partner.id },
    });

    return successResponse({
      partner,
      statistics,
      coupons,
      commissions,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to get partner self-service data', {
      context,
      error: errorMessage,
    });
    return errors.internal(errorMessage);
  }
}
