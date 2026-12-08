/**
 * User Referral Rewards API
 *
 * GET /api/referrals/rewards - Get user's referral rewards history
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { requireAdmin } from '@/lib/auth/requireAdmin';

const CONTEXT = 'api/referrals/rewards';

interface ReferralReward {
  id: string;
  credits_earned: number;
  created_at: string;
}

interface RewardsResponse {
  rewards: ReferralReward[];
  totalCreditsEarned: number;
  totalReferrals: number;
}

/**
 * GET /api/referrals/rewards
 * Get the authenticated user's referral rewards history
 * Only returns metadata (when, how much) - no buyer information for privacy
 */
export async function GET() {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const adminClient = getAdminClient();

    // Get user's rewards - only metadata visible (RLS ensures this)
    // Using type assertion because the new table type isn't in generated types yet
    const { data, error } = await adminClient
      .from('bill_referral_rewards' as never)
      .select('id, credits_earned, created_at')
      .eq('referrer_user_id', user.id)
      .order('created_at', { ascending: false });

    const rewards = data as ReferralReward[] | null;

    if (error) {
      logger.error('Failed to fetch referral rewards', {
        context: `${CONTEXT}.GET`,
        error: error.message,
        metadata: { userId: user.id },
      });
      return errors.internal('Failed to fetch referral rewards');
    }

    // Calculate totals
    const rewardsList = rewards || [];
    const totalCreditsEarned = rewardsList.reduce(
      (sum, r) => sum + (r.credits_earned || 0),
      0
    );
    const totalReferrals = rewardsList.length;

    const response: RewardsResponse = {
      rewards: rewardsList,
      totalCreditsEarned,
      totalReferrals,
    };

    return NextResponse.json(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to get referral rewards', {
      context: `${CONTEXT}.GET`,
      error: errorMessage,
    });
    return errors.internal(errorMessage);
  }
}
