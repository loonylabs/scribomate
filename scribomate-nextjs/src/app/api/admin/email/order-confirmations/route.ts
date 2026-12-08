/**
 * Order confirmations that did not reach the customer.
 *
 * GET  /api/admin/email/order-confirmations — the ones that failed
 * POST /api/admin/email/order-confirmations — send one again
 *
 * The confirmation carries the withdrawal instruction on a durable medium
 * (§ 312f BGB). A failed send leaves that obligation unmet, and before this
 * route existed the only trace was a log line nobody reads.
 *
 * Purchases from before 2026-08-01 carry no status at all. They are counted
 * separately and never listed as failures: we do not know whether they were
 * delivered, and calling them failed would be as wrong as calling them sent.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { resendOrderConfirmation } from '@/lib/email/resendOrderConfirmation';

const resendSchema = z.object({ purchaseId: z.string().uuid() });

export async function GET() {
  const context = 'api/admin/email/order-confirmations.GET';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const supabase = getAdminClient();

    const [failed, unknown] = await Promise.all([
      supabase
        .from('bill_credit_purchases')
        .select(
          'id, email_at_purchase, ls_order_number, package_id, paid_total_cents, price_cents, paid_currency, created_at, confirmation_email_status, confirmation_email_at, confirmation_email_error, confirmation_email_attempts'
        )
        .in('confirmation_email_status', ['failed', 'no_recipient'])
        .order('created_at', { ascending: false }),
      supabase
        .from('bill_credit_purchases')
        .select('id', { count: 'exact', head: true })
        .is('confirmation_email_status', null),
    ]);

    if (failed.error) {
      logger.error('Failed to list undelivered confirmations', {
        context,
        error: failed.error.message,
      });
      return errors.internal();
    }

    return NextResponse.json({
      failures: (failed.data ?? []).map((row) => ({
        purchaseId: row.id,
        email: row.email_at_purchase,
        lsOrderNumber: row.ls_order_number,
        packageId: row.package_id,
        paidTotalCents: row.paid_total_cents ?? row.price_cents ?? 0,
        currency: row.paid_currency ?? 'EUR',
        purchasedAt: row.created_at,
        status: row.confirmation_email_status,
        lastAttemptAt: row.confirmation_email_at,
        error: row.confirmation_email_error,
        attempts: row.confirmation_email_attempts ?? 0,
      })),
      /** Purchases predating delivery tracking — status genuinely unknown. */
      untracked: unknown.count ?? 0,
    });
  } catch (error) {
    logger.error('Failed to load confirmation delivery state', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}

export async function POST(request: NextRequest) {
  const context = 'api/admin/email/order-confirmations.POST';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const parsed = resendSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return errors.validation(parsed.error.issues[0]?.message ?? 'Invalid request');
    }

    const result = await resendOrderConfirmation(parsed.data.purchaseId);

    if (!result.ok) {
      return result.reason === 'not_found'
        ? errors.notFound('Purchase')
        : errors.validation('Zu diesem Kauf ist keine Empfängeradresse gespeichert');
    }

    logger.info('Admin resent an order confirmation', {
      context,
      metadata: { purchaseId: parsed.data.purchaseId },
    });

    // The send records its own outcome, so the caller reloads to see whether
    // this attempt actually landed rather than trusting the 200.
    return NextResponse.json({ sent: true, recipient: result.recipient });
  } catch (error) {
    logger.error('Failed to resend confirmation', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
