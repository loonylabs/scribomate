/**
 * One place that assembles the order confirmation's contents.
 *
 * Until 2026-08-02 there were three: the webhook read the purchase through
 * `PURCHASE_COLUMNS`, the resend path had its own `select`, and the receipt
 * download had a third. They disagreed — the column list omitted
 * `withdrawal_consent_text`, so the emailed confirmation showed an empty
 * consent section while the downloaded receipt was complete. Two of three
 * correct is the worst case: it looks fine wherever you happen to check.
 *
 * Every path now loads through here. Adding a field to the template means
 * adding it in one place, and a missing column shows up in every rendering at
 * once rather than in whichever one nobody looked at.
 */

import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import type { OrderConfirmationData } from './templates/orderConfirmation';

const CONTEXT = 'OrderConfirmationData';

/** Everything the template prints, named as the table names it. */
const COLUMNS =
  'id, user_id, email_at_purchase, package_id, credits_purchased, price_cents, ' +
  'paid_total_cents, paid_tax_cents, paid_currency, ls_order_number, ' +
  'withdrawal_consent_text, created_at';

export interface LoadedConfirmation {
  data: OrderConfirmationData;
  /** Address on the purchase. The caller decides whether to prefer another. */
  recipientEmail: string | null;
}

/**
 * Builds the confirmation payload from the purchase row alone.
 *
 * `overrides` exists for the webhook, which has the Lemon Squeezy payload in
 * hand and knows the authoritative figures before our own row is updated —
 * anything it passes wins over the stored value.
 */
export async function loadOrderConfirmationData(
  purchaseId: string,
  overrides: Partial<OrderConfirmationData> = {}
): Promise<LoadedConfirmation | null> {
  const { data, error } = await getAdminClient()
    .from('bill_credit_purchases')
    .select(COLUMNS)
    .eq('id', purchaseId)
    .maybeSingle();

  if (error || !data) {
    logger.error('Could not load purchase for confirmation', {
      context: CONTEXT,
      error: error?.message,
      metadata: { purchaseId },
    });
    return null;
  }

  const row = data as unknown as {
    email_at_purchase: string | null;
    package_id: string | null;
    credits_purchased: number | null;
    price_cents: number | null;
    paid_total_cents: number | null;
    paid_tax_cents: number | null;
    paid_currency: string | null;
    ls_order_number: number | null;
    withdrawal_consent_text: string | null;
    created_at: string;
  };

  return {
    recipientEmail: row.email_at_purchase,
    data: {
      isTest: false,
      customerName: null,
      orderNumber: row.ls_order_number ?? null,
      purchasedAt: row.created_at,
      packageName: String(row.package_id ?? 'Credit-Paket'),
      credits: Number(row.credits_purchased ?? 0),
      // paid_total_cents is what was actually charged; price_cents stands in
      // for rows written before the webhook began storing it.
      paidTotalCents: row.paid_total_cents ?? row.price_cents ?? 0,
      paidTaxCents: row.paid_tax_cents ?? null,
      currency: row.paid_currency ?? 'EUR',
      // Read back, never regenerated: this is evidence of what the customer
      // accepted, and the current constant may no longer match it.
      consentText: String(row.withdrawal_consent_text ?? ''),
      ...overrides,
    },
  };
}
