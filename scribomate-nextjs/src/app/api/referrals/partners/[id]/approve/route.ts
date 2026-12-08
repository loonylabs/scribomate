/**
 * Partner Approval API
 *
 * POST /api/referrals/partners/[id]/approve - Approve a pending partner
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ReferralService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Approve a pending partner
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const context = 'api/referrals/partners/[id]/approve.POST';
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

    // Check if partner exists
    const existingPartner = await referralService.getPartnerById(id);
    if (!existingPartner) {
      return errors.notFound('Partner');
    }

    if (existingPartner.status !== 'pending') {
      return errors.validation(`Partner is already ${existingPartner.status}`);
    }

    const partner = await referralService.approvePartner(id, user.id);

    logger.info('Partner approved', {
      context,
      metadata: { partnerId: id, approvedBy: user.id },
    });

    return NextResponse.json({ partner });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to approve partner', {
      context,
      error: errorMessage,
      metadata: { partnerId: id },
    });
    return errors.internal(errorMessage);
  }
}
