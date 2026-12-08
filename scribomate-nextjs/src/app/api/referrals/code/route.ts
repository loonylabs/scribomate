/**
 * User Referral Code API
 *
 * GET /api/referrals/code - Get user's referral code
 * POST /api/referrals/code - Create user's referral code
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors, withValidation } from '@/lib/api';
import { referralCodeCreateSchema } from '@/lib/api/schemas/referrals.schema';
import { requireAdmin } from '@/lib/auth/requireAdmin';

const CONTEXT = 'api/referrals/code';

/**
 * Result from create_user_referral_code RPC function
 */
interface CreateReferralCodeResult {
  success: boolean;
  message?: string;
  code?: string;
  coupon_id?: string;
}

/**
 * GET /api/referrals/code
 * Get the authenticated user's referral code (if exists)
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

    // Get user's existing referral code
    const { data: coupon, error } = await adminClient
      .from('bill_coupon_codes')
      .select('id, code, discount_percent, referrer_credit_percent, is_active, created_at')
      .eq('owner_user_id', user.id)
      .eq('is_active', true)
      .single();

    if (error && error.code !== 'PGRST116') {
      // PGRST116 = no rows returned (which is fine)
      logger.error('Failed to fetch referral code', {
        context: `${CONTEXT}.GET`,
        error: error.message,
        metadata: { userId: user.id },
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : 'Failed to fetch referral code');
    }

    return NextResponse.json({
      hasCode: !!coupon,
      code: coupon || null,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to get referral code', {
      context: `${CONTEXT}.GET`,
      error: errorMessage,
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}

/**
 * POST /api/referrals/code
 * Create a new referral code for the authenticated user
 */
export const POST = withValidation(
  referralCodeCreateSchema,
  async ({ body }) => {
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

      const { customCode } = body;

      const adminClient = getAdminClient();

      // Call the database function to create the referral code
      // Using type assertion because the RPC function type isn't in generated types yet
      const { data, error } = await adminClient.rpc(
        'create_user_referral_code' as never,
        {
          p_user_id: user.id,
          p_custom_code: customCode || null,
          p_discount_percent: 15, // Default 15% discount for buyer
          p_referrer_credit_percent: 15, // Default 15% credits for referrer
        } as never
      );

      if (error) {
        logger.error('Failed to create referral code', {
          context: `${CONTEXT}.POST`,
          error: error.message,
          metadata: { userId: user.id, errorCode: error.code, errorDetails: error.details },
        });
        const isProduction = process.env.NODE_ENV === 'production';
        return errors.internal(isProduction ? undefined : error.message || 'Failed to create referral code');
      }

      const rawResult = Array.isArray(data) ? data[0] : data;
      const result = rawResult as CreateReferralCodeResult | null;

      if (!result?.success) {
        return NextResponse.json(
          { success: false, message: result?.message || 'Failed to create code' },
          { status: 400 }
        );
      }

      logger.info('Referral code created', {
        context: `${CONTEXT}.POST`,
        metadata: { userId: user.id, code: result.code },
      });

      return NextResponse.json({
        success: true,
        code: result.code,
        couponId: result.coupon_id,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create referral code', {
        context: `${CONTEXT}.POST`,
        error: errorMessage,
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : errorMessage);
    }
  }
);
