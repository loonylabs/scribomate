/**
 * Purchase History API
 *
 * GET /api/purchases/history
 * Get completed credit purchases for the authenticated user (paginated).
 *
 * Query parameters:
 *   - page: number (default: 1) - Page number (1-indexed)
 *   - limit: number (default: 20, max: 100) - Items per page
 *   - offset: number - Alternative to page-based pagination
 */

import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { paginatedResponse, parsePagination, errors } from '@/lib/api';

export async function GET(request: NextRequest) {
  const context = 'api/purchases/history.GET';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    // Parse pagination parameters
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams, { defaultLimit: 20, maxLimit: 100 });

    const adminClient = getAdminClient();

    // Get total count
    const { count: totalCount, error: countError } = await adminClient
      .from('bill_credit_purchases')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('payment_status', 'completed');

    if (countError) {
      logger.error('Failed to count purchases', { context, error: countError.message });
      return errors.internal('Failed to fetch purchase history');
    }

    // EGRESS OPTIMIZATION: Select only needed columns instead of *
    //
    // The paid_* columns and ls_order_number are what make this a receipt
    // rather than a log: price_cents is the catalogue price, paid_total_cents
    // is what the customer was actually charged. confirmation_email_status is
    // included so the account can tell the customer whether their copy of the
    // withdrawal instruction was ever delivered — and offer it again if not.
    const PURCHASE_COLUMNS = `
      id, user_id, package_id, credits_purchased, price_cents,
      paid_total_cents, paid_tax_cents, paid_currency, ls_order_number,
      refunded_total_cents, confirmation_email_status,
      payment_status, payment_reference, coupon_code, discount_percent,
      created_at, updated_at
    `;

    // Fetch paginated purchases
    const { data, error } = await adminClient
      .from('bill_credit_purchases')
      .select(PURCHASE_COLUMNS)
      .eq('user_id', user.id)
      .eq('payment_status', 'completed')
      .order('created_at', { ascending: false })
      .range(pagination.offset, pagination.offset + pagination.limit - 1);

    if (error) {
      logger.error('Failed to fetch purchase history', {
        context,
        error: error.message,
        metadata: { userId: user.id },
      });
      return errors.internal('Failed to fetch purchase history');
    }

    logger.debug('Purchase history fetched', {
      context,
      metadata: { userId: user.id, page: pagination.page, count: data?.length || 0, total: totalCount },
    });

    return paginatedResponse(data || [], pagination, totalCount || 0);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('Failed to get purchase history', {
      context,
      error: errorMessage,
    });

    return errors.internal('Failed to fetch purchase history');
  }
}
