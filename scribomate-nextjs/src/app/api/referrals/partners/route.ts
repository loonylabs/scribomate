/**
 * Referral Partners API
 *
 * GET  /api/referrals/partners - List all partners (admin only)
 * POST /api/referrals/partners - Create a new partner (admin only)
 */

import { NextRequest, NextResponse } from 'next/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { errors, withValidation } from '@/lib/api';
import { partnerCreateSchema } from '@/lib/api/schemas/referrals.schema';
import type { PartnerStatus } from '@/shared/types/referral.types';

/**
 * List all referral partners
 * Query params: status (optional filter)
 */
export async function GET(request: NextRequest) {
  const context = 'api/referrals/partners.GET';

  try {
    // Require admin role
    const authError = await requireAdmin();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') as PartnerStatus | null;

    const referralService = new ReferralService();
    const partners = await referralService.listPartners(status ?? undefined);

    return NextResponse.json({ partners });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to list partners', {
      context,
      error: errorMessage,
    });
    // Don't leak error details in production
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}

/**
 * Create a new referral partner
 */
export const POST = withValidation(partnerCreateSchema, async ({ body }) => {
  const context = 'api/referrals/partners.POST';

  try {
    // Require admin role
    const authError = await requireAdmin();
    if (authError) return authError;

    const referralService = new ReferralService();
    const partner = await referralService.createPartner(body);

    logger.info('Partner created via API', {
      context,
      metadata: { partnerId: partner.id, email: body.email },
    });

    return NextResponse.json({ partner }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create partner', {
      context,
      error: errorMessage,
    });

    if (errorMessage.includes('duplicate key')) {
      return errors.conflict('Partner with this email already exists');
    }

    // Don't leak error details in production
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
});
