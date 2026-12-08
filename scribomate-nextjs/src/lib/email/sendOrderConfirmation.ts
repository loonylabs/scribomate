/**
 * Sends the order confirmation for a completed purchase.
 *
 * Deliberately never throws: the purchase has already granted credits by the
 * time this runs, and a mail failure must not roll that back or make the
 * webhook retry.
 *
 * The outcome is recorded on the purchase. A log line alone was not enough —
 * the confirmation carries the withdrawal instruction on a durable medium
 * (§ 312f BGB), so a failed send is an unmet obligation, and an obligation
 * nobody can see is one nobody will meet. On 2026-07-30 six of eight
 * deliveries failed to a throttled relay and it took a separate investigation
 * to find out.
 *
 * Recording the outcome must itself never break the send path, so it is
 * best-effort: a failed write is logged and swallowed.
 */

import { logger } from '@/lib/logging';
import { getAdminClient } from '@/lib/supabase/admin';
import { sendTransactionalEmail } from './brevo.client';
import {
  buildOrderConfirmationHtml,
  buildOrderConfirmationSubject,
  buildOrderConfirmationText,
  type OrderConfirmationData,
} from './templates/orderConfirmation';

const CONTEXT = 'OrderConfirmation';

export type ConfirmationDeliveryStatus = 'sent' | 'failed' | 'no_recipient';

export interface OrderConfirmationRequest extends OrderConfirmationData {
  recipientEmail: string;
  /** For log correlation with the purchase row. */
  purchaseId: string;
}

/**
 * Writes the outcome onto the purchase.
 *
 * `attempts` is incremented through an RPC-free read-modify-write; a lost
 * update here would only undercount retries, which is not worth a lock.
 */
async function recordOutcome(
  purchaseId: string,
  status: ConfirmationDeliveryStatus,
  detail?: string
): Promise<void> {
  try {
    const supabase = getAdminClient();

    const { data: current } = await supabase
      .from('bill_credit_purchases')
      .select('confirmation_email_attempts')
      .eq('id', purchaseId)
      .maybeSingle();

    const { error } = await supabase
      .from('bill_credit_purchases')
      .update({
        confirmation_email_status: status,
        confirmation_email_at: new Date().toISOString(),
        // Cleared on success so a resolved failure stops looking like one.
        confirmation_email_error: status === 'sent' ? null : (detail ?? null),
        confirmation_email_attempts: (current?.confirmation_email_attempts ?? 0) + 1,
      })
      .eq('id', purchaseId);

    if (error) throw new Error(error.message);
  } catch (error) {
    logger.error('Could not record confirmation delivery outcome', {
      context: CONTEXT,
      error: error instanceof Error ? error.message : 'Unknown error',
      metadata: { purchaseId, status },
    });
  }
}

export async function sendOrderConfirmation(req: OrderConfirmationRequest): Promise<void> {
  if (!req.recipientEmail) {
    logger.error('Cannot send order confirmation — no recipient address', {
      context: CONTEXT,
      metadata: { purchaseId: req.purchaseId },
    });
    await recordOutcome(req.purchaseId, 'no_recipient', 'Keine Empfängeradresse am Kauf');
    return;
  }

  const result = await sendTransactionalEmail({
    to: { email: req.recipientEmail, name: req.customerName ?? undefined },
    subject: buildOrderConfirmationSubject(req),
    html: buildOrderConfirmationHtml(req),
    text: buildOrderConfirmationText(req),
    tag: 'order-confirmation',
  });

  if (result.ok) {
    await recordOutcome(req.purchaseId, 'sent');
    return;
  }

  // The customer is now missing their durable copy of the withdrawal
  // instruction. Loud enough to be found when someone asks for it.
  logger.error('Order confirmation not delivered', {
    context: CONTEXT,
    error: result.detail,
    metadata: {
      purchaseId: req.purchaseId,
      orderNumber: req.orderNumber ?? null,
      reason: result.reason,
      recipientDomain: req.recipientEmail.split('@')[1] ?? null,
    },
  });
  await recordOutcome(req.purchaseId, 'failed', result.detail ?? result.reason ?? 'unbekannt');
}
