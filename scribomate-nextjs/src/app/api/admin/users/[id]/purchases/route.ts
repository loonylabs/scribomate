/**
 * GET /api/admin/users/[id]/purchases
 *
 * The orders an operator can act on when filing a withdrawal by hand.
 *
 * A withdrawal names one order, and the operator has to pick the right one from
 * an email that usually says nothing more precise than "my purchase". So the
 * list carries what identifies an order to a customer — the Lemon Squeezy
 * number, the date, what they actually paid — plus what already went back, so
 * an order that is settled is visibly settled.
 *
 * Test-mode orders are included and flagged rather than hidden: they exist in
 * the account, and silently omitting them would look like data loss.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { requireAdmin } from '@/lib/auth/requireAdmin';

interface AdminPurchase {
  id: string;
  lsOrderNumber: number | null;
  packageId: string;
  creditsPurchased: number;
  /** What was actually paid. Null on legacy rows recorded before 0.3. */
  paidTotalCents: number | null;
  currency: string;
  refundedTotalCents: number;
  isTestMode: boolean;
  createdAt: string;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = 'api/admin/users/[id]/purchases.GET';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const { id: userId } = await params;

    const { data, error } = await getAdminClient()
      .from('bill_credit_purchases')
      .select(
        'id, ls_order_number, package_id, credits_purchased, price_cents, paid_total_cents, paid_currency, refunded_total_cents, is_test_mode, created_at'
      )
      .eq('user_id', userId)
      .eq('payment_status', 'completed')
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Failed to read purchases for user', {
        context,
        error: error.message,
        metadata: { userId },
      });
      return errors.internal();
    }

    const purchases: AdminPurchase[] = (data ?? []).map((row) => ({
      id: row.id,
      lsOrderNumber: row.ls_order_number,
      packageId: row.package_id,
      creditsPurchased: row.credits_purchased,
      // paid_total_cents is what the customer was actually charged; price_cents
      // is the catalogue price and only stands in for rows recorded before the
      // webhook started storing the real figure.
      paidTotalCents: row.paid_total_cents ?? row.price_cents ?? null,
      currency: row.paid_currency ?? 'EUR',
      refundedTotalCents: row.refunded_total_cents ?? 0,
      isTestMode: row.is_test_mode,
      createdAt: row.created_at,
    }));

    return NextResponse.json({ purchases });
  } catch (error) {
    logger.error('Failed to list purchases for user', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
