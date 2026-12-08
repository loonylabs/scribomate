/**
 * PATCH /api/admin/refund-requests/[id]
 *
 * Moves a request along, or closes it.
 *
 * Closing goes through the complete_refund_request RPC rather than a plain
 * status update: it has to book the credit side in the same transaction, and it
 * books only what the refund webhook has not already deducted. A request marked
 * completed whose credits were never removed needs a human to untangle.
 */

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { requireAdmin, getUserRole } from '@/lib/auth/requireAdmin';
import { refundRequestService } from '@/lib/services/billing/refundRequest.service';
import { adminRefundRequestUpdateSchema } from '@/lib/api/schemas/refunds.schema';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = 'api/admin/refund-requests/[id].PATCH';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const userInfo = await getUserRole();
    if (!userInfo) return errors.unauthorized();

    const { id } = await params;
    const parsed = adminRefundRequestUpdateSchema.safeParse(
      await request.json().catch(() => ({}))
    );
    if (!parsed.success) {
      return errors.validation(parsed.error.issues[0]?.message ?? 'Invalid request');
    }

    if (parsed.data.complete) {
      const result = await refundRequestService.complete(
        id,
        userInfo.userId,
        parsed.data.refundReference,
        parsed.data.notes
      );

      // A refusal here is a business outcome — the request was already closed,
      // or does not exist — not a server fault.
      if (!result.success) {
        return errors.validation(result.message);
      }

      return NextResponse.json({
        status: 'completed',
        creditsDeducted: result.creditsDeducted,
        ordersSettled: result.ordersSettled,
        message: result.message,
      });
    }

    const updated = await refundRequestService.updateStatus(id, parsed.data.status!, {
      notes: parsed.data.notes,
      payoutDeviation: parsed.data.payoutDeviation,
      refundReference: parsed.data.refundReference,
    });

    if (!updated) return errors.notFound('Refund request');

    logger.info('Refund request updated', {
      context,
      metadata: { requestId: id, status: parsed.data.status },
    });

    return NextResponse.json({ request: updated });
  } catch (error) {
    logger.error('Failed to update refund request', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
