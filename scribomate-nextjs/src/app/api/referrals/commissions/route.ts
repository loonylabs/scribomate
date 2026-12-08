/**
 * Commissions API
 *
 * GET /api/referrals/commissions - List commissions (admin only)
 *     Query params: partnerId (optional), status (optional)
 */

import { NextRequest, NextResponse } from 'next/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { errors } from '@/lib/api';
import type { CommissionStatus } from '@/shared/types/referral.types';

/**
 * List commissions with optional filters
 * Query params: partnerId (optional - filter by partner), status (optional)
 *
 * Admin only endpoint
 */
export async function GET(request: NextRequest) {
  const context = 'api/referrals/commissions.GET';

  try {
    // Require admin role
    const authError = await requireAdmin();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const partnerId = searchParams.get('partnerId');
    const status = searchParams.get('status') as CommissionStatus | null;

    const referralService = new ReferralService();

    // If partnerId provided, filter by partner; otherwise list all
    const commissions = partnerId
      ? await referralService.getPartnerCommissions(partnerId, status ?? undefined)
      : await referralService.getAllCommissions(status ?? undefined);

    return NextResponse.json({ commissions });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to list commissions', {
      context,
      error: errorMessage,
    });
    return errors.internal(errorMessage);
  }
}
