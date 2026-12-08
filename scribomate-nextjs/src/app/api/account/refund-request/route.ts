/**
 * Refund requests — the customer's own.
 *
 * GET  /api/account/refund-request — what is currently owed and its status
 * POST /api/account/refund-request — ask for the paid remainder back
 *
 * The client never names an amount. It is derived from the purchase history on
 * the server, because a figure posted from a browser is a figure a customer can
 * choose. The user comes from the session for the same reason.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { refundRequestService } from '@/lib/services/billing/refundRequest.service';
import { refundService } from '@/lib/services/billing/refund.service';
import { refundRequestCreateSchema } from '@/lib/api/schemas/refunds.schema';

export async function GET() {
  const context = 'api/account/refund-request.GET';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return errors.unauthorized();

    const [requests, calculation] = await Promise.all([
      refundRequestService.listForUser(user.id),
      refundService.calculateRemainingCreditRefund(user.id),
    ]);

    return NextResponse.json({
      refundableCents: calculation.refundableCents,
      currency: calculation.currency,
      creditsRemaining: calculation.creditsRemaining,
      requests: requests.map((r) => ({
        id: r.id,
        reason: r.reason,
        status: r.status,
        refundableCents: r.refundable_cents,
        currency: r.currency,
        receivedAt: r.received_at,
        processedAt: r.processed_at,
      })),
    });
  } catch (error) {
    logger.error('Failed to read refund status', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}

export async function POST(request: NextRequest) {
  const context = 'api/account/refund-request.POST';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.email) return errors.unauthorized();

    const parsed = refundRequestCreateSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return errors.validation(parsed.error.issues[0]?.message ?? 'Invalid request');
    }

    if (parsed.data.reason === 'withdrawal' && !parsed.data.purchaseId) {
      return errors.validation('A withdrawal needs the order it refers to');
    }

    const result = await refundRequestService.create({
      userId: user.id,
      email: user.email,
      reason: parsed.data.reason,
      purchaseId: parsed.data.purchaseId,
      notes: parsed.data.notes,
    });

    // Not created is a normal outcome, not a failure: nothing is owed, or a
    // request is already open. The client shows the existing state either way.
    return NextResponse.json(
      {
        created: result.created,
        reason: result.reason,
        refundableCents: result.calculation.refundableCents,
        currency: result.calculation.currency,
        requestId: result.request?.id ?? null,
        status: result.request?.status ?? null,
      },
      { status: result.created ? 201 : 200 }
    );
  } catch (error) {
    logger.error('Failed to create refund request', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
