/**
 * Admin Beta User Status API
 *
 * PATCH /api/admin/beta-users/[id]
 *
 * Update a user's beta access status (pending → approved).
 * Admin only.
 *
 * Body: { accountStatus: 'pending' | 'approved' }
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { errors } from '@/lib/api';

const VALID_STATUSES = ['pending', 'approved'] as const;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = 'api/admin/beta-users/[id].PATCH';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const { id: userId } = await params;

    if (!userId) {
      return errors.internal('User ID is required');
    }

    const body = await request.json();
    const { accountStatus } = body;

    if (!accountStatus || !VALID_STATUSES.includes(accountStatus)) {
      return NextResponse.json(
        { error: `Invalid accountStatus. Must be one of: ${VALID_STATUSES.join(', ')}` },
        { status: 400 }
      );
    }

    const supabase = getAdminClient();

    // Verify user exists
    const { data: user, error: fetchError } = await supabase
      .from('user_profiles')
      .select('id, email, account_status')
      .eq('id', userId)
      .single();

    if (fetchError || !user) {
      logger.warn('User not found for beta status update', {
        context,
        metadata: { userId },
      });
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Update status
    const { error: updateError } = await supabase
      .from('user_profiles')
      .update({ account_status: accountStatus })
      .eq('id', userId);

    if (updateError) {
      throw new Error(`Failed to update user: ${updateError.message}`);
    }

    logger.info('Beta user status updated', {
      context,
      metadata: {
        userId,
        email: user.email,
        previousStatus: user.account_status,
        newStatus: accountStatus,
      },
    });

    return NextResponse.json({
      success: true,
      user: {
        id: userId,
        email: user.email,
        accountStatus,
      },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update beta user status', { context, error: errorMessage });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}
