/**
 * GET /api/purchases/[id]/confirmation
 *
 * The order confirmation as a downloadable file.
 *
 * Rebuilt from the same template the email uses, so what a customer downloads
 * is what they should have received — including the full withdrawal
 * instruction. It exists because the email is the only copy they get today, and
 * email is not guaranteed to arrive: on 2026-07-30 six of eight deliveries
 * failed to a throttled relay.
 *
 * A page in an account is not itself a durable medium — the provider can change
 * it, which is why the email remains the primary channel. A file the customer
 * saves is a different matter, so this is served as an attachment rather than
 * rendered in place.
 *
 * The consent wording is read back from the purchase rather than regenerated:
 * it is evidence of what this customer accepted, and the current constant may
 * no longer match it.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { buildOrderConfirmationHtml } from '@/lib/email/templates/orderConfirmation';
import { loadOrderConfirmationData } from '@/lib/email/orderConfirmationData';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = 'api/purchases/[id]/confirmation.GET';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return errors.unauthorized();

    const { id } = await params;

    // Ownership is checked separately from loading, because the shared loader
    // deliberately knows nothing about who is asking. A receipt names an
    // address and an amount, so the id alone must never be enough.
    const { data: owned, error } = await getAdminClient()
      .from('bill_credit_purchases')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .eq('payment_status', 'completed')
      .maybeSingle();

    if (error) {
      logger.error('Failed to read purchase for confirmation download', {
        context,
        error: error.message,
        metadata: { purchaseId: id, userId: user.id },
      });
      return errors.internal();
    }

    if (!owned) return errors.notFound('Purchase');

    // Same loader the email uses — so the download cannot drift away from what
    // was sent, which is exactly how the empty consent section went unnoticed.
    const loaded = await loadOrderConfirmationData(id);
    if (!loaded) return errors.notFound('Purchase');

    const html = buildOrderConfirmationHtml(loaded.data);

    const filename = `scribomate-bestellbestaetigung-${loaded.data.orderNumber ?? id}.html`;

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        // A receipt must never be served from a shared cache.
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    logger.error('Failed to build confirmation download', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
