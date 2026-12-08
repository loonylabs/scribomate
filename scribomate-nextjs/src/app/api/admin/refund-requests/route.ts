/**
 * Refund requests — operator view.
 *
 * GET  /api/admin/refund-requests — the queue, oldest deadline first
 * POST /api/admin/refund-requests — file a case that arrived by email
 *
 * The POST exists because withdrawals reach us as messages, not as clicks.
 * `receivedAt` may predate the record: the statutory clock runs from when the
 * declaration arrived, not from when someone entered it.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { refundRequestService, type RefundRequestStatus } from '@/lib/services/billing/refundRequest.service';
import { adminRefundRequestCreateSchema } from '@/lib/api/schemas/refunds.schema';

export async function GET(request: NextRequest) {
  const context = 'api/admin/refund-requests.GET';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const status = new URL(request.url).searchParams.get('status');
    const requests = await refundRequestService.list(
      status && status !== 'all' ? { status: status as RefundRequestStatus } : undefined
    );

    return NextResponse.json({ requests });
  } catch (error) {
    logger.error('Failed to list refund requests', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}

export async function POST(request: NextRequest) {
  const context = 'api/admin/refund-requests.POST';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const parsed = adminRefundRequestCreateSchema.safeParse(
      await request.json().catch(() => ({}))
    );
    if (!parsed.success) {
      return errors.validation(parsed.error.issues[0]?.message ?? 'Invalid request');
    }

    if (parsed.data.reason === 'withdrawal' && !parsed.data.purchaseId) {
      return errors.validation('A withdrawal needs the order it refers to');
    }

    // The address is read from the account rather than typed in: it identifies
    // the record once the account is gone, so a typo would orphan the refund.
    const { data: profile, error: profileError } = await getAdminClient()
      .from('user_profiles')
      .select('email')
      .eq('id', parsed.data.userId)
      .maybeSingle();

    if (profileError || !profile?.email) {
      return errors.notFound('User');
    }

    const result = await refundRequestService.create({
      userId: parsed.data.userId,
      email: profile.email,
      reason: parsed.data.reason,
      purchaseId: parsed.data.purchaseId,
      receivedAt: parsed.data.receivedAt,
      notes: parsed.data.notes,
    });

    logger.info('Admin filed a refund request', {
      context,
      metadata: {
        userId: parsed.data.userId,
        reason: parsed.data.reason,
        created: result.created,
        skipReason: result.reason,
      },
    });

    return NextResponse.json(
      {
        created: result.created,
        reason: result.reason,
        request: result.request ?? null,
        refundableCents: result.calculation.refundableCents,
        currency: result.calculation.currency,
      },
      { status: result.created ? 201 : 200 }
    );
  } catch (error) {
    logger.error('Failed to file refund request', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
